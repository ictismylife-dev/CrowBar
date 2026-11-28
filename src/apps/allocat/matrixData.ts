export type Person = { id: string; first_name: string; last_name: string; role: string; department: string; employment_type: string; max_capacity_percent: number; is_active: boolean; is_placeholder: boolean; archived_at: string | null };
export type Project = { id: string; name: string; client_id: string | null; code: string; billable: boolean; notes: string; archived_at: string | null };
export type Client = { id: string; name: string; industry: string; archived_at: string | null };
export type Status = 'unknown' | 'planned' | 'confirmed';
export type Allocation = { person_id: string; project_id: string; planning_year: number; month: number; percentage: number; status: Status };
export type Leave = { id: string; person_id: string; planning_year: number; category: string; title: string; start_month: number; end_month: number; impact_percent: number; notes: string };
export type Data = { people: Person[]; projects: Project[]; clients: Client[]; allocations: Allocation[]; leaves: Leave[] };
export type Assignment = { person: Person; project: Project; entries: Allocation[] };
export type ProjectGroup = { project: Project; assignments: Assignment[]; totals: number[]; averageFte: number };
export type ClientGroup = { client: Client | null; projects: ProjectGroup[] };

export function buildAssignments(data: Data): Assignment[] {
  const people = new Map(data.people.map((person) => [person.id, person]));
  const projects = new Map(data.projects.map((project) => [project.id, project]));
  const groups = new Map<string, Assignment>();
  for (const entry of data.allocations) {
    const person = people.get(entry.person_id);
    const project = projects.get(entry.project_id);
    if (!person || !project) throw new Error('An allocation references an unavailable person or project.');
    const key = `${person.id}:${project.id}`;
    const group = groups.get(key) ?? { person, project, entries: [] };
    group.entries.push(entry);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) =>
    a.person.last_name.localeCompare(b.person.last_name) || a.person.first_name.localeCompare(b.person.first_name) || a.project.name.localeCompare(b.project.name));
}

export function buildClientProjectGroups(data: Data, assignments: Assignment[], descending = false): ClientGroup[] {
  const clients = new Map(data.clients.map((client) => [client.id, client]));
  const groups = new Map<string | null, ClientGroup>();
  for (const project of data.projects) {
    const projectAssignments = assignments.filter((entry) => entry.project.id === project.id);
    if (project.archived_at && projectAssignments.length === 0) continue;
    const client = project.client_id === null ? null : clients.get(project.client_id);
    if (client === undefined) throw new Error('A project references an unavailable client.');
    const totals = Array<number>(12).fill(0);
    for (const assignment of projectAssignments) {
      for (const entry of assignment.entries) totals[entry.month - 1] += entry.percentage;
    }
    const averageFte = Number((totals.reduce((sum, total) => sum + total, 0) / 1200).toFixed(1));
    const group = groups.get(project.client_id) ?? { client, projects: [] };
    group.projects.push({ project, assignments: projectAssignments, totals, averageFte });
    groups.set(project.client_id, group);
  }
  const result = [...groups.values()];
  for (const group of result) group.projects.sort((a, b) => a.project.name.localeCompare(b.project.name));
  return result.sort((a, b) => {
    if (!a.client) return 1;
    if (!b.client) return -1;
    return a.client.name.localeCompare(b.client.name) * (descending ? -1 : 1);
  });
}
