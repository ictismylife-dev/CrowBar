// CrowBar type definitions
export type WorkspaceRole = 'owner' | 'editor' | 'viewer';

export interface WorkspaceMember {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: WorkspaceRole;
  joinedVia: 'bootstrap' | 'invite' | 'code' | 'approval';
}

export interface Workspace {
  id: string;
  name: string;
  description?: string;
}
