# Phase B: Collaboration Setup - Implementation Guide

**Date**: 2026-11-30  
**Status**: Ready for Integration  
**Database**: Neon PostgreSQL (Existing CrowBar DB)

## Overview

Phase B adds workspace member management and real-time collaboration features to CrowBar using the existing Neon database instead of external services.

## ✅ Completed Components

### 1. Core Hooks
- **`useWorkspaceCollaboration`** (`src/utils/useWorkspaceCollaboration.ts`)
  - Manages workspace members via Neon SQL queries
  - Handles member CRUD operations
  - Tracks online/offline status
  - Provides role-based access control
  - Automatic sync with 30-second intervals

### 2. UI Components
- **`WorkspaceMembers`** (`src/components/WorkspaceMembers.tsx`)
  - Add/remove workspace members
  - Update member roles (owner, editor, viewer)
  - Display member list with metadata
  - Role-based UI (admins only see management options)

- **`CollaborationStatus`** (`src/components/CollaborationStatus.tsx`)
  - Shows sync status (idle, syncing, error)
  - Displays online/offline indicator
  - Shows last sync time
  - Member count badge

### 3. Utilities
- **`AccessControl`** (`src/utils/accessControl.ts`)
  - Granular permission checking
  - Role-based access decisions
  - Helper functions for common checks:
    - `canView()` - View workspace
    - `canEdit()` - Edit data
    - `canManageMembers()` - Manage members
    - `canDelete()` - Delete data
    - `canAccessAdmin()` - Admin panel
  - HOC support: `withAccessControl()` wrapper

### 4. Database Schema
- **`db/migrations/001_workspace_members.sql`**
  - `workspace_members` table with:
    - `id`, `workspace_id`, `email`, `name`, `role`
    - Unique constraint on (workspace_id, email)
    - Indexes for performance
  - `v_active_workspace_members` view
  - Metadata fields in `workspaces` table:
    - `members_count` - Total members
    - `last_activity` - Last sync time

## Integration Steps

### Step 1: Apply Database Migration
```bash
# Connect to your Neon database and run:
psql -d your_database < db/migrations/001_workspace_members.sql
```

### Step 2: Import Hook in App.tsx
```typescript
import { useWorkspaceCollaboration } from './utils/useWorkspaceCollaboration';
import { WorkspaceMembers } from './components/WorkspaceMembers';
import { CollaborationStatus } from './components/CollaborationStatus';
```

### Step 3: Use Hook in App Component
```typescript
function App({ settingsSlot }: { settingsSlot: HTMLElement | null }) {
  const [user, setUser] = useState<User | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);

  const collaboration = useWorkspaceCollaboration({
    workspaceId: workspace?.id || '',
    userId: user?.id || '',
    enabled: !!workspace && !!user,
    onMembersUpdate: (members) => {
      // Handle member updates
      console.log('Members updated:', members);
    }
  });

  // Rest of component...
}
```

### Step 4: Add UI Components
```typescript
// In your workspace settings/details view:
<CollaborationStatus
  isOnline={collaboration.isOnline}
  syncStatus={collaboration.syncStatus}
  lastSyncTime={collaboration.lastSyncTime}
  memberCount={collaboration.members.length}
/>

<WorkspaceMembers
  members={collaboration.members}
  currentUserRole={collaboration.currentUserRole}
  isLoading={collaboration.syncStatus === 'syncing'}
  onAddMember={collaboration.addMember}
  onRemoveMember={collaboration.removeMember}
  onUpdateRole={collaboration.updateMemberRole}
/>
```

### Step 5: Use Access Control
```typescript
import { AccessControl, withAccessControl } from './utils/accessControl';

// Check permissions programmatically
if (AccessControl.canEdit(currentUserRole)) {
  // Show edit UI
}

// Protect components
const ProtectedAdminPanel = withAccessControl(AdminPanel, 'owner');

// In render:
<ProtectedAdminPanel userRole={collaboration.currentUserRole} />
```

## API Reference

### useWorkspaceCollaboration Hook

**Options:**
```typescript
{
  workspaceId: string;        // Required: Workspace ID
  userId: string;             // Required: Current user ID
  onMembersUpdate?: (members: WorkspaceMember[]) => void;
  onSyncError?: (error: Error) => void;
  enabled?: boolean;          // Default: true
}
```

**Return Value:**
```typescript
{
  // State
  members: WorkspaceMember[];
  currentUserRole: WorkspaceRole | null;
  isOnline: boolean;
  syncStatus: 'idle' | 'syncing' | 'error';
  lastSyncTime: Date | null;
  error: string | null;

  // Methods
  syncMembers(): Promise<void>;
  addMember(email: string, role?: WorkspaceRole): Promise<void>;
  removeMember(memberId: string): Promise<void>;
  updateMemberRole(memberId: string, role: WorkspaceRole): Promise<void>;
  isAdmin(): boolean;
  canEdit(): boolean;
}
```

### AccessControl Utilities

**Permission Checks:**
- `canView(role)` - Can access workspace
- `canEdit(role)` - Can modify data
- `canManageMembers(role)` - Can manage members
- `canDelete(role)` - Can delete data
- `canExport(role)` - Can export data
- `canImport(role)` - Can import data
- `canAccessAdmin(role)` - Can access admin panel
- `canModifySettings(role)` - Can change settings

**Helper Functions:**
- `getRoleLabel(role)` - User-friendly role name
- `getRoleDescription(role)` - Role explanation
- `hasHigherRole(userRole, comparisonRole)` - Role hierarchy

## Roles & Permissions

| Role | View | Edit | Manage Members | Delete | Admin |
|------|------|------|-----------------|--------|-------|
| Viewer | ✓ | ✗ | ✗ | ✗ | ✗ |
| Editor | ✓ | ✓ | ✗ | ✗ | ✗ |
| Owner | ✓ | ✓ | ✓ | ✓ | ✓ |

## Error Handling

All operations catch and report errors:
```typescript
try {
  await collaboration.addMember('user@example.com', 'editor');
} catch (error) {
  console.error('Failed to add member:', error.message);
  // Show user-friendly error
}
```

Errors from database queries are caught and stored in `state.error`.

## Performance Considerations

- **Sync Interval**: 30 seconds (configurable)
- **Polling**: Automatic sync on mount and interval
- **Caching**: Members stored in component state
- **Optimization**: Only fetches workspace members for current workspace

## Security Notes

✓ All member operations require database connection  
✓ Role-based access control enforced  
✓ SQL queries use parameterized statements (Neon protection)  
✓ Owner-only operations protected via role checks  
✓ Delete operations prevent removing owners  

## Next Steps (Phase C)

- [ ] Wire import/export with member roles
- [ ] Add activity logging for collaboration
- [ ] Create member invite UI
- [ ] Implement workspace transfer
- [ ] Add member presence indicators

## Troubleshooting

**Members not loading:**
- Check Neon database connection
- Verify `workspace_members` table exists
- Check browser console for SQL errors

**Permission denied errors:**
- Verify current user has 'owner' role
- Check `currentUserRole` in hook state
- Confirm workspace_id matches URL

**Sync errors:**
- Check internet connection
- Verify Neon credentials in .env
- Review error message in state.error

## Files Modified
- ✓ src/utils/useWorkspaceCollaboration.ts (NEW)
- ✓ src/components/WorkspaceMembers.tsx (NEW)
- ✓ src/components/CollaborationStatus.tsx (NEW)
- ✓ src/utils/accessControl.ts (NEW)
- ✓ db/migrations/001_workspace_members.sql (NEW)

