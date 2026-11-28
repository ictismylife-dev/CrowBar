import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Input } from '@fluentui/react-components';
import { connectionConfig, hasBrowserConnection, neon } from './client';

type Admin = { user_id: string; created_at: string };
type PlatformUser = { user_id: string; name: string; email: string };
type PlatformWorkspace = { workspace_id: string; name: string };
type ConsoleView = 'users' | 'workspaces' | 'administrators' | 'connection';

type Props = {
  userId: string;
  email: string;
  onChangeConnection: () => void;
  onSignOut: () => void;
};

function isAdmin(value: unknown): value is Admin {
  return typeof value === 'object' && value !== null &&
    'user_id' in value && typeof value.user_id === 'string' &&
    'created_at' in value && typeof value.created_at === 'string';
}

function isPlatformUser(value: unknown): value is PlatformUser {
  return typeof value === 'object' && value !== null &&
    'user_id' in value && typeof value.user_id === 'string' &&
    'name' in value && typeof value.name === 'string' &&
    'email' in value && typeof value.email === 'string';
}

function isPlatformWorkspace(value: unknown): value is PlatformWorkspace {
  return typeof value === 'object' && value !== null &&
    'workspace_id' in value && typeof value.workspace_id === 'string' &&
    'name' in value && typeof value.name === 'string';
}

export function PlatformConsole({ userId, email, onChangeConnection, onSignOut }: Props) {
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [users, setUsers] = useState<PlatformUser[] | null>(null);
  const [workspaces, setWorkspaces] = useState<PlatformWorkspace[] | null>(null);
  const [view, setView] = useState<ConsoleView>('users');
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadAdmins = useCallback(async () => {
    if (!neon) return;
    setLoading(true);
    try {
      const result = await neon.rpc('list_maintenance_admins');
      if (result.error) throw new Error(result.error.message);
      if (!Array.isArray(result.data) || !result.data.every(isAdmin)) throw new Error('Administrator list returned invalid data.');
      setAdmins(result.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load platform administrators.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadAdmins(); }, [loadAdmins]);

  useEffect(() => {
    if (!neon || (view !== 'users' && view !== 'workspaces')) return;
    let active = true;
    async function loadDirectory() {
      if (!neon) return;
      setError('');
      setDirectoryLoading(true);
      if (view === 'users') setUsers(null);
      else setWorkspaces(null);
      try {
        const result = await neon.rpc(view === 'users' ? 'list_platform_users' : 'list_platform_workspaces');
        if (result.error) throw new Error(result.error.message);
        if (view === 'users') {
          if (!Array.isArray(result.data) || !result.data.every(isPlatformUser)) throw new Error('User list returned invalid data.');
          if (active) setUsers(result.data);
        } else {
          if (!Array.isArray(result.data) || !result.data.every(isPlatformWorkspace)) throw new Error('Workspace list returned invalid data.');
          if (active) setWorkspaces(result.data);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Unable to load the platform directory.');
      } finally {
        if (active) setDirectoryLoading(false);
      }
    }
    void loadDirectory();
    return () => { active = false; };
  }, [view]);

  async function addAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!neon || !targetId.trim()) return;
    setError('');
    setBusy(true);
    try {
      const result = await neon.rpc('add_maintenance_admin', { target_user_id: targetId.trim() });
      if (result.error) throw new Error(result.error.message);
      setTargetId('');
      await loadAdmins();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to add administrator.');
    } finally {
      setBusy(false);
    }
  }

  async function removeAdmin(id: string) {
    if (!neon || !window.confirm(`Remove platform administrator access for ${id}?`)) return;
    setError('');
    setBusy(true);
    try {
      const result = await neon.rpc('remove_maintenance_admin', { target_user_id: id });
      if (result.error) throw new Error(result.error.message);
      await loadAdmins();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to remove administrator.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card setup-wizard platform-console">
        <div className="brand"><img alt="" height="40" src={`${import.meta.env.BASE_URL}crowbar-192.png`} width="40" /><span>CrowBar</span></div>
        <p className="eyebrow">PLATFORM MAINTENANCE</p>
        <h1>Platform console</h1>
        <p className="muted">Signed in as {email}. This role can view account and workspace identifiers, but not workspace contents.</p>
        <nav className="console-nav" aria-label="Platform console">
          {([
            ['users', 'Users'], ['workspaces', 'Workspaces'],
            ['administrators', 'Administrators'], ['connection', 'Connection']
          ] as const).map(([key, label]) => (
            <Button appearance={view === key ? 'secondary' : 'subtle'} aria-pressed={view === key} className={view === key ? 'selected' : ''} key={key} onClick={() => { setError(''); setView(key); }} type="button">{label}</Button>
          ))}
        </nav>
        {error && <p className="error-message setup-error" role="alert">{error}</p>}
        {view === 'users' && <div className="setup-form">
          <h2>Users</h2>
          <p className="muted">Read-only account details from Neon Auth.</p>
          {directoryLoading ? <p role="status">Loading users...</p> : users && (users.length === 0 ? <p className="muted">No users found.</p> : (
            <ul className="directory-list">
              {users.map((account) => <li key={account.user_id}><strong>{account.name}</strong><span>{account.email}</span><code>{account.user_id}</code></li>)}
            </ul>
          ))}
        </div>}
        {view === 'workspaces' && <div className="setup-form">
          <h2>Workspaces</h2>
          <p className="muted">Names and IDs only. Projects and membership data remain private.</p>
          {directoryLoading ? <p role="status">Loading workspaces...</p> : workspaces && (workspaces.length === 0 ? <p className="muted">No workspaces found.</p> : (
            <ul className="directory-list">
              {workspaces.map((workspace) => <li key={workspace.workspace_id}><strong>{workspace.name}</strong><code>{workspace.workspace_id}</code></li>)}
            </ul>
          ))}
        </div>}
        {view === 'connection' && <div className="setup-form">
          <h2>Connection</h2>
          <p>The Data API responded when setup status was checked, and platform setup is complete. Sign-in confirms that Auth responded; this is not a continuous health check.</p>
          <p className="muted">Configuration source: {hasBrowserConnection ? 'this browser' : 'deployment'}. Changes here affect only this browser.</p>
          <p className="muted admin-connection">Auth: {connectionConfig?.authUrl}<br />Data API: {connectionConfig?.dataApiUrl}</p>
          <Button onClick={onChangeConnection} type="button">Change connection</Button>
        </div>}
        {view === 'administrators' && <div className="setup-form">
          <h2>Platform administrators</h2>
          <p className="muted">Grant access only to trusted people. Verify the signed-in user ID before adding it. Workspace members cannot be administrators.</p>
          {loading ? <p role="status">Loading administrators...</p> : (
            <ul className="admin-list">
              {admins.map((admin) => (
                <li key={admin.user_id}>
                  <code>{admin.user_id}</code>
                  {admin.user_id === userId ? <span>Current account</span> : (
                    <Button appearance="subtle" disabled={busy} onClick={() => void removeAdmin(admin.user_id)} type="button">Remove</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <form className="form-stack" onSubmit={(event) => void addAdmin(event)}>
            <label>User ID
              <Input onChange={(event) => setTargetId(event.target.value)} required value={targetId} />
            </label>
            <Button appearance="primary" disabled={busy || !targetId.trim()} type="submit">Add administrator</Button>
          </form>
        </div>}
        <Button appearance="subtle" className="setup-signout" onClick={onSignOut} type="button">Sign out</Button>
      </section>
    </main>
  );
}
