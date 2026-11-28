import { useMemo, useState } from 'react';
import { Button, Select } from '@fluentui/react-components';
import type { Data } from './matrixData';
import { buildReports } from './reportData';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
type Tab = 'departments' | 'billable' | 'projects' | 'people';
type Cell = string | number;

function csvCell(value: Cell) {
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function download(name: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Reports({ data, year }: { data: Data; year: number }) {
  const [tab, setTab] = useState<Tab>('departments');
  const [department, setDepartment] = useState('');
  const [employment, setEmployment] = useState('');
  const [exportError, setExportError] = useState('');
  const active = data.people.filter((person) => person.is_active && !person.archived_at);
  const departments = [...new Set(active.map((person) => person.department).filter(Boolean))].sort();
  const employmentTypes = [...new Set(active.map((person) => person.employment_type).filter(Boolean))].sort();
  const people = active.filter((person) => (!department || person.department === department) && (!employment || person.employment_type === employment));
  const report = useMemo(() => buildReports(data, people), [data, department, employment]);
  let headings: string[];
  let rows: Cell[][];
  if (tab === 'departments') {
    headings = ['Department', 'People', ...months.map((month) => `${month} utilization`)];
    rows = report.departments.map((entry) => [entry.department, entry.headcount, ...entry.monthly.map((month) => month.utilization === null ? 'No capacity' : `${month.utilization.toFixed(1)}%`)]);
  } else if (tab === 'billable') {
    headings = ['Effort (person-months)', ...months, 'Annual total'];
    rows = (['billable', 'internal', 'bench', 'leave'] as const).map((kind) => {
      const values = report.billable.map((month) => month[kind]);
      return [kind[0].toUpperCase() + kind.slice(1), ...values.map((value) => value.toFixed(2)), values.reduce((sum, value) => sum + value, 0).toFixed(2)];
    });
  } else if (tab === 'projects') {
    headings = ['Client', 'Project', 'Type', ...months, 'Annual person-months'];
    rows = report.efforts.map((entry) => [entry.client, entry.project, entry.billable ? 'Billable' : 'Internal',
      ...entry.monthly.map((value) => value.toFixed(2)), entry.monthly.reduce((sum, value) => sum + value, 0).toFixed(2)]);
  } else {
    headings = ['Person', 'Department', 'Employment', 'Booked person-months', 'Bench person-months', 'Leave person-months', 'Overtime months', 'Overtime person-months'];
    rows = report.persons.map((entry) => [entry.name, entry.department, entry.employment, entry.booked.toFixed(2), entry.bench.toFixed(2),
      entry.leave.toFixed(2), entry.overtimeMonths, entry.overtime.toFixed(2)]);
  }
  function exportFile(name: string, contents: string, type: string) {
    setExportError('');
    try {
      download(name, contents, type);
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : 'Unable to export the report.');
    }
  }
  return <>
    <div className="allocat-filter-bar">
      <label>Department<Select value={department} onChange={(event) => setDepartment(event.target.value)}>
        <option value="">All departments</option>{departments.map((value) => <option key={value} value={value}>{value}</option>)}
      </Select></label>
      <label>Employment<Select value={employment} onChange={(event) => setEmployment(event.target.value)}>
        <option value="">All types</option>{employmentTypes.map((value) => <option key={value} value={value}>{value}</option>)}
      </Select></label>
    </div>
    <div className="dashboard-section-heading"><h2>Planning reports · {year}</h2><div className="access-actions">
      <Button onClick={() => exportFile(`allocat-${tab}-${year}.csv`, [headings, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8')} type="button">Export CSV</Button>
      <Button onClick={() => exportFile(`allocat-report-${year}.json`, JSON.stringify({ year, filters: { department, employment }, ...report }, null, 2), 'application/json;charset=utf-8')} type="button">Export report JSON</Button>
    </div></div>
    {exportError && <p className="error-message" role="alert">{exportError}</p>}
    <div className="directory-tabs" role="group" aria-label="Report category">
      {([['departments', 'Department utilization'], ['billable', 'Billable & internal'], ['projects', 'Clients & projects'], ['people', 'Overtime, bench & leave']] as const).map(([id, label]) =>
        <Button appearance={tab === id ? 'secondary' : 'subtle'} aria-pressed={tab === id} key={id} onClick={() => setTab(id)} type="button">{label}</Button>)}
    </div>
    <p className="muted">Reports use active people in this workspace. Person-months are summed percentages divided by 100; utilization compares bookings with capacity after leave.</p>
    <div className="directory-table-scroll allocat-grid-scroll"><table className="directory-table allocat-table">
      <thead><tr>{headings.map((heading) => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody>
    </table></div>
    {rows.length === 0 && <p>No report data for the selected filters.</p>}
  </>;
}
