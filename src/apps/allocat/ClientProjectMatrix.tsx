import { Fragment, useMemo, useState } from 'react';
import { Button, Input, Select } from '@fluentui/react-components';
import { buildClientProjectGroups, type Allocation, type Assignment, type Data } from './matrixData';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ClientProjectMatrix({ data, assignments, canEdit, busy, onEdit, onAssign }: {
  data: Data;
  assignments: Assignment[];
  canEdit: boolean;
  busy: boolean;
  onEdit: (personId: string, projectId: string, month: number, entry?: Allocation) => void;
  onAssign: (projectId: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [descending, setDescending] = useState(false);
  const [visibleMonths, setVisibleMonths] = useState(() => months.map(() => true));
  const [search, setSearch] = useState('');
  const [clientId, setClientId] = useState('');
  const groups = useMemo(() => buildClientProjectGroups(data, assignments, descending).flatMap((group) => {
    if (clientId && (group.client?.id ?? 'no-client') !== clientId) return [];
    const term = search.trim().toLocaleLowerCase();
    const projects = group.projects.filter(({ project }) => !term ||
      `${group.client?.name ?? 'No client'} ${project.name} ${project.code}`.toLocaleLowerCase().includes(term));
    return projects.length ? [{ ...group, projects }] : [];
  }), [data, assignments, descending, clientId, search]);
  const visibleCount = visibleMonths.filter(Boolean).length;

  function toggleProject(id: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return <>
    <div className="allocat-filter-bar">
      <label>Search clients and projects<Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Client, project or code" /></label>
      <label>Client<Select value={clientId} onChange={(event) => setClientId(event.target.value)}>
        <option value="">All clients</option><option value="no-client">No client</option>
        {data.clients.map((client) => <option key={client.id} value={client.id}>{client.name}{client.archived_at ? ' (archived)' : ''}</option>)}
      </Select></label>
    </div>
    <div className="allocat-matrix-controls">
      <Button appearance="subtle" onClick={() => setDescending((current) => !current)} type="button">
        Clients: {descending ? 'Z–A' : 'A–Z'}
      </Button>
      <details>
        <summary>Visible months</summary>
        <div className="allocat-month-options">
          {months.map((month, index) => <label key={month}>
            <input checked={visibleMonths[index]} disabled={visibleMonths[index] && visibleCount === 1}
              onChange={() => setVisibleMonths((current) => current.map((visible, i) => i === index ? !visible : visible))} type="checkbox" /> {month}
          </label>)}
        </div>
      </details>
    </div>
    <p className="muted">Project totals show assigned percentages and FTE. Annual FTE averages all 12 months.{canEdit && ' Select an individual month to edit its allocation and status.'}</p>
    {groups.length === 0 ? <p>No projects match these filters. Add projects in Settings or adjust the filters.</p> :
      <div className="directory-table-scroll allocat-grid-scroll">
        <table className="directory-table allocat-table allocat-project-matrix">
          <thead><tr><th scope="col">Client &amp; project</th><th scope="col">Project notes</th>
            {months.map((month, index) => visibleMonths[index] && <th key={month} scope="col">{month}</th>)}
          </tr></thead>
          <tbody>{groups.map(({ client, projects }) => <Fragment key={client?.id ?? 'no-client'}>
            <tr className="allocat-client-row"><th colSpan={2 + visibleCount} scope="rowgroup">
              <span className="allocat-client-label">{client ? <>{client.name}{client.archived_at && ' (archived)'}{client.industry && ` · ${client.industry}`}</> : 'No client'}
                {' · '}{projects.length} {projects.length === 1 ? 'project' : 'projects'}</span>
            </th></tr>
            {projects.map(({ project, assignments: staff, totals, averageFte }) => <Fragment key={project.id}>
              <tr className="allocat-project-row">
                <th scope="row"><Button appearance="subtle" aria-expanded={!collapsed.has(project.id)}
                  aria-label={`${collapsed.has(project.id) ? 'Expand' : 'Collapse'} ${project.name} staff`}
                  onClick={() => toggleProject(project.id)} type="button">{collapsed.has(project.id) ? '▸' : '▾'}</Button>
                  {project.name}{project.archived_at && ' (archived)'}
                  <span className="allocat-detail">{project.code && `${project.code} · `}{staff.length} staff · {averageFte.toFixed(1)} average FTE</span>
                </th>
                <td className="allocat-project-notes">{project.notes || '—'}</td>
                {totals.map((total, index) => visibleMonths[index] && <td key={months[index]}>
                  {total ? <>{total}%<span className="allocat-detail">{(total / 100).toFixed(1)} FTE</span></> : '—'}
                </td>)}
              </tr>
              {!collapsed.has(project.id) && <>
                {staff.map(({ person, entries }) => <tr className="allocat-person-row" key={person.id}>
                  <th scope="row">{person.last_name}, {person.first_name}{(!person.is_active || person.archived_at) && ' (inactive)'}
                    <span className="allocat-detail">{person.role}{person.department && ` · ${person.department}`} · {person.employment_type}{person.is_placeholder && ' · placeholder'}</span>
                  </th>
                  <td>—</td>
                  {months.map((month, index) => {
                    if (!visibleMonths[index]) return null;
                    const entry = entries.find((item) => item.month === index + 1);
                    const text = entry ? `${entry.percentage}% · ${entry.status}` : '—';
                    const label = `${person.first_name} ${person.last_name}, ${project.name}, ${month}: ${entry ? `${entry.percentage}%, ${entry.status}` : 'unassigned'}`;
                    return <td className="allocat-cell" key={month}>{canEdit ? <Button appearance="subtle" aria-label={label}
                      className={entry ? `allocat-status-${entry.status}` : undefined}
                      disabled={busy} onClick={() => onEdit(person.id, project.id, index + 1, entry)} type="button">{text}</Button>
                      : <span className={entry ? `allocat-status-${entry.status}` : undefined}>{text}</span>}</td>;
                  })}
                </tr>)}
                {canEdit && !project.archived_at && <tr><td colSpan={2 + visibleCount} className="allocat-assign-row">
                  <Button appearance="subtle" disabled={busy} onClick={() => onAssign(project.id)} type="button">Assign team member to {project.name}</Button>
                </td></tr>}
              </>}
            </Fragment>)}
          </Fragment>)}</tbody>
        </table>
      </div>}
  </>;
}
