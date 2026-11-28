import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { neon } from './client';

type OwnerWorkspace = { id: string; name: string };

type Props = {
  userId: string;
  email: string;
  isAdmin: boolean;
  externalError: string;
  onRefresh: (workspaceId?: string) => void;
  onSignOut: () => void;
};

export function SetupWizard({ userId, email, isAdmin, externalError, onRefresh, onSignOut }: Props) {
  const [workspaces, setWorkspaces] = useState<OwnerWorkspace[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(isAdmin);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadWorkspaces = useCallback(async () => {
    if (!neon) return;
    setLoading(true);
    setError('');
    try {
      const [memberships, workspaceResult] = await Promise.all([
        neon.from('workspace_members').select('workspace_id,role').eq('user_id', userId),
        neon.from('workspaces').select('id,name').order('name')
      ]);
      if (memberships.error) throw new Error(memberships.error.message);
      if (workspaceResult.error) throw new Error(workspaceResult.error.message);
      if (!memberships.data || !workspaceResult.data) throw new Error('Workspace data was not returned.');
      const ownerIds = new Set(memberships.data
        .filter((member) => member.role === 'owner' && typeof member.workspace_id === 'string')
        .map((member) => member.workspace_id));
      const owned = workspaceResult.data.filter(
        (workspace): workspace is OwnerWorkspace =>
          typeof workspace.id === 'string' && typeof workspace.name === 'string' && ownerIds.has(workspace.id)
      );
      setWorkspaces(owned);
      setSelectedId((previous) => owned.some((workspace) => workspace.id === previous) ? previous : owned[0]?.id ?? '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load owner workspaces.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (isAdmin) void loadWorkspaces();
  }, [isAdmin, loadWorkspaces]);

  async function createWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!neon || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const result = await neon.rpc('create_workspace', { workspace_name: name.trim() });
      if (result.error) throw new Error(result.error.message);
      if (typeof result.data !== 'string' || !result.data) throw new Error('Workspace creation returned no workspace ID.');
      setName('');
      setSelectedId(result.data);
      await loadWorkspaces();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create the workspace.');
    } finally {
      setBusy(false);
    }
  }

  async function completeSetup() {
    if (!neon || !selectedId) return;
    setBusy(true);
    setError('');
    try {
      const result = await neon.rpc('complete_installation_setup', { owner_workspace_id: selectedId });
      if (result.error) throw new Error(result.error.message);
      onRefresh(selectedId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to complete setup.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card setup-wizard">
        <div className="brand"><img alt="" height="40" src={`${import.meta.env.BASE_URL}crowbar-192.png`} width="40" /><span>CrowBar</span></div>
        <p className="eyebrow">INITIAL SETUP</p>
        <h1>{isAdmin ? 'Set up your workspace' : 'Authorize the administrator'}</h1>
        <ol className="setup-steps" aria-label="Setup progress">
          <li>1. Connect Neon</li>
          <li>2. Administrator</li>
          <li>3. Workspace</li>
        </ol>
        <p className="muted">Signed in as {email}. Platform administration does not grant access to other workspaces.</p>
        {!isAdmin ? (
          <>
            <p>Ask your database operator to authorize this account using its user ID:</p>
            <code className="setup-id">{userId}</code>
            <p className="muted">Verify that this ID belongs to the intended administrator, then run this SQL using the Neon SQL editor or a trusted operator connection:</p>
            <code className="setup-id">{`INSERT INTO public.platform_admins (user_id) VALUES ('${userId.replaceAll("'", "''")}');`}</code>
            <p className="muted">Never enter a database password or connection string in CrowBar.</p>
            <button className="button button-primary" onClick={() => onRefresh()} type="button">Check authorization</button>
          </>
        ) : (
          <>
            <p className="muted">Choose a workspace you own, or create one. You can add projects after setup.</p>
            {loading ? <p role="status">Loading workspaces...</p> : (
              <>
                {workspaces.length > 0 && (
                  <label className="setup-label">
                    Owner workspace
                    <select onChange={(event) => setSelectedId(event.target.value)} value={selectedId}>
                      {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
                    </select>
                  </label>
                )}
                <form className="form-stack setup-form" onSubmit={(event) => void createWorkspace(event)}>
                  <label>
                    New workspace name
                    <input maxLength={80} onChange={(event) => setName(event.target.value)} value={name} />
                  </label>
                  <button className="button button-quiet" disabled={busy || !name.trim()} type="submit">Create workspace</button>
                </form>
                <button className="button button-primary button-wide" disabled={busy || !selectedId} onClick={() => void completeSetup()} type="button">Finish setup</button>
              </>
            )}
          </>
        )}
        {(error || externalError) && <div className="error-message setup-error" role="alert">{error || externalError} {error && <button className="text-button" onClick={() => onRefresh()} type="button">Refresh setup status</button>}</div>}
        <button className="text-button setup-signout" onClick={onSignOut} type="button">Sign out</button>
      </section>
    </main>
  );
}
