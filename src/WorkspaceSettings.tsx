import { useEffect, useState, type FormEvent } from 'react';
import { Button, Card, Input } from '@fluentui/react-components';
import { neon } from './client';

type Workspace = { id: string; name: string };

export function WorkspaceSettings({ workspace, onUpdated, onError }: {
  workspace: Workspace;
  onUpdated: (workspace: Workspace) => void;
  onError: (message: string) => void;
}) {
  const [name, setName] = useState(workspace.name);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => { setName(workspace.name); }, [workspace.name]);

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!neon) {
      onError('The database connection is unavailable.');
      return;
    }
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 80) {
      onError('Workspace name must be between 1 and 80 characters.');
      return;
    }
    setBusy(true);
    onError('');
    setNotice('');
    try {
      const result = await neon.from('workspaces')
        .update({ name: trimmedName })
        .eq('id', workspace.id)
        .select('id,name')
        .single();
      if (result.error) throw new Error(result.error.message);
      if (!result.data || result.data.id !== workspace.id || typeof result.data.name !== 'string') {
        throw new Error('Workspace update returned an invalid record.');
      }
      onUpdated({ id: result.data.id, name: result.data.name });
      setName(result.data.name);
      setNotice('Workspace name updated.');
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Unable to update the workspace name.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="access-panel" aria-labelledby="workspace-name-title" role="region">
      <h2 id="workspace-name-title">Workspace name</h2>
      <form className="form-stack access-form" onSubmit={(event) => void rename(event)}>
        <label>Workspace name
          <Input disabled={busy} maxLength={80} onChange={(event) => { setName(event.target.value); setNotice(''); }} required value={name} />
        </label>
        {notice && <p className="muted" role="status">{notice}</p>}
        <Button appearance="primary" disabled={busy || !name.trim() || name.trim() === workspace.name} type="submit">
          {busy ? 'Saving…' : 'Save name'}
        </Button>
      </form>
    </Card>
  );
}
