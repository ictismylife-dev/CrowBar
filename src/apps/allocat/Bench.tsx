import { Button } from '@fluentui/react-components';
import { personCapacity } from './capacity';
import type { Data } from './matrixData';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function Bench({ data, canEdit, onAssign }: {
  data: Data; canEdit: boolean; onAssign: (personId: string, month: number) => void;
}) {
  const people = data.people.filter((person) => person.is_active && !person.archived_at);
  return <>
    <p className="muted">Bench is available capacity after leave and project allocations. Percentages never go below zero.</p>
    {people.length === 0 ? <p>No active people in this workspace.</p> :
      <div className="directory-table-scroll allocat-grid-scroll"><table className="directory-table allocat-table">
        <thead><tr><th>Person</th>{months.map((month) => <th key={month}>{month}</th>)}</tr></thead>
        <tbody>{people.map((person) => {
          const summary = personCapacity(person, data.allocations, data.leaves);
          return <tr key={person.id}><th scope="row">{person.last_name}, {person.first_name}</th>
            {months.map((month, index) => <td className="allocat-cell" key={month}>{canEdit ?
              <Button appearance="subtle" aria-label={`${person.first_name} ${person.last_name}, ${month}: ${summary.bench[index]}% bench`}
                onClick={() => onAssign(person.id, index + 1)} type="button">{summary.bench[index]}%</Button> : `${summary.bench[index]}%`}</td>)}
          </tr>;
        })}</tbody>
      </table></div>}
  </>;
}
