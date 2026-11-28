import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button, Card, Dialog, DialogBody, DialogSurface, DialogTitle, Input, Select } from '@fluentui/react-components';
import { neon } from '../../client';
import type { AppProps } from '../types';
import { ClientProjectMatrix } from './ClientProjectMatrix';
import { Availability, isLeave } from './Availability';
import { Bench } from './Bench';
import { buildAssignments, type Person, type Project, type Client, type Status, type Allocation, type Data } from './matrixData';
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
    typeof value.last_name === 'string' && typeof value.role === 'string' && typeof value.department === 'string' &&
    typeof value.employment_type === 'string' && typeof value.max_capacity_percent === 'number' &&
    Number.isFinite(value.max_capacity_percent) && value.max_capacity_percent >= 0 && value.max_capacity_percent <= 100 && typeof value.is_active === 'boolean' &&
    typeof value.is_placeholder === 'boolean' && nullableString(value.archived_at);
}
function isProject(value: unknown): value is Project {
  return isObject(value) && typeof value.id === 'string' && typeof value.name === 'string' &&
    nullableString(value.client_id) && typeof value.code === 'string' && typeof value.notes === 'string' && nullableString(value.archived_at);
}
function isClient(value: unknown): value is Client {
  return isObject(value) && typeof value.id === 'string' && typeof value.name === 'string' &&
    typeof value.industry === 'string' && nullableString(value.archived_at);
}
function isStatus(value: unknown): value is Status {
  return value === 'unknown' || value === 'planned' || value === 'confirmed';
}
function isAllocation(value: unknown): value is Allocation {
  return isObject(value) && typeof value.person_id === 'string' && typeof value.project_id === 'string' &&
    Number.isInteger(value.planning_year) && typeof value.month === 'number' && Number.isInteger(value.month) &&
    value.month >= 1 && value.month <= 12 && typeof value.percentage === 'number' &&
    Number.isFinite(value.percentage) && value.percentage >= 0 && isStatus(value.status);
}
function blankForm(): Form {
  return { personId: '', projectId: '', month: '1', percentage: '0', status: 'unknown' };
}

export function AlloCat({ workspace, toolbarSlot }: AppProps) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [yearInput, setYearInput] = useState(String(year));
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<Form>(blankForm);
  const [busy, setBusy] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [error, setError] = useState('');
  const [allocationError, setAllocationError] = useState('');
  const [notice, setNotice] = useState('');
  const [allocationOpen, setAllocationOpen] = useState(false);
  const [view, setView] = useState<'clients' | 'people' | 'availability' | 'bench'>('clients');
  const mounted = useRef(false);
  const allocationTrigger = useRef<HTMLElement | null>(null);
  const canEdit = workspace.role === 'owner' || workspace.role === 'editor';

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!allocationOpen && allocationTrigger.current) {
      if (allocationTrigger.current.isConnected) allocationTrigger.current.focus();
      allocationTrigger.current = null;
    }
  }, [allocationOpen]);

  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    setNotice('');
    setForm(blankForm());
    setAllocationOpen(false);
    setAllocationError('');
    async function load() {
      if (!neon) throw new Error('The database connection is unavailable.');
      const results = await Promise.all([
        neon.from('people').select('id,first_name,last_name,role,department,employment_type,max_capacity_percent,is_active,is_placeholder,archived_at').eq('workspace_id', workspace.id).order('last_name'),
        neon.from('projects').select('id,name,client_id,code,notes,archived_at').eq('workspace_id', workspace.id).order('name'),
        neon.from('clients').select('id,name,industry,archived_at').eq('workspace_id', workspace.id),
        neon.from('allocat_monthly_allocations').select('person_id,project_id,planning_year,month,percentage,status')
          .eq('workspace_id', workspace.id).eq('planning_year', year),
        neon.from('allocat_leave').select('id,person_id,planning_year,category,title,start_month,end_month,impact_percent,notes')
          .eq('workspace_id', workspace.id).eq('planning_year', year)
      ]);
      for (const result of results) if (result.error) throw new Error(result.error.message);
      const [people, projects, clients, allocations, leaves] = results.map((result) => result.data);
      if (!Array.isArray(people) || !people.every(isPerson) || !Array.isArray(projects) || !projects.every(isProject) ||
          !Array.isArray(clients) || !clients.every(isClient) || !Array.isArray(allocations) || !allocations.every(isAllocation) ||
          !Array.isArray(leaves) || !leaves.every(isLeave)) {
        throw new Error('AlloCat returned invalid workspace data.');
      }
      if (allocations.some((entry) => !people.some((person) => person.id === entry.person_id) ||
          !projects.some((project) => project.id === entry.project_id) || entry.planning_year !== year)) {
        throw new Error('An allocation references an unavailable person or project.');
      }
      if (projects.some((project) => project.client_id !== null && !clients.some((client) => client.id === project.client_id))) {
        throw new Error('A project references an unavailable client.');
      }
      if (leaves.some((leave) => leave.planning_year !== year || !people.some((person) => person.id === leave.person_id))) {
        throw new Error('Leave references an unavailable person or planning year.');
      }
      if (active) setData({ people, projects, clients, allocations, leaves });
    }
    void load().catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Unable to load AlloCat.');
    });
    return () => { active = false; };
  }, [workspace.id, year]);

  const assignments = useMemo(() => {
    if (!data) return [];
    return buildAssignments(data);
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
    allocationTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setForm({ personId, projectId, month: String(month), percentage: String(entry?.percentage ?? 0), status: entry?.status ?? 'unknown' });
    setError('');
    setAllocationError('');
    setNotice('');
    setAllocationOpen(true);
  }

  function assignMonth(personId = '', projectId = '', month = 1) {
    editMonth(personId, projectId, month);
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
      setAllocationError('A workspace editor and an available database connection are required.');
      return;
    }
    const person = data.people.find((entry) => entry.id === form.personId);
    const project = data.projects.find((entry) => entry.id === form.projectId);
    const percentage = Number(form.percentage);
    const month = Number(form.month);
    if (!person || !project || !form.percentage.trim() || !Number.isFinite(percentage) || percentage < 0 ||
        percentage > (person.is_placeholder ? 1000000 : 100) || !Number.isInteger(month) || month < 1 || month > 12) {
      setAllocationError('Choose a person and project and enter a valid allocation percentage.');
      return;
    }
    setBusy(true); setAllocationError(''); setNotice('');
    try {
      const result = await neon.rpc('save_allocat_month', {
        target_workspace_id: workspace.id, target_person_id: person.id, target_project_id: project.id,
        target_year: year, target_month: month, target_percentage: percentage, target_status: form.status
      });
      if (result.error) throw new Error(result.error.message);
      if (!isAllocation(result.data) || result.data.person_id !== person.id || result.data.project_id !== project.id ||
          result.data.planning_year !== year || result.data.month !== month) {
        throw new Error('Allocation was saved, but the response was invalid. Reopen AlloCat to refresh.');
      }
      const saved = result.data;
      if (mounted.current) {
        setData((current) => current && ({
          ...current, allocations: [...current.allocations.filter((entry) =>
            entry.person_id !== saved.person_id || entry.project_id !== saved.project_id || entry.month !== saved.month), saved]
        }));
        setAllocationOpen(false);
        setNotice('Allocation saved.');
      }
    } catch (cause) {
      if (mounted.current) setAllocationError(cause instanceof Error ? cause.message : 'Unable to save the allocation.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  const selectedPerson = data?.people.find((person) => person.id === form.personId);
  const toolbar = <div className="tool-toolbar-content">
    <div className="tool-toolbar-name"><span>TOOL OPTIONS</span><strong>AlloCat</strong></div>
    {data && <div className="tool-view-switcher" role="group" aria-label="Allocation view">
      <Button disabled={leaveBusy} appearance={view === 'clients' ? 'primary' : 'subtle'} aria-pressed={view === 'clients'} onClick={() => setView('clients')} type="button">By client and project</Button>
      <Button disabled={leaveBusy} appearance={view === 'people' ? 'primary' : 'subtle'} aria-pressed={view === 'people'} onClick={() => setView('people')} type="button">By person</Button>
      <Button disabled={leaveBusy} appearance={view === 'availability' ? 'primary' : 'subtle'} aria-pressed={view === 'availability'} onClick={() => setView('availability')} type="button">Availability</Button>
      <Button disabled={leaveBusy} appearance={view === 'bench' ? 'primary' : 'subtle'} aria-pressed={view === 'bench'} onClick={() => setView('bench')} type="button">Bench</Button>
    </div>}
    <form className="allocat-year" onSubmit={showYear}>
      <label htmlFor="allocat-year">Planning year</label>
      <Input disabled={busy || leaveBusy} id="allocat-year" max={9999} min={1} onChange={(event) => setYearInput(event.target.value)} type="number" value={yearInput} />
      <Button disabled={busy || leaveBusy} type="submit">Show year</Button>
    </form>
  </div>;
  return (
    <Card className="access-panel allocat-panel">
      {toolbarSlot ? createPortal(toolbar, toolbarSlot) : toolbar}
      <div className="allocat-header">
        <div><p className="eyebrow">RESOURCE PLANNING</p>
          <h1>AlloCat</h1>
          <p className="muted">Plan monthly project assignments and leave for this workspace. An online connection is required.</p>
        </div>
        {data && canEdit && view !== 'availability' && <Button appearance="primary" disabled={busy} onClick={() => assignMonth()} type="button">Assign or edit a month</Button>}
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">Loading allocations…</p>}
      {data && <>
        <p className="muted">Archived projects and inactive or archived people remain visible for existing assignments. Percentages are per project, not total capacity.</p>
        {view === 'availability' ? <Availability key={`${workspace.id}:${year}`} data={data} workspaceId={workspace.id} year={year} canEdit={canEdit} onBusyChange={setLeaveBusy}
          onChanged={(leaves) => setData((current) => current && ({ ...current, leaves }))} />
          : view === 'bench' ? <Bench data={data} canEdit={canEdit} onAssign={(personId, month) => assignMonth(personId, '', month)} />
          : view === 'clients' ? <ClientProjectMatrix data={data} assignments={assignments} canEdit={canEdit} busy={busy}
          onEdit={editMonth} onAssign={(projectId) => assignMonth('', projectId)} /> : assignments.length === 0 ? <p>No assignments for {year} yet.</p> : (
          <div className="directory-table-scroll allocat-grid-scroll">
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
                    return <td className="allocat-cell" key={month}>{canEdit ? <Button appearance="subtle" aria-label={label} disabled={busy}
                      onClick={() => editMonth(person.id, project.id, index + 1, entry)} type="button">{entry ? `${entry.percentage}% · ${entry.status}` : '—'}</Button>
                      : entry ? `${entry.percentage}% · ${entry.status}` : '—'}</td>;
                  })}
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
        {canEdit && <Dialog open={allocationOpen} onOpenChange={(_, next) => { if (!next.open && !busy) setAllocationOpen(false); }}>
          <DialogSurface>
            <form className="form-stack allocat-dialog" onSubmit={(event) => void save(event)}>
              <DialogBody>
                <DialogTitle>Assign or edit a month</DialogTitle>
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
                {allocationError && <p className="error-message" role="alert">{allocationError}</p>}
                {data.people.filter((person) => person.is_active && !person.archived_at).length === 0 && <p className="muted">Add an active person in workspace Settings first.</p>}
                {data.projects.filter((project) => !project.archived_at).length === 0 && <p className="muted">Add a project in workspace Settings first.</p>}
                <div className="dialog-actions"><Button disabled={busy} onClick={() => setAllocationOpen(false)} type="button">Cancel</Button>
                  <Button appearance="primary" disabled={busy || !form.personId || !form.projectId} type="submit">{busy ? 'Saving…' : 'Save allocation'}</Button></div>
              </DialogBody>
            </form>
          </DialogSurface>
        </Dialog>}
        {!canEdit && <p className="muted">Read-only workspace members can view planning data but cannot edit it.</p>}
      </>}
    </Card>
  );
}
