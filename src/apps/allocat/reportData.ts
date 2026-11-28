import { personCapacity } from './capacity';
import type { Data, Person } from './matrixData';

export function buildReports(data: Data, people: Person[]) {
  const personIds = new Set(people.map((person) => person.id));
  const allocations = data.allocations.filter((entry) => personIds.has(entry.person_id));
  const summaries = people.map((person) => ({ person, capacity: personCapacity(person, allocations, data.leaves) }));
  const departmentNames = [...new Set(people.map((person) => person.department))].sort();
  const departments = departmentNames.map((name) => {
    const members = summaries.filter(({ person }) => person.department === name);
    const monthly = Array.from({ length: 12 }, (_, index) => {
      const booked = members.reduce((sum, member) => sum + member.capacity.booked[index], 0);
      const available = members.reduce((sum, member) => sum + member.capacity.available[index], 0);
      return { booked, available, utilization: available > 0 ? booked / available * 100 : null };
    });
    return { department: name || 'Unassigned', headcount: members.length, monthly };
  });
  const efforts = data.projects.map((project) => {
    const monthly = Array.from({ length: 12 }, (_, index) =>
      allocations.filter((entry) => entry.project_id === project.id && entry.month === index + 1)
        .reduce((sum, entry) => sum + entry.percentage / 100, 0));
    const client = data.clients.find((entry) => entry.id === project.client_id);
    return { project: project.name, client: client?.name ?? 'No client', billable: project.billable, monthly };
  }).filter((entry) => entry.monthly.some((value) => value !== 0));
  const billable = Array.from({ length: 12 }, (_, index) => ({
    billable: efforts.filter((entry) => entry.billable).reduce((sum, entry) => sum + entry.monthly[index], 0),
    internal: efforts.filter((entry) => !entry.billable).reduce((sum, entry) => sum + entry.monthly[index], 0),
    bench: summaries.reduce((sum, entry) => sum + entry.capacity.bench[index] / 100, 0),
    leave: summaries.reduce((sum, entry) => sum + entry.capacity.reduction[index] / 100, 0)
  }));
  const persons = summaries.map(({ person, capacity }) => ({
    name: `${person.last_name}, ${person.first_name}`,
    department: person.department || 'Unassigned',
    employment: person.employment_type,
    booked: capacity.booked.reduce((sum, value) => sum + value, 0) / 100,
    bench: capacity.bench.reduce((sum, value) => sum + value, 0) / 100,
    leave: capacity.reduction.reduce((sum, value) => sum + value, 0) / 100,
    overtimeMonths: capacity.booked.filter((value, index) => !person.is_placeholder && value > capacity.available[index]).length,
    overtime: capacity.booked.reduce((sum, value, index) => sum + (person.is_placeholder ? 0 : Math.max(0, value - capacity.available[index])) / 100, 0)
  }));
  return { departments, efforts, billable, persons };
}
