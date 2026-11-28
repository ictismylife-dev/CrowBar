import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Badge, Button, Card } from '@fluentui/react-components';
import { neon } from './client';
import { apps } from './apps';
import type { AppWorkspace } from './apps/types';

function isAppRow(value: unknown): value is { app_id: string } {
  return typeof value === 'object' && value !== null &&
    'app_id' in value && typeof value.app_id === 'string';
}

async function listInstalledApps(workspaceId: string): Promise<string[]> {
  if (!neon) throw new Error('The database connection is unavailable.');
  const result = await neon.rpc('list_workspace_apps', { target_workspace_id: workspaceId });
  if (result.error) throw new Error(result.error.message);
  if (!Array.isArray(result.data) || !result.data.every(isAppRow)) throw new Error('Workspace app list returned invalid data.');
  return result.data.map((row) => row.app_id);
}

export function WorkspaceDashboardApps({ workspaceId, onOpen, onShop }: {
  workspaceId: string; onOpen: (appId: string) => void; onShop: () => void;
}) {
  const [installed, setInstalled] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setInstalled(null);
    setError('');
    void listInstalledApps(workspaceId).then((ids) => {
      if (active) setInstalled(ids);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Unable to load workspace apps.');
    });
    return () => { active = false; };
  }, [workspaceId, attempt]);

  const enabledApps = apps.filter((app) => app.status === 'available' && installed?.includes(app.id));
  const unavailable = installed?.filter((id) => !apps.some((app) => app.id === id && app.status === 'available')) ?? [];
  return <section className="dashboard-apps" aria-labelledby="dashboard-apps-title">
    <div className="dashboard-section-heading"><h2 id="dashboard-apps-title">Workspace apps</h2>
      <Button appearance="subtle" onClick={onShop} type="button">Visit AppShop →</Button>
    </div>
    {error ? <div><p className="error-message" role="alert">{error}</p><Button onClick={() => setAttempt((value) => value + 1)} type="button">Retry</Button></div>
      : !installed ? <p className="muted" role="status">Loading workspace apps…</p>
        : enabledApps.length === 0 && unavailable.length === 0 ? <p className="muted">No apps have been added to this workspace yet.</p>
          : <div className="dashboard-app-grid">
            {enabledApps.map((app) => <button className="dashboard-app" key={app.id} onClick={() => onOpen(app.id)} type="button">
              <span className="app-card-icon" aria-hidden="true">{app.icon}</span>
              <span className="dashboard-app-copy"><strong>{app.name}</strong><span>{app.description}</span></span>
              <span aria-hidden="true">→</span>
            </button>)}
            {unavailable.map((id) => <div className="dashboard-app dashboard-app-unavailable" key={id}>
              <span className="dashboard-app-copy"><strong>Unavailable app</strong><span>Not included in this CrowBar build: {id}</span></span>
            </div>)}
          </div>}
  </section>;
}

export function WorkspaceApps({ workspace, toolbarSlot, openedId, setOpenedId }: {
  workspace: AppWorkspace | null; toolbarSlot: HTMLElement | null; openedId: string | null;
  setOpenedId: Dispatch<SetStateAction<string | null>>;
}) {
  const [installed, setInstalled] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const workspaceId = workspace?.id;

  const load = useCallback(async () => {
    if (!workspaceId) return;
    const ids = await listInstalledApps(workspaceId);
    setInstalled(ids);
  }, [workspaceId]);

  useEffect(() => {
    let active = true;
    void load().catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Unable to load workspace apps.');
    });
    return () => { active = false; };
  }, [load]);

  useEffect(() => {
    if (installed && openedId && (!installed.includes(openedId) ||
        !apps.some((app) => app.id === openedId && app.status === 'available'))) {
      setError('This app is no longer available in this workspace.');
      setOpenedId(null);
    }
  }, [installed, openedId, setOpenedId]);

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
        <Button appearance="subtle" className="app-back" onClick={() => setOpenedId(null)} type="button">← Back to AppShop</Button>
        <Component key={`${workspace.id}:${opened.id}`} workspace={workspace} toolbarSlot={toolbarSlot} />
      </>
    );
  }
  if (openedId && workspace && !installed && !error) {
    return <p className="muted" role="status">Loading workspace app…</p>;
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
