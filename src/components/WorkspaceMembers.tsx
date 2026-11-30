import { useState } from 'react';
import { Button, Input, Select } from '@fluentui/react-components';
import { DeleteRegular, AddRegular } from '@fluentui/react-icons';
import type { WorkspaceMember, WorkspaceRole } from '../types';

interface WorkspaceMembersProps {
  members: WorkspaceMember[];
  currentUserRole: WorkspaceRole | null;
  isLoading?: boolean;
  onAddMember?: (email: string, role: WorkspaceRole) => Promise<void>;
  onRemoveMember?: (memberId: string) => Promise<void>;
  onUpdateRole?: (memberId: string, role: WorkspaceRole) => Promise<void>;
}

const WORKSPACE_ROLES: WorkspaceRole[] = ['owner', 'editor', 'viewer'];

export function WorkspaceMembers({
  members,
  currentUserRole,
  isLoading = false,
  onAddMember,
  onRemoveMember,
  onUpdateRole
}: WorkspaceMembersProps) {
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<WorkspaceRole>('editor');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);

  const isAdmin = currentUserRole === 'owner' || currentUserRole === 'admin';
  const canManage = isAdmin;

  async function handleAddMember() {
    if (!newEmail || !onAddMember) return;
    setAdding(true);
    setError('');
    try {
      await onAddMember(newEmail, newRole);
      setNewEmail('');
      setNewRole('editor');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to add member');
    } finally {
      setAdding(false);
    }
  }

  async function handleRemoveMember(memberId: string) {
    if (!onRemoveMember) return;
    setRemoving(memberId);
    setError('');
    try {
      await onRemoveMember(memberId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to remove member');
    } finally {
      setRemoving(null);
    }
  }

  async function handleUpdateRole(memberId: string, role: WorkspaceRole) {
    if (!onUpdateRole) return;
    try {
      await onUpdateRole(memberId, role);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to update role');
    }
  }

  return (
    <div className="workspace-members-panel">
      <h3>Workspace Members</h3>

      {error && <p className="error-message" role="alert">{error}</p>}

      {canManage && (
        <div className="members-add-form">
          <h4>Add Member</h4>
          <div className="form-row">
            <Input
              autoComplete="email"
              disabled={adding || isLoading}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="member@example.com"
              type="email"
              value={newEmail}
            />
            <Select
              disabled={adding || isLoading}
              onChange={(e) => setNewRole(e.target.value as WorkspaceRole)}
              value={newRole}
            >
              {WORKSPACE_ROLES.map(role => (
                <option key={role} value={role}>
                  {role.charAt(0).toUpperCase() + role.slice(1)}
                </option>
              ))}
            </Select>
            <Button
              appearance="primary"
              disabled={!newEmail || adding || isLoading}
              icon={<AddRegular />}
              onClick={handleAddMember}
              type="button"
            >
              Add
            </Button>
          </div>
        </div>
      )}

      <div className="members-list">
        <h4>Members ({members.length})</h4>
        {members.length === 0 ? (
          <p className="muted">No members yet</p>
        ) : (
          <table className="members-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Joined</th>
                {canManage && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {members.map(member => (
                <tr key={member.uid}>
                  <td>{member.displayName}</td>
                  <td>{member.email || '—'}</td>
                  <td>
                    {canManage && member.role !== 'owner' ? (
                      <Select
                        disabled={isLoading || removing === member.uid}
                        onChange={(e) => handleUpdateRole(member.uid, e.target.value as WorkspaceRole)}
                        value={member.role}
                      >
                        {WORKSPACE_ROLES.filter(r => r !== 'owner').map(role => (
                          <option key={role} value={role}>
                            {role.charAt(0).toUpperCase() + role.slice(1)}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <span>{member.role.charAt(0).toUpperCase() + member.role.slice(1)}</span>
                    )}
                  </td>
                  <td className="muted text-xs">
                    {member.joinedVia}
                  </td>
                  {canManage && (
                    <td>
                      <Button
                        appearance="subtle"
                        disabled={isLoading || removing === member.uid || member.role === 'owner'}
                        icon={<DeleteRegular />}
                        onClick={() => handleRemoveMember(member.uid)}
                        size="small"
                        title={member.role === 'owner' ? 'Cannot remove owner' : 'Remove member'}
                        type="button"
                      >
                        Remove
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
