export type TransferFormat = 'json' | 'csv' | 'sql';
type RecordData = Record<string, string | number | boolean | null>;
export type WorkspaceTransfer = {
  format: 'crowbar-workspace';
  version: 1;
  workspace_name: string;
  clients: RecordData[];
  projects: RecordData[];
  people: RecordData[];
};

const fields = {
  clients: ['id', 'name', 'industry', 'color', 'status', 'archived_at', 'created_at'],
  projects: ['id', 'name', 'status', 'client_id', 'code', 'color', 'billable', 'notes', 'archived_at', 'created_at'],
  people: ['id', 'first_name', 'last_name', 'role', 'department', 'employment_type', 'email', 'max_capacity_percent', 'avatar_color', 'is_active', 'is_placeholder', 'notes', 'archived_at', 'created_at']
} as const;
type Kind = keyof typeof fields;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sqlPrefix = '-- CrowBar workspace export v1. Replace TARGET_WORKSPACE_ID before running as an authorized workspace owner or editor.\nSELECT public.import_workspace_records(\'TARGET_WORKSPACE_ID\'::uuid, convert_from(decode(\'';
const sqlSuffix = "', 'hex'), 'UTF8')::jsonb);\n";

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function validDate(value: unknown) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function validRecord(value: unknown, kind: Kind): value is RecordData {
  if (!object(value) || !exactKeys(value, fields[kind])) return false;
  if (typeof value.id !== 'string' || !uuid.test(value.id) || !validDate(value.created_at) ||
      !(value.archived_at === null || validDate(value.archived_at))) return false;
  const strings = kind === 'clients' ? ['name', 'industry', 'color', 'status']
    : kind === 'projects' ? ['name', 'status', 'code', 'color', 'notes']
      : ['first_name', 'last_name', 'role', 'department', 'employment_type', 'email', 'avatar_color', 'notes'];
  if (!strings.every((key) => typeof value[key] === 'string')) return false;
  const requiredNames = kind === 'people' ? ['first_name', 'last_name', 'role'] : ['name'];
  if (!requiredNames.every((key) => {
    const name = value[key];
    if (typeof name !== 'string') return false;
    const length = Array.from(name.replace(/^ +| +$/g, '')).length;
    return length > 0 && length <= 120;
  })) return false;
  if (kind === 'clients') return ['active', 'lead', 'completed'].includes(String(value.status));
  if (kind === 'projects') return ['planned', 'active', 'on_hold', 'completed'].includes(String(value.status)) &&
    (value.client_id === null || (typeof value.client_id === 'string' && uuid.test(value.client_id))) && typeof value.billable === 'boolean';
  return ['Internal', 'External', 'B2B'].includes(String(value.employment_type)) &&
    typeof value.max_capacity_percent === 'number' && Number.isInteger(value.max_capacity_percent) &&
    value.max_capacity_percent >= 0 && value.max_capacity_percent <= 100 &&
    typeof value.is_active === 'boolean' && typeof value.is_placeholder === 'boolean';
}

export function validateWorkspaceTransfer(value: unknown): WorkspaceTransfer {
  if (!object(value) || !exactKeys(value, ['format', 'version', 'workspace_name', 'clients', 'projects', 'people']) ||
      value.format !== 'crowbar-workspace' || value.version !== 1 || typeof value.workspace_name !== 'string') {
    throw new Error('This is not a supported CrowBar workspace file.');
  }
  for (const kind of ['clients', 'projects', 'people'] as const) {
    const records = value[kind];
    if (!Array.isArray(records) || !records.every((record) => validRecord(record, kind))) {
      throw new Error(`Invalid ${kind} records in this workspace file.`);
    }
    const ids = records.map((record: RecordData) => String(record.id).toLowerCase());
    if (new Set(ids).size !== ids.length) throw new Error(`Duplicate ${kind} IDs in this workspace file.`);
  }
  const clients = value.clients as RecordData[];
  const projects = value.projects as RecordData[];
  const people = value.people as RecordData[];
  const clientIds = new Set(clients.map((client) => String(client.id).toLowerCase()));
  if (projects.some((project) => project.client_id !== null && !clientIds.has(String(project.client_id).toLowerCase()))) {
    throw new Error('A project references a client missing from this workspace file.');
  }
  return { format: 'crowbar-workspace', version: 1, workspace_name: value.workspace_name, clients, projects, people };
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else cell += char;
    } else if (char === '"' && cell === '' && !closed) {
      quoted = true;
    } else if (char === ',' || char === '\n' || char === '\r') {
      row.push(cell); cell = ''; closed = false;
      if (char !== ',') {
        rows.push(row); row = [];
        if (char === '\r' && text[i + 1] === '\n') i++;
      }
    } else {
      if (closed || char === '"') throw new Error('Invalid CSV quoting.');
      cell += char;
    }
  }
  if (quoted) throw new Error('Unterminated CSV field.');
  if (row.length || cell || closed) { row.push(cell); rows.push(row); }
  return rows;
}

export function serializeWorkspaceTransfer(data: WorkspaceTransfer, format: TransferFormat): string {
  const valid = validateWorkspaceTransfer(data);
  if (format === 'json') return JSON.stringify(valid, null, 2) + '\n';
  if (format === 'csv') {
    const rows: string[][] = [['record_type', 'record_json'], ['workspace', JSON.stringify(valid.workspace_name)]];
    for (const kind of ['clients', 'projects', 'people'] as const) {
      for (const record of valid[kind]) rows.push([kind, JSON.stringify(record)]);
    }
    return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }
  const bytes = new TextEncoder().encode(JSON.stringify(valid));
  return sqlPrefix + Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('') + sqlSuffix;
}

export function parseWorkspaceTransfer(text: string, format: TransferFormat): WorkspaceTransfer {
  try {
    if (format === 'json') return validateWorkspaceTransfer(JSON.parse(text));
    if (format === 'sql') {
      if (!text.startsWith(sqlPrefix) || !text.endsWith(sqlSuffix)) throw new Error('Only CrowBar-generated SQL exports are supported; SQL is never executed.');
      const hex = text.slice(sqlPrefix.length, -sqlSuffix.length);
      if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) throw new Error('Invalid CrowBar SQL payload.');
      const bytes = Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16));
      return validateWorkspaceTransfer(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
    }
    const rows = parseCsv(text);
    if (rows[0]?.length !== 2 || rows[0][0] !== 'record_type' || rows[0][1] !== 'record_json' ||
        rows[1]?.length !== 2 || rows[1][0] !== 'workspace') throw new Error('Invalid CrowBar CSV header.');
    const data: Record<string, unknown> = {
      format: 'crowbar-workspace', version: 1, workspace_name: JSON.parse(rows[1][1]), clients: [], projects: [], people: []
    };
    for (const row of rows.slice(2)) {
      if (row.length !== 2 || !['clients', 'projects', 'people'].includes(row[0])) throw new Error('Invalid CrowBar CSV record type.');
      const records = data[row[0]];
      if (!Array.isArray(records)) throw new Error('Invalid CrowBar CSV records.');
      records.push(JSON.parse(row[1]));
    }
    return validateWorkspaceTransfer(data);
  } catch (cause) {
    if (cause instanceof SyntaxError) throw new Error('The workspace file contains invalid JSON.');
    throw cause;
  }
}
