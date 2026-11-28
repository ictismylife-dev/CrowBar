import { useRef, useState, type ChangeEvent } from 'react';
import { Button, Card, Select } from '@fluentui/react-components';
import { neon } from './client';
import { parseWorkspaceTransfer, serializeWorkspaceTransfer, validateWorkspaceTransfer, type TransferFormat, type WorkspaceTransfer } from './workspaceTransferFormat';

function isFormat(value: string): value is TransferFormat {
  return value === 'json' || value === 'csv' || value === 'sql';
}

function counts(data: WorkspaceTransfer) {
  return `${data.clients.length} clients, ${data.projects.length} projects, ${data.people.length} people`;
}

function isSummary(value: unknown): value is { added: Record<string, number>; skipped: Record<string, number> } {
  if (typeof value !== 'object' || value === null || !('added' in value) || !('skipped' in value)) return false;
  return [value.added, value.skipped].every((part) =>
    typeof part === 'object' && part !== null && ['clients', 'projects', 'people'].every((key) =>
      key in part && typeof Reflect.get(part, key) === 'number'));
}

export function WorkspaceTransferPanel({ workspaceId, canEdit, onImported }: {
  workspaceId: string;
  canEdit: boolean;
  onImported: (workspaceId: string) => void;
}) {
  const [format, setFormat] = useState<TransferFormat>('json');
  const [file, setFile] = useState<WorkspaceTransfer | null>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileLoadId = useRef(0);

  async function exportFile() {
    setError(''); setNotice(''); setBusy(true);
    try {
      if (!neon) throw new Error('The database connection is unavailable.');
      const result = await neon.rpc('export_workspace_records', { target_workspace_id: workspaceId });
      if (result.error) throw new Error(result.error.message);
      const data = validateWorkspaceTransfer(result.data);
      const contents = serializeWorkspaceTransfer(data, format);
      const url = URL.createObjectURL(new Blob([contents], { type: 'text/plain;charset=utf-8' }));
      try {
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `crowbar-workspace.${format}`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setNotice(`Exported ${counts(data)}, including archived records.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to export this workspace.');
    } finally { setBusy(false); }
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = '';
    const loadId = ++fileLoadId.current;
    setFile(null); setFileName(''); setError(''); setNotice('');
    if (!selected) return;
    try {
      const extension = selected.name.split('.').pop()?.toLowerCase() ?? '';
      if (!isFormat(extension)) throw new Error('Choose a CrowBar JSON, CSV, or SQL export.');
      const parsed = parseWorkspaceTransfer(await selected.text(), extension);
      if (loadId !== fileLoadId.current) return;
      setFile(parsed);
      setFileName(selected.name);
    } catch (cause) {
      if (loadId === fileLoadId.current) setError(cause instanceof Error ? cause.message : 'Unable to read this workspace file.');
    }
  }

  async function importFile() {
    if (!file || !canEdit) return;
    setError(''); setNotice(''); setBusy(true);
    try {
      if (!neon) throw new Error('The database connection is unavailable.');
      const result = await neon.rpc('import_workspace_records', { target_workspace_id: workspaceId, payload: file });
      if (result.error) throw new Error(result.error.message);
      onImported(workspaceId);
      setFile(null); setFileName('');
      if (!isSummary(result.data)) throw new Error('Import completed, but its result was invalid. Refresh to check the records.');
      const { added, skipped } = result.data;
      setNotice(`Added ${added.clients} clients, ${added.projects} projects, ${added.people} people. Skipped existing: ${skipped.clients} clients, ${skipped.projects} projects, ${skipped.people} people.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to import this workspace.');
    } finally { setBusy(false); }
  }

  return (
    <Card className="settings-card">
      <h2>Import and export</h2>
      <p className="muted">Transfer clients, projects and people, including archived records. Workspace access, apps and app data are not included. Keep exports private.</p>
      <div className="form-stack">
        <label>Export format
          <Select value={format} onChange={(event) => { if (isFormat(event.target.value)) setFormat(event.target.value); }}>
            <option value="json">JSON</option><option value="csv">CSV</option><option value="sql">SQL dump</option>
          </Select>
        </label>
        <div><Button disabled={busy} onClick={() => void exportFile()} type="button">Export workspace</Button></div>
        {canEdit ? <>
          <label>Import a CrowBar workspace file
            <input accept=".json,.csv,.sql" disabled={busy} onChange={(event) => void chooseFile(event)} type="file" />
          </label>
          {file && <>
            <p>Preview: {fileName} from {file.workspace_name} — {counts(file)}.</p>
            <p className="muted">Import adds missing records only. Existing records are skipped, not updated. The selected workspace name and membership will not change.</p>
            <div><Button appearance="primary" disabled={busy} onClick={() => void importFile()} type="button">{busy ? 'Importing…' : 'Confirm import'}</Button></div>
          </>}
        </> : <p className="muted">Only owners and editors can import records.</p>}
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </Card>
  );
}
