import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { connectionConfig, hasBrowserConnection, neon } from './client';

type Admin = { user_id: string; created_at: string };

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

export function PlatformConsole({ userId, email, onChangeConnection, onSignOut }: Props) {
  const [admins, setAdmins] = useState<Admin[]>([]);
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
      <section className="auth-card setup-wizard">
        <div className="brand"><img alt="" height="40" src={`${import.meta.env.BASE_URL}crowbar-192.png`} width="40" /><span>CrowBar</span></div>
        <p className="eyebrow">PLATFORM MAINTENANCE</p>
        <h1>Platform console</h1>
        <p className="muted">Signed in as {email}. This role cannot access workspaces or their data.</p>
        {error && <p className="error-message setup-error" role="alert">{error}</p>}
        <div className="setup-form">
          <h2>Connection</h2>
          <p>The Data API responded when setup status was checked, and platform setup is complete. Sign-in confirms that Auth responded; this is not a continuous health check.</p>
          <p className="muted">Configuration source: {hasBrowserConnection ? 'this browser' : 'deployment'}. Changes here affect only this browser.</p>
          <p className="muted admin-connection">Auth: {connectionConfig?.authUrl}<br />Data API: {connectionConfig?.dataApiUrl}</p>
          <button className="button button-quiet" onClick={onChangeConnection} type="button">Change connection</button>
        </div>
        <div className="setup-form">
          <h2>Platform administrators</h2>
          <p className="muted">Grant access only to trusted people. Verify the signed-in user ID before adding it. Workspace members cannot be administrators.</p>
          {loading ? <p role="status">Loading administrators...</p> : (
            <ul className="admin-list">
              {admins.map((admin) => (
                <li key={admin.user_id}>
                  <code>{admin.user_id}</code>
                  {admin.user_id === userId ? <span>Current account</span> : (
                    <button className="text-button" disabled={busy} onClick={() => void removeAdmin(admin.user_id)} type="button">Remove</button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <form className="form-stack" onSubmit={(event) => void addAdmin(event)}>
            <label>User ID
              <input onChange={(event) => setTargetId(event.target.value)} required value={targetId} />
            </label>
            <button className="button button-primary" disabled={busy || !targetId.trim()} type="submit">Add administrator</button>
          </form>
        </div>
        <button className="text-button setup-signout" onClick={onSignOut} type="button">Sign out</button>
      </section>
    </main>
  );
}
