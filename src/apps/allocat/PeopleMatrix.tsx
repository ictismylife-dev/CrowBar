import { Fragment, useState } from 'react';
import { Button, Input, Select } from '@fluentui/react-components';
import { personCapacity } from './capacity';
import type { Allocation, Assignment, Data } from './matrixData';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function PeopleMatrix({ data, assignments, canEdit, busy, onEdit, onAssign }: {
  data: Data; assignments: Assignment[]; canEdit: boolean; busy: boolean;
  onEdit: (personId: string, projectId: string, month: number, entry?: Allocation) => void;
  onAssign: (personId: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [employment, setEmployment] = useState('');
  const departments = [...new Set(data.people.map((person) => person.department).filter(Boolean))].sort();
  const employmentTypes = [...new Set(data.people.map((person) => person.employment_type).filter(Boolean))].sort();
  const people = data.people.filter((person) => {
    const hasAssignments = assignments.some((entry) => entry.person.id === person.id);
    const matchesSearch = `${person.first_name} ${person.last_name} ${person.role}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
    return ((person.is_active && !person.archived_at) || hasAssignments) && matchesSearch &&
      (!department || person.department === department) && (!employment || person.employment_type === employment);
  }).sort((a, b) => a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name));

  function toggle(id: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return <>
    <div className="allocat-filter-bar">
      <label>Search people<Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or role" /></label>
      <label>Department<Select value={department} onChange={(event) => setDepartment(event.target.value)}>
        <option value="">All departments</option>{departments.map((value) => <option key={value} value={value}>{value}</option>)}
      </Select></label>
      <label>Employment<Select value={employment} onChange={(event) => setEmployment(event.target.value)}>
        <option value="">All types</option>{employmentTypes.map((value) => <option key={value} value={value}>{value}</option>)}
      </Select></label>
    </div>
    <p className="muted">Monthly totals show booked capacity against available capacity after leave. Expand a person to see their projects.</p>
    {people.length === 0 ? <p>No matching people in this workspace.</p> :
      <div className="directory-table-scroll allocat-grid-scroll">
        <table className="directory-table allocat-table allocat-project-matrix">
          <thead><tr><th scope="col">Person / project</th><th scope="col">Annual average</th>{months.map((month) => <th scope="col" key={month}>{month}</th>)}</tr></thead>
          <tbody>{people.map((person) => {
            const staffAssignments = assignments.filter((entry) => entry.person.id === person.id);
            const summary = personCapacity(person, data.allocations, data.leaves);
            const average = summary.booked.reduce((sum, value) => sum + value, 0) / 12;
            return <Fragment key={person.id}>
              <tr className="allocat-project-row">
                <th scope="row"><Button appearance="subtle" aria-expanded={!collapsed.has(person.id)}
                  aria-label={`${collapsed.has(person.id) ? 'Expand' : 'Collapse'} ${person.first_name} ${person.last_name} projects`}
                  onClick={() => toggle(person.id)} type="button">{collapsed.has(person.id) ? '▸' : '▾'}</Button>
                  {person.last_name}, {person.first_name}{(!person.is_active || person.archived_at) && ' (inactive)'}
                  <span className="allocat-detail">{person.role}{person.department && ` · ${person.department}`} · {person.employment_type}{person.is_placeholder && ' · placeholder'}</span>
                </th>
                <td>{average.toFixed(1)}%</td>
                {months.map((month, index) => <td key={month} className={summary.booked[index] > summary.available[index] ? 'allocat-overtime' : undefined}>
                  {summary.booked[index]}%<span className="allocat-detail">{summary.available[index]}% available</span>
                </td>)}
              </tr>
              {!collapsed.has(person.id) && <>
                {staffAssignments.map(({ project, entries }) => <tr className="allocat-person-row" key={project.id}>
                  <th scope="row">{project.name}{project.archived_at && ' (archived)'}</th>
                  <td>—</td>
                  {months.map((month, index) => {
                    const entry = entries.find((item) => item.month === index + 1);
                    const label = `${person.first_name} ${person.last_name}, ${project.name}, ${month}: ${entry ? `${entry.percentage}%, ${entry.status}` : 'unassigned'}`;
                    return <td className="allocat-cell" key={month}>{canEdit ? <Button appearance="subtle" aria-label={label} disabled={busy}
                      onClick={() => onEdit(person.id, project.id, index + 1, entry)} type="button">{entry ? `${entry.percentage}% · ${entry.status}` : '—'}</Button>
                      : entry ? `${entry.percentage}% · ${entry.status}` : '—'}</td>;
                  })}
                </tr>)}
                {canEdit && person.is_active && !person.archived_at && <tr><td className="allocat-assign-row" colSpan={14}>
                  <Button appearance="subtle" disabled={busy} onClick={() => onAssign(person.id)} type="button">Assign project to {person.first_name} {person.last_name}</Button>
                </td></tr>}
              </>}
            </Fragment>;
          })}</tbody>
        </table>
      </div>}
  </>;
}
