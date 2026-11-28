import type { Allocation, Leave, Person } from './matrixData';

export function personCapacity(person: Person, allocations: Allocation[], leaves: Leave[]) {
  const booked = Array<number>(12).fill(0);
  const reduction = Array<number>(12).fill(0);
  for (const entry of allocations) {
    if (entry.person_id === person.id) booked[entry.month - 1] += entry.percentage;
  }
  if (!person.is_placeholder) {
    for (const leave of leaves) {
      if (leave.person_id !== person.id) continue;
      for (let month = leave.start_month; month <= leave.end_month; month++) {
        reduction[month - 1] = Math.min(100, reduction[month - 1] + leave.impact_percent);
      }
    }
  }
  const available = reduction.map((value) => person.is_placeholder ? 1000000 : Math.max(0, person.max_capacity_percent - value));
  const bench = available.map((capacity, index) => Math.max(0, capacity - booked[index]));
  return { booked, reduction, available, bench };
}
