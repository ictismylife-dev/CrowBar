import { useEffect, useState, useCallback, useRef } from 'react';
import { neon } from '../client';
import type { WorkspaceMember, WorkspaceRole } from '../types';

interface CollaborationState {
  members: WorkspaceMember[];
  currentUserRole: WorkspaceRole | null;
  isOnline: boolean;
  syncStatus: 'idle' | 'syncing' | 'error';
  lastSyncTime: Date | null;
  error: string | null;
}

interface UseWorkspaceCollaborationOptions {
  workspaceId: string;
  userId: string;
  onMembersUpdate?: (members: WorkspaceMember[]) => void;
  onSyncError?: (error: Error) => void;
  enabled?: boolean;
}

export function useWorkspaceCollaboration({
  workspaceId,
  userId,
  onMembersUpdate,
  onSyncError,
  enabled = true
}: UseWorkspaceCollaborationOptions) {
  const [state, setState] = useState<CollaborationState>({
    members: [],
    currentUserRole: null,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    syncStatus: 'idle',
    lastSyncTime: null,
    error: null
  });

  const unsubscribeRef = useRef<(() => void) | null>(null);

  // Online/offline detection
  useEffect(() => {
    const handleOnline = () => setState(prev => ({ ...prev, isOnline: true }));
    const handleOffline = () => setState(prev => ({ ...prev, isOnline: false }));

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Sync workspace members from Neon
  const syncMembers = useCallback(async () => {
    if (!enabled || !workspaceId || !neon) return;

    setState(prev => ({ ...prev, syncStatus: 'syncing', error: null }));
    try {
      // Query workspace members via Neon
      const result = await neon.sql`
        SELECT id, email, name as display_name, role, created_at
        FROM workspace_members
        WHERE workspace_id = ${workspaceId}
        ORDER BY created_at ASC
      `;

      if (result.error) {
        throw new Error(result.error.message || 'Failed to fetch members');
      }

      const members: WorkspaceMember[] = (result.rows || []).map((row: any) => ({
        uid: row.id,
        email: row.email,
        displayName: row.display_name || row.email.split('@')[0],
        photoURL: '',
        role: (row.role || 'editor') as WorkspaceRole,
        joinedVia: 'invited' as const
      }));

      // Find current user's role
      const currentMember = members.find(m => m.uid === userId);

      setState(prev => ({
        ...prev,
        members,
        currentUserRole: currentMember?.role || null,
        syncStatus: 'idle',
        lastSyncTime: new Date()
      }));

      onMembersUpdate?.(members);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      setState(prev => ({
        ...prev,
        syncStatus: 'error',
        error: err.message
      }));
      onSyncError?.(err);
    }
  }, [workspaceId, userId, enabled, onMembersUpdate, onSyncError]);

  // Initial sync
  useEffect(() => {
    if (!enabled) return;
    syncMembers();
  }, [syncMembers, enabled]);

  // Check if current user has admin access
  const isAdmin = useCallback(() => {
    return state.currentUserRole === 'owner';
  }, [state.currentUserRole]);

  // Check if user can edit
  const canEdit = useCallback(() => {
    return state.currentUserRole === 'owner' || state.currentUserRole === 'editor';
  }, [state.currentUserRole]);

  // Add workspace member
  const addMember = useCallback(async (email: string, role: WorkspaceRole = 'editor') => {
    if (!isAdmin()) throw new Error('Only workspace owners can add members');
    if (!neon) throw new Error('Database connection unavailable');

    try {
      const result = await neon.sql`
        INSERT INTO workspace_members (workspace_id, email, name, role)
        VALUES (${workspaceId}, ${email}, ${email.split('@')[0]}, ${role})
        RETURNING id, email, name, role, created_at
      `;

      if (result.error) {
        throw new Error(result.error.message || 'Failed to add member');
      }

      await syncMembers();
    } catch (error) {
      throw error instanceof Error ? error : new Error(String(error));
    }
  }, [workspaceId, isAdmin, syncMembers]);

  // Remove workspace member
  const removeMember = useCallback(async (memberId: string) => {
    if (!isAdmin()) throw new Error('Only workspace owners can remove members');
    if (!neon) throw new Error('Database connection unavailable');

    try {
      const result = await neon.sql`
        DELETE FROM workspace_members
        WHERE id = ${memberId} AND workspace_id = ${workspaceId} AND role != 'owner'
      `;

      if (result.error) {
        throw new Error(result.error.message || 'Failed to remove member');
      }

      await syncMembers();
    } catch (error) {
      throw error instanceof Error ? error : new Error(String(error));
    }
  }, [workspaceId, isAdmin, syncMembers]);

  // Update member role
  const updateMemberRole = useCallback(async (memberId: string, role: WorkspaceRole) => {
    if (!isAdmin()) throw new Error('Only workspace owners can update roles');
    if (!neon) throw new Error('Database connection unavailable');

    try {
      const result = await neon.sql`
        UPDATE workspace_members
        SET role = ${role}
        WHERE id = ${memberId} AND workspace_id = ${workspaceId}
      `;

      if (result.error) {
        throw new Error(result.error.message || 'Failed to update role');
      }

      await syncMembers();
    } catch (error) {
      throw error instanceof Error ? error : new Error(String(error));
    }
  }, [workspaceId, isAdmin, syncMembers]);

  return {
    ...state,
    syncMembers,
    addMember,
    removeMember,
    updateMemberRole,
    isAdmin,
    canEdit
  };
}
