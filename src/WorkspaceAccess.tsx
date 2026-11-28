import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { neon } from './client';

type InviteRole = 'editor' | 'viewer';
type Member = { user_id: string; role: 'owner' | InviteRole };
type OwnerInvitation = { invitation_id: string; user_id: string; role: InviteRole; expires_at: string };
type MyInvitation = { invitation_id: string; workspace_id: string; workspace_name: string; role: InviteRole; expires_at: string };

function isInviteRole(value: unknown): value is InviteRole {
  return value === 'editor' || value === 'viewer';
}

function isMember(value: unknown): value is Member {
  return typeof value === 'object' && value !== null &&
    'user_id' in value && typeof value.user_id === 'string' &&
    'role' in value && (value.role === 'owner' || isInviteRole(value.role));
}

function isOwnerInvitation(value: unknown): value is OwnerInvitation {
  return typeof value === 'object' && value !== null &&
    'invitation_id' in value && typeof value.invitation_id === 'string' &&
    'user_id' in value && typeof value.user_id === 'string' &&
    'role' in value && isInviteRole(value.role) &&
    'expires_at' in value && typeof value.expires_at === 'string';
}

function isMyInvitation(value: unknown): value is MyInvitation {
  return typeof value === 'object' && value !== null &&
    'invitation_id' in value && typeof value.invitation_id === 'string' &&
    'workspace_id' in value && typeof value.workspace_id === 'string' &&
    'workspace_name' in value && typeof value.workspace_name === 'string' &&
    'role' in value && isInviteRole(value.role) &&
    'expires_at' in value && typeof value.expires_at === 'string';
}

function roleLabel(role: InviteRole) {
  return role === 'editor' ? 'Editor' : 'Read only';
}

function expiration(value: string) {
  return new Date(value).toLocaleString();
}

export function WorkspaceInvitations({ onAccepted }: { onAccepted: (workspaceId: string) => void }) {
  const [invitations, setInvitations] = useState<MyInvitation[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!neon) return;
    try {
      const result = await neon.rpc('list_my_workspace_invitations');
      if (result.error) throw new Error(result.error.message);
      if (!Array.isArray(result.data) || !result.data.every(isMyInvitation)) throw new Error('Invitation list returned invalid data.');
      setInvitations(result.data);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load invitations.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function respond(invitation: MyInvitation, accept: boolean) {
    if (!neon) return;
    setBusy(true);
    setError('');
    try {
      const result = await neon.rpc(accept ? 'accept_workspace_invitation' : 'decline_workspace_invitation', {
        target_invitation_id: invitation.invitation_id
      });
      if (result.error) throw new Error(result.error.message);
      if (accept) {
        if (typeof result.data !== 'string' || result.data !== invitation.workspace_id) throw new Error('Invitation acceptance returned an invalid workspace ID. Refresh to see your workspaces.');
        onAccepted(result.data);
      } else {
        await load();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to respond to the invitation.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="access-panel" aria-labelledby="my-invitations-title">
      <div className="dashboard-section-heading">
        <h2 id="my-invitations-title">Workspace invitations</h2>
        <button className="text-button" disabled={busy} onClick={() => void load()} type="button">Refresh</button>
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
      {invitations === null ? <p className="muted">{error ? 'Invitations are unavailable.' : 'Loading invitations...'}</p> : invitations.length === 0 ? <p className="muted">No pending invitations.</p> : (
        <ul className="directory-list">
          {invitations.map((invitation) => (
            <li key={invitation.invitation_id}>
              <strong>{invitation.workspace_name}</strong>
              <span>{roleLabel(invitation.role)} · Expires {expiration(invitation.expires_at)}</span>
              <div className="access-actions">
                <button className="button button-primary" disabled={busy} onClick={() => void respond(invitation, true)} type="button">Accept</button>
                <button className="button button-quiet" disabled={busy} onClick={() => void respond(invitation, false)} type="button">Decline</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function WorkspaceMembers({ workspaceId }: { workspaceId: string }) {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [invitations, setInvitations] = useState<OwnerInvitation[] | null>(null);
  const [targetId, setTargetId] = useState('');
  const [role, setRole] = useState<InviteRole>('viewer');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!neon) return;
    const [memberResult, invitationResult] = await Promise.all([
      neon.rpc('list_workspace_members', { target_workspace_id: workspaceId }),
      neon.rpc('list_workspace_invitations', { target_workspace_id: workspaceId })
    ]);
    if (memberResult.error) throw new Error(memberResult.error.message);
    if (invitationResult.error) throw new Error(invitationResult.error.message);
    if (!Array.isArray(memberResult.data) || !memberResult.data.every(isMember) ||
        !Array.isArray(invitationResult.data) || !invitationResult.data.every(isOwnerInvitation)) {
      throw new Error('Workspace access list returned invalid data.');
    }
    setMembers(memberResult.data);
    setInvitations(invitationResult.data);
  }, [workspaceId]);

  useEffect(() => {
    let active = true;
    void load().catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Unable to load workspace access.');
    });
    return () => { active = false; };
  }, [load]);

  async function mutate(action: () => PromiseLike<{ error: { message: string } | null }>, success: string, onSuccess?: () => void) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await action();
      if (result.error) throw new Error(result.error.message);
      onSuccess?.();
      setNotice(success);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update workspace access.');
    } finally {
      setBusy(false);
    }
  }

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!neon || !targetId.trim()) return;
    const client = neon;
    void mutate(() => client.rpc('invite_workspace_user', {
      target_workspace_id: workspaceId, target_user_id: targetId.trim(), target_role: role
    }), 'Invitation created. The user can respond in CrowBar.', () => setTargetId(''));
  }

  async function refresh() {
    setBusy(true);
    setError('');
    try {
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load workspace access.');
    } finally {
      setBusy(false);
    }
  }

  function changeRole(member: Member, nextRole: string) {
    if (!neon || !isInviteRole(nextRole)) return;
    const client = neon;
    void mutate(() => client.rpc('set_workspace_member_role', {
      target_workspace_id: workspaceId, target_user_id: member.user_id, target_role: nextRole
    }), 'Member role updated.');
  }

  function removeMember(member: Member) {
    if (!neon || !window.confirm(`Remove workspace access for ${member.user_id}?`)) return;
    const client = neon;
    void mutate(() => client.rpc('remove_workspace_member', {
      target_workspace_id: workspaceId, target_user_id: member.user_id
    }), 'Member removed.');
  }

  function cancelInvitation(invitation: OwnerInvitation) {
    if (!neon || !window.confirm(`Cancel the invitation for ${invitation.user_id}?`)) return;
    const client = neon;
    void mutate(() => client.rpc('cancel_workspace_invitation', {
      target_workspace_id: workspaceId, target_invitation_id: invitation.invitation_id
    }), 'Invitation cancelled.');
  }

  return (
    <section className="access-panel" aria-labelledby="workspace-members-title">
      <div className="dashboard-section-heading">
        <h2 id="workspace-members-title">Manage workspace access</h2>
        <button className="text-button" disabled={busy} onClick={() => void refresh()} type="button">Refresh</button>
      </div>
      <p className="muted">Invite an existing CrowBar user by their user ID. Invitations expire after seven days.</p>
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="muted" role="status">{notice}</p>}
      <form className="form-stack access-form" onSubmit={invite}>
        <label>User ID
          <input onChange={(event) => setTargetId(event.target.value)} required value={targetId} />
        </label>
        <label>Role
          <select onChange={(event) => { if (isInviteRole(event.target.value)) setRole(event.target.value); }} value={role}>
            <option value="viewer">Read only</option>
            <option value="editor">Editor</option>
          </select>
        </label>
        <button className="button button-primary" disabled={busy || !targetId.trim()} type="submit">Invite user</button>
      </form>
      <h3>Members</h3>
      {members === null ? <p className="muted">{error ? 'Members are unavailable.' : 'Loading members...'}</p> : (
        <ul className="directory-list">
          {members.map((member) => (
            <li key={member.user_id}>
              <code>{member.user_id}</code>
              {member.role === 'owner' ? <span>Owner</span> : (
                <div className="access-actions">
                  <select aria-label={`Role for ${member.user_id}`} disabled={busy} onChange={(event) => changeRole(member, event.target.value)} value={member.role}>
                    <option value="viewer">Read only</option>
                    <option value="editor">Editor</option>
                  </select>
                  <button className="button button-quiet" disabled={busy} onClick={() => removeMember(member)} type="button">Remove</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <h3>Pending invitations</h3>
      {invitations === null ? <p className="muted">{error ? 'Invitations are unavailable.' : 'Loading invitations...'}</p> : invitations.length === 0 ? <p className="muted">No pending invitations.</p> : (
        <ul className="directory-list">
          {invitations.map((invitation) => (
            <li key={invitation.invitation_id}>
              <code>{invitation.user_id}</code>
              <span>{roleLabel(invitation.role)} · Expires {expiration(invitation.expires_at)}</span>
              <div className="access-actions"><button className="button button-quiet" disabled={busy} onClick={() => cancelInvitation(invitation)} type="button">Cancel invitation</button></div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
