import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Card, Checkbox, Dialog, DialogBody, DialogSurface, DialogTitle, Input, Select, Textarea } from '@fluentui/react-components';
import { neon } from './client';

type Kind = 'clients' | 'projects' | 'people';
type Base = { id: string; archived_at: string | null };
type Client = Base & { name: string; industry: string; color: string; status: string };
type ProjectStatus = 'planned' | 'active' | 'on_hold' | 'completed';
type Project = Base & { name: string; status: ProjectStatus; client_id: string | null; code: string; color: string; billable: boolean; notes: string };
type Person = Base & {
  first_name: string; last_name: string; role: string; department: string; employment_type: string;
  email: string; max_capacity_percent: number; avatar_color: string; is_active: boolean; is_placeholder: boolean; notes: string;
};
type Row = Client | Project | Person;
type Editing = { kind: Kind; row: Row | null };
type Form = {
  name: string; industry: string; color: string; status: string; client_id: string; code: string; billable: boolean;
  first_name: string; last_name: string; role: string; department: string; employment_type: string; email: string;
  max_capacity_percent: string; is_active: boolean; is_placeholder: boolean; notes: string;
};

const columns: Record<Kind, string> = {
  clients: 'id,name,industry,color,status,archived_at',
  projects: 'id,name,status,client_id,code,color,billable,notes,archived_at',
  people: 'id,first_name,last_name,role,department,employment_type,email,max_capacity_percent,avatar_color,is_active,is_placeholder,notes,archived_at'
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isBase(value: unknown): value is Record<string, unknown> & Base {
  return isObject(value) && typeof value.id === 'string' && (value.archived_at === null || typeof value.archived_at === 'string');
}

function isClient(value: unknown): value is Client {
  return isBase(value) && typeof value.name === 'string' && typeof value.industry === 'string' &&
    typeof value.color === 'string' && typeof value.status === 'string';
}

function isProject(value: unknown): value is Project {
  return isBase(value) && typeof value.name === 'string' &&
    (value.status === 'planned' || value.status === 'active' || value.status === 'on_hold' || value.status === 'completed') &&
    (value.client_id === null || typeof value.client_id === 'string') && typeof value.code === 'string' &&
    typeof value.color === 'string' && typeof value.billable === 'boolean' && typeof value.notes === 'string';
}

function isPerson(value: unknown): value is Person {
  return isBase(value) && typeof value.first_name === 'string' && typeof value.last_name === 'string' &&
    typeof value.role === 'string' && typeof value.department === 'string' && typeof value.employment_type === 'string' &&
    typeof value.email === 'string' && typeof value.max_capacity_percent === 'number' && typeof value.avatar_color === 'string' &&
    typeof value.is_active === 'boolean' && typeof value.is_placeholder === 'boolean' && typeof value.notes === 'string';
}

function emptyForm(kind: Kind): Form {
  return {
    name: '', industry: '', color: '#2563eb', status: kind === 'projects' ? 'planned' : 'active',
    client_id: '', code: '', billable: true, first_name: '', last_name: '', role: '', department: '',
    employment_type: 'Internal', email: '', max_capacity_percent: '100', is_active: true, is_placeholder: false, notes: ''
  };
}

function formFor(kind: Kind, row: Row | null): Form {
  const form = emptyForm(kind);
  if (kind === 'clients' && isClient(row)) return { ...form, ...row };
  if (kind === 'projects' && isProject(row)) return { ...form, ...row, client_id: row.client_id ?? '' };
  if (kind === 'people' && isPerson(row)) return {
    ...form, ...row, color: row.avatar_color, max_capacity_percent: String(row.max_capacity_percent)
  };
  return form;
}

export function WorkspaceDirectory({ workspaceId, canEdit, onProjectChanged, onBackgroundChange, onError }: {
  workspaceId: string;
  canEdit: boolean;
  onProjectChanged: (project: Project) => void;
  onBackgroundChange: () => void;
  onError: (message: string) => void;
}) {
  const [kind, setKind] = useState<Kind>('clients');
  const [clients, setClients] = useState<Client[] | null>(null);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState<Form>(emptyForm('clients'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    async function load() {
      if (!neon) throw new Error('The database connection is unavailable.');
      const results = await Promise.all([
        neon.from('clients').select(columns.clients).eq('workspace_id', workspaceId).order('name'),
        neon.from('projects').select(columns.projects).eq('workspace_id', workspaceId).order('name'),
        neon.from('people').select(columns.people).eq('workspace_id', workspaceId).order('last_name')
      ]);
      for (const result of results) if (result.error) throw new Error(result.error.message);
      const clientRows: unknown = results[0].data;
      const projectRows: unknown = results[1].data;
      const personRows: unknown = results[2].data;
      if (!Array.isArray(clientRows) || !clientRows.every(isClient) ||
          !Array.isArray(projectRows) || !projectRows.every(isProject) ||
          !Array.isArray(personRows) || !personRows.every(isPerson)) {
        throw new Error('Workspace records returned invalid data.');
      }
      if (active) {
        setClients(clientRows);
        setProjects(projectRows);
        setPeople(personRows);
      }
    }
    void load().catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Unable to load workspace records.');
    });
    return () => { active = false; mounted.current = false; };
  }, [workspaceId]);

  function openEditor(nextKind: Kind, row: Row | null) {
    setError('');
    setNotice('');
    setForm(formFor(nextKind, row));
    setEditing({ kind: nextKind, row });
  }

  function setField<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function applyRow(nextKind: Kind, value: unknown) {
    if (nextKind === 'clients' && isClient(value)) {
      setClients((current) => [...(current ?? []).filter((row) => row.id !== value.id), value].sort((a, b) => a.name.localeCompare(b.name)));
    } else if (nextKind === 'projects' && isProject(value)) {
      setProjects((current) => [...(current ?? []).filter((row) => row.id !== value.id), value].sort((a, b) => a.name.localeCompare(b.name)));
      onProjectChanged(value);
    } else if (nextKind === 'people' && isPerson(value)) {
      setPeople((current) => [...(current ?? []).filter((row) => row.id !== value.id), value].sort((a, b) => a.last_name.localeCompare(b.last_name)));
    } else {
      throw new Error('The saved record returned invalid data. Refresh the page to check it.');
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit) {
      setError('Only workspace owners and editors can change records.');
      return;
    }
    if (!neon || !editing) {
      setError('The database connection is unavailable.');
      return;
    }
    const capacity = Number(form.max_capacity_percent);
    if (editing.kind === 'people' && (!form.first_name.trim() || !form.last_name.trim() || !form.role.trim() ||
      !form.max_capacity_percent.trim() || !Number.isInteger(capacity) || capacity < 0 || capacity > 100)) {
      setError('Enter a first name, last name, role and capacity between 0 and 100.');
      return;
    }
    if (editing.kind !== 'people' && !form.name.trim()) {
      setError('Enter a name.');
      return;
    }
    const values = editing.kind === 'clients'
      ? { name: form.name.trim(), industry: form.industry.trim(), color: form.color, status: form.status }
      : editing.kind === 'projects'
        ? { name: form.name.trim(), status: form.status, client_id: form.client_id || null, code: form.code.trim(), color: form.color, billable: form.billable, notes: form.notes.trim() }
        : { first_name: form.first_name.trim(), last_name: form.last_name.trim(), role: form.role.trim(), department: form.department.trim(),
            employment_type: form.employment_type, email: form.email.trim(), max_capacity_percent: capacity, avatar_color: form.color,
            is_active: form.is_active, is_placeholder: form.is_placeholder, notes: form.notes.trim() };
    setBusy(true);
    setError('');
    try {
      const query = editing.row
        ? neon.from(editing.kind).update(values).eq('workspace_id', workspaceId).eq('id', editing.row.id)
        : neon.from(editing.kind).insert({ ...values, workspace_id: workspaceId });
      const result = await query.select(columns[editing.kind]).single();
      if (result.error) throw new Error(result.error.message);
      applyRow(editing.kind, result.data);
      if (!mounted.current) onBackgroundChange();
      setEditing(null);
      setNotice('Record saved.');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Unable to save the record.';
      if (mounted.current) setError(message);
      else onError(message);
    } finally {
      setBusy(false);
    }
  }

  async function setArchived(nextKind: Kind, row: Row) {
    if (!neon) {
      setError('The database connection is unavailable.');
      return;
    }
    const archive = row.archived_at === null;
    if (archive && !window.confirm('Archive this record? Its data will be preserved and can be restored.')) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await neon.from(nextKind).update({ archived_at: archive ? new Date().toISOString() : null })
        .eq('workspace_id', workspaceId).eq('id', row.id).select(columns[nextKind]).single();
      if (result.error) throw new Error(result.error.message);
      applyRow(nextKind, result.data);
      if (!mounted.current) onBackgroundChange();
      setNotice(archive ? 'Record archived.' : 'Record restored.');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Unable to update the record.';
      if (mounted.current) setError(message);
      else onError(message);
    } finally {
      setBusy(false);
    }
  }

  function actions(nextKind: Kind, row: Row) {
    return canEdit ? <div className="access-actions">
      <Button disabled={busy} onClick={() => openEditor(nextKind, row)} type="button">Edit</Button>
      <Button disabled={busy} onClick={() => void setArchived(nextKind, row)} type="button">{row.archived_at ? 'Restore' : 'Archive'}</Button>
    </div> : <Button onClick={() => openEditor(nextKind, row)} type="button">View</Button>;
  }

  const rows = kind === 'clients' ? clients : kind === 'projects' ? projects : people;
  return (
    <Card className="access-panel directory-panel" role="region" aria-labelledby="directory-title">
      <div className="dashboard-section-heading">
        <h2 id="directory-title">Workspace records</h2>
        {canEdit && <Button appearance="primary" disabled={!rows || busy} onClick={() => openEditor(kind, null)} type="button">
          Add {kind === 'people' ? 'person' : kind === 'clients' ? 'client' : 'project'}
        </Button>}
      </div>
      <p className="muted">People are staffing records, not workspace login accounts. Archived records remain available to restore.</p>
      <div className="directory-tabs" role="group" aria-label="Workspace record categories">
        {(['clients', 'projects', 'people'] as const).map((item) => (
          <Button appearance={kind === item ? 'secondary' : 'subtle'} aria-pressed={kind === item} key={item}
            onClick={() => { setKind(item); setNotice(''); if (clients && projects && people) setError(''); }} type="button">
            {item === 'clients' ? 'Clients' : item === 'projects' ? 'Projects' : 'People'}
          </Button>
        ))}
      </div>
      {error && !editing && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="muted" role="status">{notice}</p>}
      {!rows ? <p className="muted">{error ? 'Workspace records are unavailable.' : 'Loading workspace records...'}</p>
        : rows.length === 0 ? <p className="muted">No {kind} in this workspace.</p>
          : <div className="sortable-table">
            <table className="data-table">
              <thead><tr>
                {kind === 'clients' ? <><th><span className="sortable-header">Name<span className="sort-indicator"></span></span></th>
                <th><span className="sortable-header">Industry<span className="sort-indicator"></span></span></th>
                <th><span className="sortable-header">Status<span className="sort-indicator"></span></span></th></>
                  : kind === 'projects' ? <><th><span className="sortable-header">Name<span className="sort-indicator"></span></span></th>
                <th><span className="sortable-header">Client<span className="sort-indicator"></span></span></th>
                <th><span className="sortable-header">Code<span className="sort-indicator"></span></span></th>
                <th><span className="sortable-header">Status<span className="sort-indicator"></span></span></th>
                <th><span className="sortable-header">Billable<span className="sort-indicator"></span></span></th></>
                    : <><th><span className="sortable-header">Name<span className="sort-indicator"></span></span></th>
                <th><span className="sortable-header">Role<span className="sort-indicator"></span></span></th>
                <th><span className="sortable-header">Department<span className="sort-indicator"></span></span></th>
                <th><span className="sortable-header">Employment<span className="sort-indicator"></span></span></th>
                <th><span className="sortable-header">Capacity<span className="sort-indicator"></span></span></th></>}
                <th>Archived</th><th>Actions</th>
              </tr></thead>
              <tbody>
                {kind === 'clients' && clients?.map((row) => <tr key={row.id}><td>{row.name}</td><td>{row.industry || '—'}</td><td>{row.status}</td><td>{row.archived_at ? 'Yes' : 'No'}</td><td>{actions('clients', row)}</td></tr>)}
                {kind === 'projects' && projects?.map((row) => <tr key={row.id}><td>{row.name}</td><td>{clients?.find((client) => client.id === row.client_id)?.name ?? '—'}</td><td>{row.code || '—'}</td><td>{row.status.replace('_', ' ')}</td><td>{row.billable ? 'Yes' : 'No'}</td><td>{row.archived_at ? 'Yes' : 'No'}</td><td>{actions('projects', row)}</td></tr>)}
                {kind === 'people' && people?.map((row) => <tr key={row.id}><td>{row.first_name} {row.last_name}</td><td>{row.role}</td><td>{row.department || '—'}</td><td>{row.employment_type}</td><td>{row.max_capacity_percent}%</td><td>{row.archived_at ? 'Yes' : 'No'}</td><td>{actions('people', row)}</td></tr>)}
              </tbody>
            </table>
          </div>}
      {editing && <Dialog open onOpenChange={(_, data) => { if (!data.open && !busy) setEditing(null); }}>
        <DialogSurface>
          <form className="form-stack directory-form" onSubmit={(event) => void save(event)}>
            <DialogBody>
              <DialogTitle>{!canEdit ? 'View' : editing?.row ? 'Edit' : 'Add'} {editing?.kind === 'people' ? 'person' : editing?.kind === 'clients' ? 'client' : 'project'}</DialogTitle>
              <fieldset className="directory-fields" disabled={!canEdit || busy}>
              {editing?.kind === 'people' ? <>
                <label>First name<Input autoFocus maxLength={120} required value={form.first_name} onChange={(event) => setField('first_name', event.target.value)} /></label>
                <label>Last name<Input maxLength={120} required value={form.last_name} onChange={(event) => setField('last_name', event.target.value)} /></label>
                <label>Role<Input maxLength={120} required value={form.role} onChange={(event) => setField('role', event.target.value)} /></label>
                <label>Department<Input value={form.department} onChange={(event) => setField('department', event.target.value)} /></label>
                <label>Employment type<Select value={form.employment_type} onChange={(event) => setField('employment_type', event.target.value)}><option>Internal</option><option>External</option><option>B2B</option></Select></label>
                <label>Email<Input type="email" value={form.email} onChange={(event) => setField('email', event.target.value)} /></label>
                <label>Maximum capacity (%)<Input type="number" min={0} max={100} step={1} required value={form.max_capacity_percent} onChange={(event) => setField('max_capacity_percent', event.target.value)} /></label>
                <Checkbox label="Active" checked={form.is_active} onChange={(_, data) => setField('is_active', data.checked === true)} />
                <Checkbox label="Planning placeholder" checked={form.is_placeholder} onChange={(_, data) => setField('is_placeholder', data.checked === true)} />
              </> : <>
                <label>Name<Input autoFocus maxLength={120} required value={form.name} onChange={(event) => setField('name', event.target.value)} /></label>
                {editing?.kind === 'clients' ? <label>Industry<Input value={form.industry} onChange={(event) => setField('industry', event.target.value)} /></label> : <>
                  <label>Client<Select value={form.client_id} onChange={(event) => setField('client_id', event.target.value)}>
                    <option value="">No client</option>
                    {clients?.filter((client) => !client.archived_at || client.id === form.client_id).map((client) => <option key={client.id} value={client.id}>{client.name}{client.archived_at ? ' (archived)' : ''}</option>)}
                  </Select></label>
                  <label>Code<Input value={form.code} onChange={(event) => setField('code', event.target.value)} /></label>
                  <Checkbox label="Billable" checked={form.billable} onChange={(_, data) => setField('billable', data.checked === true)} />
                </>}
                <label>Status<Select value={form.status} onChange={(event) => setField('status', event.target.value)}>
                  {editing?.kind === 'clients' ? <><option value="active">Active</option><option value="lead">Lead</option><option value="completed">Completed</option></>
                    : <><option value="planned">Planned</option><option value="active">Active</option><option value="on_hold">On hold</option><option value="completed">Completed</option></>}
                </Select></label>
              </>}
              <label>Color<input type="color" value={form.color} onChange={(event) => setField('color', event.target.value)} /></label>
              {editing?.kind !== 'clients' && <label>Notes<Textarea value={form.notes} onChange={(event) => setField('notes', event.target.value)} /></label>}
              </fieldset>
              {error && <p className="error-message" role="alert">{error}</p>}
              <div className="dialog-actions">
                <Button disabled={busy} onClick={() => setEditing(null)} type="button">{canEdit ? 'Cancel' : 'Close'}</Button>
                {canEdit && <Button appearance="primary" disabled={busy} type="submit">{busy ? 'Saving…' : 'Save'}</Button>}
              </div>
            </DialogBody>
          </form>
        </DialogSurface>
      </Dialog>}
    </Card>
  );
}
