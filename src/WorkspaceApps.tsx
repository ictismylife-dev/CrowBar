import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card } from '@fluentui/react-components';
import { neon } from './client';
import { apps } from './apps';
import type { AppWorkspace } from './apps/types';

function isAppRow(value: unknown): value is { app_id: string } {
  return typeof value === 'object' && value !== null &&
    'app_id' in value && typeof value.app_id === 'string';
}

export function WorkspaceApps({ workspace, toolbarSlot }: { workspace: AppWorkspace | null; toolbarSlot: HTMLElement | null }) {
  const [installed, setInstalled] = useState<string[] | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const workspaceId = workspace?.id;

  const load = useCallback(async () => {
    if (!neon || !workspaceId) return;
    const result = await neon.rpc('list_workspace_apps', { target_workspace_id: workspaceId });
    if (result.error) throw new Error(result.error.message);
    if (!Array.isArray(result.data) || !result.data.every(isAppRow)) throw new Error('Workspace app list returned invalid data.');
    const ids = result.data.map((row) => row.app_id);
    setInstalled(ids);
    setOpenedId((current) => current && ids.includes(current) ? current : null);
  }, [workspaceId]);

  useEffect(() => {
    let active = true;
    void load().catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Unable to load workspace apps.');
    });
    return () => { active = false; };
  }, [load]);

  async function refresh() {
    setBusy(true);
    setError('');
    try {
      await load();
    } catch (cause) {
      setInstalled(null);
      setOpenedId(null);
      setError(cause instanceof Error ? cause.message : 'Unable to load workspace apps.');
    } finally {
      setBusy(false);
    }
  }

  async function setEnabled(appId: string, enabled: boolean) {
    if (!neon || !workspace) return;
    if (!enabled && !window.confirm('Remove this app from the workspace? Its data will be preserved.')) return;
    setBusy(true);
    setError('');
    try {
      const result = await neon.rpc('set_workspace_app_enabled', {
        target_workspace_id: workspace.id, target_app_id: appId, enabled
      });
      if (result.error) throw new Error(result.error.message);
      await load();
    } catch (cause) {
      setInstalled(null);
      setOpenedId(null);
      setError(cause instanceof Error ? cause.message : 'Unable to update workspace apps.');
    } finally {
      setBusy(false);
    }
  }

  const opened = apps.find((app) => app.id === openedId && app.status === 'available');
  if (opened && opened.status === 'available' && workspace && installed?.includes(opened.id)) {
    const Component = opened.component;
    return (
      <>
        <Button appearance="subtle" className="app-back" onClick={() => setOpenedId(null)} type="button">← Back to apps</Button>
        <Component key={`${workspace.id}:${opened.id}`} workspace={workspace} toolbarSlot={toolbarSlot} />
      </>
    );
  }

  const unknownIds = installed?.filter((id) => !apps.some((app) => app.id === id && app.status === 'available')) ?? [];
  return (
    <>
      {workspace ? (
        <div className="dashboard-section-heading">
          <p className="muted">Apps for {workspace.name}. Removing an app preserves its data.</p>
          <Button appearance="subtle" disabled={busy} onClick={() => void refresh()} type="button">Refresh</Button>
        </div>
      ) : <p className="muted">Select or create a workspace to manage apps.</p>}
      {error && <p className="error-message app-list-error" role="alert">{error}</p>}
      {workspace && !installed && !error && <p className="muted" role="status">Loading workspace apps...</p>}
      {apps.every((app) => app.status === 'planned') && <p className="muted">No apps are available to add yet.</p>}
      <div className="app-list">
        {apps.map((app) => {
          const enabled = installed?.includes(app.id) ?? false;
          return (
            <Card className="app-card" key={app.id}>
              <div className="app-card-icon">{app.icon}</div>
              <div className="app-card-copy">
                <div className="app-title-line">
                  <h2>{app.name}</h2>
                  {app.status === 'planned' ? <Badge appearance="tint" color="warning">Future module</Badge> : enabled && <Badge appearance="tint" color="success">Added</Badge>}
                </div>
                <p>{app.description}</p>
                {app.status === 'available' && workspace && installed && (
                  <div className="app-actions">
                    {enabled && <Button disabled={busy} onClick={() => setOpenedId(app.id)} type="button">Open</Button>}
                    {workspace.role === 'owner' && <Button disabled={busy} onClick={() => void setEnabled(app.id, !enabled)} type="button">{enabled ? 'Remove' : 'Add to workspace'}</Button>}
                    {!enabled && workspace.role !== 'owner' && <span className="muted">Not added to this workspace.</span>}
                  </div>
                )}
              </div>
            </Card>
          );
        })}
        {unknownIds.map((id) => (
          <Card className="app-card" key={id}>
            <div className="app-card-copy">
              <div className="app-title-line"><h2>Unavailable app</h2><Badge appearance="tint" color="success">Added</Badge></div>
              <p>This app is not included in this CrowBar build: <code>{id}</code>.</p>
              {workspace?.role === 'owner' && <div className="app-actions"><Button disabled={busy} onClick={() => void setEnabled(id, false)} type="button">Remove</Button></div>}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
