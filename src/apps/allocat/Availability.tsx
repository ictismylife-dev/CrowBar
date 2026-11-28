import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Input, Select, Textarea } from '@fluentui/react-components';
import { neon } from '../../client';
import { personCapacity } from './capacity';
import type { Data, Leave } from './matrixData';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fields = 'id,person_id,planning_year,category,title,start_month,end_month,impact_percent,notes';
type Form = { personId: string; category: string; title: string; start: string; end: string; impact: string; notes: string };
const emptyForm = (): Form => ({ personId: '', category: 'Vacation', title: 'Vacation', start: '1', end: '1', impact: '50', notes: '' });

export function isLeave(value: unknown): value is Leave {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' && typeof row.person_id === 'string' && Number.isInteger(row.planning_year) &&
    typeof row.category === 'string' && typeof row.title === 'string' &&
    typeof row.start_month === 'number' && Number.isInteger(row.start_month) && row.start_month >= 1 &&
    typeof row.end_month === 'number' && Number.isInteger(row.end_month) && row.end_month >= row.start_month && row.end_month <= 12 &&
    typeof row.impact_percent === 'number' && Number.isFinite(row.impact_percent) && row.impact_percent >= 0 &&
    row.impact_percent <= 100 && typeof row.notes === 'string';
}

export function Availability({ data, workspaceId, year, canEdit, onChanged, onBusyChange }: {
  data: Data; workspaceId: string; year: number; canEdit: boolean; onChanged: (leaves: Leave[]) => void; onBusyChange: (busy: boolean) => void;
}) {
  const [form, setForm] = useState<Form>(emptyForm);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  function edit(entry: Leave) {
    setEditing(entry.id);
    setForm({ personId: entry.person_id, category: entry.category, title: entry.title, start: String(entry.start_month),
      end: String(entry.end_month), impact: String(entry.impact_percent), notes: entry.notes });
    setError(''); setNotice('');
  }
  function reset() { setForm(emptyForm()); setEditing(null); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!neon || !canEdit) { setError('A workspace editor and an available database connection are required.'); return; }
    const person = data.people.find((entry) => entry.id === form.personId);
    const start = Number(form.start); const end = Number(form.end); const impact = Number(form.impact);
    if (!person || !form.category.trim() || !form.title.trim() || !form.impact.trim() || !Number.isFinite(impact) ||
        impact < 0 || impact > 100 || !Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > 12 || start > end) {
      setError('Choose a person and enter a category, title, valid month range and impact between 0 and 100.'); return;
    }
    const values = { person_id: person.id, category: form.category.trim(), title: form.title.trim(),
      start_month: start, end_month: end, impact_percent: impact, notes: form.notes.trim() };
    setBusy(true); onBusyChange(true); setError(''); setNotice('');
    try {
      const request = editing
        ? neon.from('allocat_leave').update(values).eq('workspace_id', workspaceId).eq('planning_year', year).eq('id', editing)
        : neon.from('allocat_leave').insert({ ...values, workspace_id: workspaceId, planning_year: year });
      const result = await request.select(fields).single();
      if (result.error) throw new Error(result.error.message);
      if (!isLeave(result.data) || result.data.person_id !== person.id || result.data.planning_year !== year ||
          (editing !== null && result.data.id !== editing)) throw new Error('Leave was saved, but its response was invalid. Reopen AlloCat to refresh.');
      if (mounted.current) {
        onChanged([...data.leaves.filter((entry) => entry.id !== result.data.id), result.data]);
        reset(); setNotice('Leave saved.');
      }
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : 'Unable to save leave.');
    } finally { if (mounted.current) { setBusy(false); onBusyChange(false); } }
  }
  async function remove(entry: Leave) {
    if (!neon || !canEdit || !window.confirm(`Remove "${entry.title}" from this planning year?`)) return;
    setBusy(true); onBusyChange(true); setError(''); setNotice('');
    try {
      const result = await neon.from('allocat_leave').delete().eq('workspace_id', workspaceId)
        .eq('planning_year', year).eq('id', entry.id).select('id').single();
      if (result.error) throw new Error(result.error.message);
      if (!result.data || result.data.id !== entry.id) throw new Error('The removed leave could not be verified. Reopen AlloCat to refresh.');
      if (mounted.current) {
        onChanged(data.leaves.filter((leave) => leave.id !== entry.id));
        if (editing === entry.id) reset();
        setNotice('Leave removed.');
      }
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : 'Unable to remove leave.');
    } finally { if (mounted.current) { setBusy(false); onBusyChange(false); } }
  }
  const active = data.people.filter((person) => person.is_active && !person.archived_at);
  return <>
    <p className="muted">Leave reduces a person's available capacity in each selected month. Overlapping impacts add up to a maximum of 100%.</p>
    {error && <p className="error-message" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="directory-table-scroll allocat-grid-scroll"><table className="directory-table allocat-table">
      <thead><tr><th>Person</th>{months.map((month) => <th key={month}>{month}</th>)}</tr></thead>
      <tbody>{active.map((person) => {
        const summary = personCapacity(person, data.allocations, data.leaves);
        return <tr key={person.id}><th scope="row">{person.last_name}, {person.first_name}</th>
          {months.map((month, index) => <td key={month}>{summary.available[index]}% available
            {summary.reduction[index] > 0 && <span className="allocat-detail">{summary.reduction[index]}% leave</span>}</td>)}</tr>;
      })}</tbody>
    </table></div>
    {active.length === 0 && <p>No active people in this workspace.</p>}
    <h3>Scheduled leave</h3>
    {data.leaves.length === 0 ? <p>No leave scheduled for {year}.</p> :
      <div className="directory-table-scroll"><table className="directory-table">
        <thead><tr><th>Person</th><th>Category</th><th>Title</th><th>Months</th><th>Impact</th><th>Notes</th>{canEdit && <th>Actions</th>}</tr></thead>
        <tbody>{data.leaves.map((entry) => {
          const person = data.people.find((item) => item.id === entry.person_id);
          return <tr key={entry.id}><td>{person ? `${person.last_name}, ${person.first_name}${(!person.is_active || person.archived_at) ? ' (inactive)' : ''}` : entry.person_id}</td>
            <td>{entry.category}</td><td>{entry.title}</td><td>{months[entry.start_month - 1]}–{months[entry.end_month - 1]}</td>
            <td>{entry.impact_percent}%</td><td>{entry.notes || '—'}</td>
            {canEdit && <td><Button disabled={busy} onClick={() => edit(entry)} type="button">Edit</Button>{' '}
              <Button disabled={busy} onClick={() => void remove(entry)} type="button">Remove</Button></td>}</tr>;
        })}</tbody>
      </table></div>}
    {canEdit && <form className="form-stack allocat-form" onSubmit={(event) => void save(event)}>
      <h3>{editing ? 'Edit leave' : 'Schedule leave'}</h3>
      <label>Person<Select disabled={busy} required value={form.personId} onChange={(event) => setForm((current) => ({ ...current, personId: event.target.value }))}>
        <option value="">Select a person</option>{data.people.filter((person) => (person.is_active && !person.archived_at) || person.id === form.personId)
          .map((person) => <option key={person.id} value={person.id}>{person.last_name}, {person.first_name}{(!person.is_active || person.archived_at) ? ' (inactive)' : ''}</option>)}
      </Select></label>
      <label>Category<Input disabled={busy} maxLength={120} required value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} /></label>
      <label>Title<Input disabled={busy} maxLength={120} required value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} /></label>
      <label>Start month<Select disabled={busy} value={form.start} onChange={(event) => setForm((current) => ({ ...current, start: event.target.value }))}>
        {months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</Select></label>
      <label>End month<Select disabled={busy} value={form.end} onChange={(event) => setForm((current) => ({ ...current, end: event.target.value }))}>
        {months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</Select></label>
      <label>Impact per month (%)<Input disabled={busy} min={0} max={100} step="any" type="number" required value={form.impact} onChange={(event) => setForm((current) => ({ ...current, impact: event.target.value }))} /></label>
      <label>Notes<Textarea disabled={busy} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} /></label>
      <div><Button appearance="primary" disabled={busy || !form.personId} type="submit">{busy ? 'Saving…' : 'Save leave'}</Button>{' '}
        {editing && <Button disabled={busy} onClick={reset} type="button">Cancel</Button>}</div>
    </form>}
  </>;
}
