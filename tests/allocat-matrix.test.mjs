import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/apps/allocat/matrixData.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { buildAssignments, buildClientProjectGroups } = await import(`data:text/javascript,${encodeURIComponent(compiled)}`);
const capacitySource = await readFile(new URL('../src/apps/allocat/capacity.ts', import.meta.url), 'utf8');
const capacityCompiled = ts.transpileModule(capacitySource, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { personCapacity } = await import(`data:text/javascript,${encodeURIComponent(capacityCompiled)}`);
const reportSource = await readFile(new URL('../src/apps/allocat/reportData.ts', import.meta.url), 'utf8');
const reportCompiled = ts.transpileModule(reportSource, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  .replace("'./capacity'", `'data:text/javascript,${encodeURIComponent(capacityCompiled)}'`);
const { buildReports } = await import(`data:text/javascript,${encodeURIComponent(reportCompiled)}`);

const person = (id, name, active = true) => ({
  id, first_name: name, last_name: 'Person', role: 'Engineer', department: '', employment_type: 'Internal',
  max_capacity_percent: 100, is_active: active, is_placeholder: false, archived_at: null
});
const project = (id, name, client, archived = null) => ({ id, name, client_id: client, code: '', billable: true, notes: '', archived_at: archived });
const allocation = (personId, projectId, month, percentage) => ({
  person_id: personId, project_id: projectId, planning_year: 2026, month, percentage, status: 'planned'
});

test('client/project matrix groups all current projects, preserves historical assignments, and calculates monthly and yearly staffing', () => {
  const data = {
    clients: [
      { id: 'b', name: 'Bravo', industry: '', archived_at: null },
      { id: 'a', name: 'Alpha', industry: '', archived_at: null }
    ],
    people: [person('1', 'Alice'), person('2', 'Bob', false)],
    projects: [
      project('j1', 'Project', 'b'), project('j2', 'Empty', 'a'), project('j3', 'No client', null),
      project('j4', 'Archived with assignment', 'a', '2026-01-01'), project('j5', 'Archived empty', 'a', '2026-01-01')
    ],
    leaves: [], allocations: [
      allocation('1', 'j1', 1, 50), allocation('1', 'j1', 2, 100),
      allocation('2', 'j1', 1, 75), allocation('2', 'j4', 1, 0)
    ]
  };
  const assignments = buildAssignments(data);
  const groups = buildClientProjectGroups(data, assignments);
  assert.deepEqual(groups.map((group) => group.client?.name ?? 'No client'), ['Alpha', 'Bravo', 'No client']);
  assert.deepEqual(groups[0].projects.map((entry) => entry.project.name), ['Archived with assignment', 'Empty']);
  const summary = groups[1].projects[0];
  assert.deepEqual(summary.totals, [125, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(summary.assignments.length, 2);
  assert.equal(summary.averageFte, 0.2);
  assert.deepEqual(buildClientProjectGroups(data, assignments, true).map((group) => group.client?.name ?? 'No client'), ['Bravo', 'Alpha', 'No client']);
});

test('matrix rejects unavailable record references instead of dropping them', () => {
  const data = { clients: [], projects: [project('j', 'Project', 'missing')], people: [person('1', 'Alice')], allocations: [], leaves: [] };
  assert.throws(() => buildClientProjectGroups(data, []), /unavailable client/);
  data.allocations.push(allocation('missing', 'j', 1, 20));
  assert.throws(() => buildAssignments(data), /unavailable person or project/);
});

test('capacity combines overlapping leave, caps reductions and subtracts bookings', () => {
  const alice = { ...person('1', 'Alice'), max_capacity_percent: 80 };
  const leaves = [
    { person_id: '1', start_month: 1, end_month: 2, impact_percent: 40 },
    { person_id: '1', start_month: 2, end_month: 3, impact_percent: 70 },
    { person_id: '2', start_month: 1, end_month: 12, impact_percent: 100 }
  ];
  const allocations = [allocation('1', 'a', 1, 25), allocation('1', 'b', 1, 30), allocation('1', 'a', 3, 15), allocation('2', 'a', 1, 100)];
  const summary = personCapacity(alice, allocations, leaves);
  assert.deepEqual(summary.reduction.slice(0, 4), [40, 100, 70, 0]);
  assert.deepEqual(summary.available.slice(0, 4), [40, 0, 10, 80]);
  assert.deepEqual(summary.booked.slice(0, 4), [55, 0, 15, 0]);
  assert.deepEqual(summary.bench.slice(0, 4), [0, 0, 0, 80]);
  const placeholder = personCapacity({ ...alice, is_placeholder: true }, allocations, leaves);
  assert.equal(placeholder.available[0], 1000000);
  assert.equal(placeholder.reduction[0], 0);
  assert.equal(placeholder.bench[0], 999945);
});

test('reports scope people and calculate utilization, effort, leave, bench and overtime', () => {
  const alice = { ...person('1', 'Alice'), department: 'Engineering', max_capacity_percent: 80 };
  const bob = { ...person('2', 'Bob'), department: 'Sales' };
  const internalProject = { ...project('internal', 'Internal', null), billable: false };
  const data = {
    people: [alice, bob], clients: [{ id: 'a', name: 'Acme', industry: '', archived_at: null }],
    projects: [project('billable', 'Customer', 'a'), internalProject],
    allocations: [allocation('1', 'billable', 1, 50), allocation('1', 'internal', 1, 30), allocation('2', 'billable', 1, 100)],
    leaves: [{ person_id: '1', start_month: 1, end_month: 1, impact_percent: 20 }]
  };
  const report = buildReports(data, [alice]);
  assert.equal(report.departments[0].monthly[0].available, 60);
  assert.equal(report.departments[0].monthly[0].booked, 80);
  assert.ok(Math.abs(report.departments[0].monthly[0].utilization - 133.3333333333) < 0.00001);
  assert.deepEqual(report.billable[0], { billable: 0.5, internal: 0.3, bench: 0, leave: 0.2 });
  assert.equal(report.efforts.find((entry) => entry.project === 'Customer').client, 'Acme');
  assert.equal(report.persons[0].overtimeMonths, 1);
  assert.equal(report.persons[0].overtime, 0.2);
  assert.equal(report.persons[0].bench, 8.8);
});
