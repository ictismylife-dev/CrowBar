import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/workspaceTransferFormat.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { parseWorkspaceTransfer, serializeWorkspaceTransfer } = await import(`data:text/javascript,${encodeURIComponent(compiled)}`);
const data = {
  format: 'crowbar-workspace', version: 1, workspace_name: 'Sample, "workspace"',
  clients: [{ id: '01234567-1234-1234-1234-012345678901', name: '=Formula,\n"quoted"', industry: '', color: '#ffffff', status: 'active', archived_at: null, created_at: '2025-01-01T00:00:00Z' }],
  projects: [{ id: '11234567-1234-1234-1234-012345678901', name: 'Project', status: 'planned', client_id: '01234567-1234-1234-1234-012345678901', code: '', color: '#000000', billable: true, notes: '$crowbar$ test', archived_at: null, created_at: '2025-01-01T00:00:00Z' }],
  people: []
};

test('JSON, CSV and SQL exports round-trip quoted and multiline data', () => {
  for (const format of ['json', 'csv', 'sql']) {
    const output = serializeWorkspaceTransfer(data, format);
    assert.deepEqual(parseWorkspaceTransfer(output, format), data);
  }
});

test('unsupported SQL, invalid CSV, duplicates and missing references are rejected', () => {
  assert.throws(() => parseWorkspaceTransfer('DROP TABLE public.projects;', 'sql'), /CrowBar-generated/);
  assert.throws(() => parseWorkspaceTransfer('"record_type","record_json"\n"workspace","unterminated', 'csv'), /Unterminated/);
  const duplicate = structuredClone(data);
  duplicate.clients.push(duplicate.clients[0]);
  assert.throws(() => parseWorkspaceTransfer(JSON.stringify(duplicate), 'json'), /Duplicate/);
  const missing = structuredClone(data);
  missing.clients = [];
  assert.throws(() => parseWorkspaceTransfer(JSON.stringify(missing), 'json'), /missing/);
});
