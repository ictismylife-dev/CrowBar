import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button, Card, Input, Select } from '@fluentui/react-components';
import { neon } from '../../client';
import type { AppWorkspace } from '../types';

type Person = { id: string; first_name: string; last_name: string; is_active: boolean; is_placeholder: boolean; archived_at: string | null };
type Project = { id: string; name: string; client_id: string | null; archived_at: string | null };
type Client = { id: string; name: string };
type Status = 'unknown' | 'planned' | 'confirmed';
type Allocation = { person_id: string; project_id: string; planning_year: number; month: number; percentage: number; status: Status };
type Data = { people: Person[]; projects: Project[]; clients: Client[]; allocations: Allocation[] };
type Form = { personId: string; projectId: string; month: string; percentage: string; status: Status };

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}
function isPerson(value: unknown): value is Person {
  return isObject(value) && typeof value.id === 'string' && typeof value.first_name === 'string' &&
    typeof value.last_name === 'string' && typeof value.is_active === 'boolean' &&
    typeof value.is_placeholder === 'boolean' && nullableString(value.archived_at);
}
function isProject(value: unknown): value is Project {
  return isObject(value) && typeof value.id === 'string' && typeof value.name === 'string' &&
    nullableString(value.client_id) && nullableString(value.archived_at);
}
function isClient(value: unknown): value is Client {
  return isObject(value) && typeof value.id === 'string' && typeof value.name === 'string';
}
function isStatus(value: unknown): value is Status {
  return value === 'unknown' || value === 'planned' || value === 'confirmed';
}
function isAllocation(value: unknown): value is Allocation {
  return isObject(value) && typeof value.person_id === 'string' && typeof value.project_id === 'string' &&
    typeof value.planning_year === 'number' && typeof value.month === 'number' &&
    typeof value.percentage === 'number' && isStatus(value.status);
}
function blankForm(): Form {
  return { personId: '', projectId: '', month: '1', percentage: '0', status: 'unknown' };
}

export function AlloCat({ workspace }: { workspace: AppWorkspace }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [yearInput, setYearInput] = useState(String(year));
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<Form>(blankForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const mounted = useRef(false);
  const canEdit = workspace.role === 'owner' || workspace.role === 'editor';

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    setNotice('');
    setForm(blankForm());
    async function load() {
      if (!neon) throw new Error('The database connection is unavailable.');
      const results = await Promise.all([
        neon.from('people').select('id,first_name,last_name,is_active,is_placeholder,archived_at').eq('workspace_id', workspace.id).order('last_name'),
        neon.from('projects').select('id,name,client_id,archived_at').eq('workspace_id', workspace.id).order('name'),
        neon.from('clients').select('id,name').eq('workspace_id', workspace.id),
        neon.from('allocat_monthly_allocations').select('person_id,project_id,planning_year,month,percentage,status')
          .eq('workspace_id', workspace.id).eq('planning_year', year)
      ]);
      for (const result of results) if (result.error) throw new Error(result.error.message);
      const [people, projects, clients, allocations] = results.map((result) => result.data);
      if (!Array.isArray(people) || !people.every(isPerson) || !Array.isArray(projects) || !projects.every(isProject) ||
          !Array.isArray(clients) || !clients.every(isClient) || !Array.isArray(allocations) || !allocations.every(isAllocation)) {
        throw new Error('AlloCat returned invalid workspace data.');
      }
      if (allocations.some((entry) => !people.some((person) => person.id === entry.person_id) ||
          !projects.some((project) => project.id === entry.project_id))) {
        throw new Error('An allocation references an unavailable person or project.');
      }
      if (active) setData({ people, projects, clients, allocations });
    }
    void load().catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Unable to load AlloCat.');
    });
    return () => { active = false; };
  }, [workspace.id, year]);

  const assignments = useMemo(() => {
    if (!data) return [];
    const groups = new Map<string, { person: Person; project: Project; entries: Allocation[] }>();
    for (const entry of data.allocations) {
      const person = data.people.find((item) => item.id === entry.person_id);
      const project = data.projects.find((item) => item.id === entry.project_id);
      if (!person || !project) continue;
      const key = `${person.id}:${project.id}`;
      const group = groups.get(key) ?? { person, project, entries: [] };
      group.entries.push(entry);
      groups.set(key, group);
    }
    return [...groups.values()].sort((a, b) =>
      a.person.last_name.localeCompare(b.person.last_name) || a.person.first_name.localeCompare(b.person.first_name) || a.project.name.localeCompare(b.project.name));
  }, [data]);

  function showYear(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(yearInput);
    if (!/^\d+$/.test(yearInput) || !Number.isInteger(value) || value < 1 || value > 9999) {
      setError('Enter a planning year between 1 and 9999.');
      return;
    }
    setError('');
    setYear(value);
  }

  function editMonth(personId: string, projectId: string, month: number, entry?: Allocation) {
    setForm({ personId, projectId, month: String(month), percentage: String(entry?.percentage ?? 0), status: entry?.status ?? 'unknown' });
    setError('');
    setNotice('');
  }

  function selectAssignment(next: Pick<Form, 'personId' | 'projectId' | 'month'>) {
    const entry = data?.allocations.find((item) => item.person_id === next.personId &&
      item.project_id === next.projectId && item.month === Number(next.month));
    setForm({ ...next, percentage: String(entry?.percentage ?? 0), status: entry?.status ?? 'unknown' });
    setNotice('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || !data || !neon) {
      setError('A workspace editor and an available database connection are required.');
      return;
    }
    const person = data.people.find((entry) => entry.id === form.personId);
    const project = data.projects.find((entry) => entry.id === form.projectId);
    const percentage = Number(form.percentage);
    const month = Number(form.month);
    if (!person || !project || !form.percentage.trim() || !Number.isFinite(percentage) || percentage < 0 ||
        percentage > (person.is_placeholder ? 1000000 : 100) || !Number.isInteger(month) || month < 1 || month > 12) {
      setError('Choose a person and project and enter a valid allocation percentage.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await neon.rpc('save_allocat_month', {
        target_workspace_id: workspace.id, target_person_id: person.id, target_project_id: project.id,
        target_year: year, target_month: month, target_percentage: percentage, target_status: form.status
      });
      if (result.error) throw new Error(result.error.message);
      if (!isAllocation(result.data)) throw new Error('Allocation was saved, but the response was invalid. Reopen AlloCat to refresh.');
      const saved = result.data;
      if (mounted.current) {
        setData((current) => current && ({
          ...current, allocations: [...current.allocations.filter((entry) =>
            entry.person_id !== saved.person_id || entry.project_id !== saved.project_id || entry.month !== saved.month), saved]
        }));
        setNotice('Allocation saved.');
      }
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : 'Unable to save the allocation.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  const selectedPerson = data?.people.find((person) => person.id === form.personId);
  return (
    <Card className="access-panel allocat-panel">
      <h2>AlloCat · People allocations</h2>
      <p className="muted">Plan monthly project assignments for this workspace. Leave, capacity calculations and reports are not included yet. An online connection is required.</p>
      <form className="allocat-year" onSubmit={showYear}>
        <label htmlFor="allocat-year">Planning year</label>
        <Input disabled={busy} id="allocat-year" max={9999} min={1} onChange={(event) => setYearInput(event.target.value)} type="number" value={yearInput} />
        <Button disabled={busy} type="submit">Show year</Button>
      </form>
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">Loading allocations…</p>}
      {data && <>
        <p className="muted">Archived projects and inactive or archived people remain visible for existing assignments. Percentages are per project, not total capacity.</p>
        {assignments.length === 0 ? <p>No assignments for {year} yet.</p> : (
          <div className="directory-table-scroll">
            <table className="directory-table allocat-table">
              <thead><tr><th>Person</th><th>Project</th>{months.map((month) => <th key={month}>{month}</th>)}</tr></thead>
              <tbody>{assignments.map(({ person, project, entries }) => {
                const client = data.clients.find((item) => item.id === project.client_id);
                return <tr key={`${person.id}:${project.id}`}>
                  <th scope="row">{person.last_name}, {person.first_name}{(!person.is_active || person.archived_at) && ' (inactive)'}</th>
                  <td>{client ? `${client.name} / ` : ''}{project.name}{project.archived_at && ' (archived)'}</td>
                  {months.map((month, index) => {
                    const entry = entries.find((item) => item.month === index + 1);
                    const label = `${person.first_name} ${person.last_name}, ${project.name}, ${month}: ${entry ? `${entry.percentage}%, ${entry.status}` : 'unassigned'}`;
                    return <td key={month}>{canEdit ? <Button appearance="subtle" aria-label={label} disabled={busy}
                      onClick={() => editMonth(person.id, project.id, index + 1, entry)} type="button">{entry ? `${entry.percentage}% · ${entry.status}` : '—'}</Button>
                      : entry ? `${entry.percentage}% · ${entry.status}` : '—'}</td>;
                  })}
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
        {canEdit ? <form className="form-stack allocat-form" onSubmit={(event) => void save(event)}>
          <h3>Assign or edit a month</h3>
          <label>Person
            <Select disabled={busy} required value={form.personId} onChange={(event) => selectAssignment({ ...form, personId: event.target.value })}>
              <option value="">Select a person</option>
              {data.people.filter((person) => (person.is_active && !person.archived_at) || person.id === form.personId)
                .map((person) => <option key={person.id} value={person.id}>{person.last_name}, {person.first_name}{person.is_placeholder ? ' (placeholder)' : ''}{(!person.is_active || person.archived_at) ? ' (inactive)' : ''}</option>)}
            </Select>
          </label>
          <label>Project
            <Select disabled={busy} required value={form.projectId} onChange={(event) => selectAssignment({ ...form, projectId: event.target.value })}>
              <option value="">Select a project</option>
              {data.projects.filter((project) => !project.archived_at || project.id === form.projectId)
                .map((project) => <option key={project.id} value={project.id}>{project.name}{project.archived_at ? ' (archived)' : ''}</option>)}
            </Select>
          </label>
          <label>Month
            <Select disabled={busy} value={form.month} onChange={(event) => selectAssignment({ ...form, month: event.target.value })}>
              {months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}
            </Select>
          </label>
          <label>Allocation percentage
            <Input disabled={busy} max={selectedPerson?.is_placeholder ? 1000000 : 100} min={0} step="any" type="number"
              required value={form.percentage} onChange={(event) => setForm((current) => ({ ...current, percentage: event.target.value }))} />
          </label>
          <label>Commitment status
            <Select disabled={busy} value={form.status} onChange={(event) => {
              const status = event.target.value;
              if (isStatus(status)) setForm((current) => ({ ...current, status }));
            }}><option value="unknown">Unknown</option><option value="planned">Planned</option><option value="confirmed">Confirmed</option></Select>
          </label>
          <div><Button appearance="primary" disabled={busy || !form.personId || !form.projectId} type="submit">{busy ? 'Saving…' : 'Save allocation'}</Button></div>
          {data.people.filter((person) => person.is_active && !person.archived_at).length === 0 && <p className="muted">Add an active person in workspace Settings first.</p>}
          {data.projects.filter((project) => !project.archived_at).length === 0 && <p className="muted">Add a project in workspace Settings first.</p>}
        </form> : <p className="muted">Read-only workspace members can view allocations but cannot edit them.</p>}
      </>}
    </Card>
  );
}
