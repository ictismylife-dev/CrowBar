import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button, Card, Dialog, DialogBody, DialogSurface, DialogTitle, Input, Select } from '@fluentui/react-components';
import { neon } from '../../client';
import type { AppProps } from '../types';
import { ClientProjectMatrix } from './ClientProjectMatrix';
import { Availability, isLeave } from './Availability';
import { Bench } from './Bench';
import { PeopleMatrix } from './PeopleMatrix';
import { Reports } from './Reports';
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
    nullableString(value.client_id) && typeof value.code === 'string' && typeof value.billable === 'boolean' &&
    typeof value.notes === 'string' && nullableString(value.archived_at);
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
  const [rangeMode, setRangeMode] = useState(false);
  const [endMonth, setEndMonth] = useState('12');
  const [view, setView] = useState<'clients' | 'people' | 'availability' | 'bench' | 'reports'>('clients');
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
        neon.from('projects').select('id,name,client_id,code,billable,notes,archived_at').eq('workspace_id', workspace.id).order('name'),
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
    setRangeMode(false);
    setAllocationOpen(true);
  }

  function assignMonth(personId = '', projectId = '', month = 1) {
    editMonth(personId, projectId, month);
  }

  function assignRange() {
    editMonth('', '', 1);
    setEndMonth('12');
    setForm({ ...blankForm(), percentage: '50', status: 'planned' });
    setRangeMode(true);
  }

  function selectAssignment(next: Pick<Form, 'personId' | 'projectId' | 'month'>) {
    if (rangeMode) {
      setForm((current) => ({ ...current, ...next }));
      return;
    }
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
    const lastMonth = rangeMode ? Number(endMonth) : month;
    if (!person || !project || !form.percentage.trim() || !Number.isFinite(percentage) || percentage < 0 ||
        percentage > (person.is_placeholder ? 1000000 : 100) || !Number.isInteger(month) || month < 1 || month > 12 ||
        !Number.isInteger(lastMonth) || lastMonth < month || lastMonth > 12) {
      setAllocationError('Choose a person and project and enter a valid allocation percentage and month range.');
      return;
    }
    if (rangeMode && data.allocations.some((entry) => entry.person_id === person.id && entry.project_id === project.id &&
        entry.month >= month && entry.month <= lastMonth) &&
        !window.confirm('Replace existing allocations for this person and project in the selected months?')) return;
    setBusy(true); setAllocationError(''); setNotice('');
    try {
      const result = rangeMode
        ? await neon.rpc('save_allocat_range', {
          target_workspace_id: workspace.id, target_person_id: person.id, target_project_id: project.id,
          target_year: year, start_month: month, end_month: lastMonth, target_percentage: percentage, target_status: form.status
        })
        : await neon.rpc('save_allocat_month', {
          target_workspace_id: workspace.id, target_person_id: person.id, target_project_id: project.id,
          target_year: year, target_month: month, target_percentage: percentage, target_status: form.status
        });
      if (result.error) throw new Error(result.error.message);
      const saved = rangeMode ? result.data : [result.data];
      if (!Array.isArray(saved) || saved.length !== lastMonth - month + 1 ||
          !saved.every((entry, index) => isAllocation(entry) && entry.person_id === person.id && entry.project_id === project.id &&
            entry.planning_year === year && entry.month === month + index)) {
        throw new Error('Allocation was saved, but the response was invalid. Reopen AlloCat to refresh.');
      }
      if (mounted.current) {
        setData((current) => current && ({
          ...current, allocations: [...current.allocations.filter((entry) =>
            entry.person_id !== person.id || entry.project_id !== project.id || entry.month < month || entry.month > lastMonth), ...saved]
        }));
        setAllocationOpen(false);
        setNotice(rangeMode ? 'Allocations saved.' : 'Allocation saved.');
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
      <Button disabled={leaveBusy} appearance={view === 'reports' ? 'primary' : 'subtle'} aria-pressed={view === 'reports'} onClick={() => setView('reports')} type="button">Reports</Button>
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
        {data && canEdit && view !== 'availability' && view !== 'reports' && <div className="access-actions">
          <Button disabled={busy} onClick={assignRange} type="button">Assign multiple months</Button>
          <Button appearance="primary" disabled={busy} onClick={() => assignMonth()} type="button">Assign or edit a month</Button>
        </div>}
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">Loading allocations…</p>}
      {data && <>
        <p className="muted">Archived projects and inactive or archived people remain visible for existing assignments. Percentages are per project, not total capacity.</p>
        {view === 'reports' ? <Reports data={data} year={year} /> :
          view === 'availability' ? <Availability key={`${workspace.id}:${year}`} data={data} workspaceId={workspace.id} year={year} canEdit={canEdit} onBusyChange={setLeaveBusy}
          onChanged={(leaves) => setData((current) => current && ({ ...current, leaves }))} />
          : view === 'bench' ? <Bench data={data} canEdit={canEdit} onAssign={(personId, month) => assignMonth(personId, '', month)} />
          : view === 'clients' ? <ClientProjectMatrix data={data} assignments={assignments} canEdit={canEdit} busy={busy}
          onEdit={editMonth} onAssign={(projectId) => assignMonth('', projectId)} /> :
          <PeopleMatrix data={data} assignments={assignments} canEdit={canEdit} busy={busy}
            onEdit={editMonth} onAssign={(personId) => assignMonth(personId)} />}
        {canEdit && <Dialog open={allocationOpen} onOpenChange={(_, next) => { if (!next.open && !busy) setAllocationOpen(false); }}>
          <DialogSurface>
            <form className="form-stack allocat-dialog" onSubmit={(event) => void save(event)}>
              <DialogBody>
                <DialogTitle>{rangeMode ? 'Assign multiple months' : 'Assign or edit a month'}</DialogTitle>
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
                <label>{rangeMode ? 'From month' : 'Month'}
                  <Select disabled={busy} value={form.month} onChange={(event) => {
                    if (rangeMode) {
                      const nextMonth = event.target.value;
                      setForm((current) => ({ ...current, month: nextMonth }));
                      if (Number(nextMonth) > Number(endMonth)) setEndMonth(nextMonth);
                    } else selectAssignment({ ...form, month: event.target.value });
                  }}>
                    {months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}
                  </Select>
                </label>
                {rangeMode && <label>To month
                  <Select disabled={busy} value={endMonth} onChange={(event) => setEndMonth(event.target.value)}>
                    {months.map((month, index) => <option disabled={index + 1 < Number(form.month)} key={month} value={index + 1}>{month}</option>)}
                  </Select>
                </label>}
                {rangeMode && <p className="muted">The percentage and status will replace existing allocations in the selected months.</p>}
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
