# Phase C: Data Management - Implementation Guide

**Date**: 2026-11-30  
**Status**: Ready for Integration  
**Database**: Neon PostgreSQL (Existing CrowBar DB)

## Overview

Phase C adds data management capabilities including import/export, validation, backups, and activity logging for workspace collaboration tracking.

## ✅ Completed Components

### 1. Data Validation Framework
**File**: `src/utils/dataValidation.ts`

Comprehensive validation for workspace data with methods:
- `validateWorkspace()` - Validate workspace structure
- `validateProject()` - Validate project data
- `validateMember()` - Validate member information
- `validateExportFile()` - Full export file validation
- `formatErrors()` - User-friendly error messages

**Features**:
- Type checking for all required fields
- Email format validation
- Status enum validation
- Detailed error reporting with field paths
- Nested validation for complex structures

### 2. Backup & Restore System
**File**: `src/utils/backupRestore.ts`

Complete backup lifecycle management:
- `createBackup()` - Create workspace backup from Neon
- `exportBackupAsJSON()` - Export in JSON format
- `exportBackupAsCSV()` - Export in CSV format
- `downloadBackup()` - Download file to user device
- `scheduleBackups()` - Automatic backup scheduling
- `getStoredBackups()` - Retrieve stored backups
- `validateRestore()` - Pre-restore validation

**Features**:
- Full workspace data export
- Multiple format support (JSON, CSV)
- LocalStorage-based backup storage
- Automatic rotation (keeps last 10)
- Scheduled backups with configurable intervals
- Dry-run validation before restore

### 3. Activity Logging System
**File**: `src/utils/activityLogging.ts`

Comprehensive audit trail for workspace collaboration:
- 10+ activity types (member, project, data operations)
- `logActivity()` - Log custom activities
- `getActivityLog()` - Retrieve activity history
- `getActivitySummary()` - Get activity statistics
- `getUserActivity()` - Track individual user actions
- Helper methods for common activities

**Activity Types**:
- member_added, member_removed, member_role_changed
- project_created, project_updated, project_deleted
- data_exported, data_imported
- backup_created
- workspace_updated

### 4. UI Components

#### DataManagement Component
**File**: `src/components/DataManagement.tsx`

Full-featured data management interface:
- Export workspace data (JSON/CSV)
- Import previously exported data
- Create manual backups
- Restore from backups
- View backup history
- Delete old backups

**Features**:
- Role-based UI (export/import/backup options)
- File upload handling
- Error and success notifications
- Backup metadata display
- Confirmation dialogs for destructive ops

#### ActivityLog Component
**File**: `src/components/ActivityLog.tsx`

Activity history display:
- Timeline view of all activities
- Activity type indicators with emojis
- Timestamp display
- Expandable details for each activity
- Load more pagination
- Empty state handling

**Features**:
- Responsive timeline layout
- Activity type formatting
- JSON details view for technical info
- Performance optimized for large logs

### 5. Database Schema
**File**: `db/migrations/001_workspace_members.sql` (updated)

New tables and views:
- `activity_logs` - Audit trail storage
  - workspace_id, user_id, activity_type
  - description, details (JSONB), created_at
  - Indexes for performance
- `v_activity_summary` - Activity statistics view

## Integration Steps

### Step 1: Apply Database Migration
```bash
# Add activity_logs table to your Neon database
psql -d your_database < db/migrations/001_workspace_members.sql
```

### Step 2: Import Utilities in App.tsx
```typescript
import { DataValidation } from './utils/dataValidation';
import { BackupRestore } from './utils/backupRestore';
import { ActivityLogging } from './utils/activityLogging';
import { DataManagement } from './components/DataManagement';
import { ActivityLog } from './components/ActivityLog';
```

### Step 3: Use in Components
```typescript
// Export data
async function handleExport(format: 'json' | 'csv') {
  const backup = await BackupRestore.createBackup(workspaceId, userId);
  BackupRestore.downloadBackup(backup, format);
  
  // Log activity
  await ActivityLogging.logDataExported(workspaceId, userId, format);
}

// Import data
async function handleImport(file: File) {
  const text = await file.text();
  const data = JSON.parse(text);
  
  // Validate before importing
  const validation = DataValidation.validateExportFile(data);
  if (!validation.valid) {
    console.error('Invalid file:', validation.errors);
    return;
  }
  
  // Log activity
  await ActivityLogging.logDataImported(workspaceId, userId, 100); // record count
}

// Create backup
async function handleBackup() {
  const backup = await BackupRestore.createBackup(workspaceId, userId);
  BackupRestore.downloadBackup(backup, 'json');
  
  // Log activity
  await ActivityLogging.logBackupCreated(workspaceId, userId);
  
  // Schedule future backups
  BackupRestore.scheduleBackups(workspaceId, 60); // every hour
}

// Get activity log
const activities = await ActivityLogging.getActivityLog(workspaceId, 50);
```

### Step 4: Add UI Components
```typescript
<DataManagement
  workspaceId={workspaceId}
  workspaceName={workspaceName}
  userRole={userRole}
  onExport={handleExport}
  onImport={handleImport}
  onBackup={handleBackup}
  storedBackups={storedBackups}
/>

<ActivityLog
  workspaceId={workspaceId}
  activities={activities}
  isLoading={loading}
/>
```

## API Reference

### DataValidation

**Methods**:
```typescript
validateWorkspace(data: unknown): ValidationResult
validateProject(data: unknown): ValidationResult
validateMember(data: unknown): ValidationResult
validateExportFile(data: unknown): ValidationResult
formatErrors(errors: ValidationError[]): string
```

**ValidationResult**:
```typescript
{
  valid: boolean;
  errors: ValidationError[];
}

// ValidationError
{
  field: string;
  message: string;
  value?: unknown;
}
```

### BackupRestore

**Methods**:
```typescript
createBackup(workspaceId: string, userId?: string): Promise<WorkspaceBackup>
exportBackupAsJSON(backup: WorkspaceBackup): string
exportBackupAsCSV(backup: WorkspaceBackup): string
downloadBackup(backup: WorkspaceBackup, format?: 'json' | 'csv'): void
scheduleBackups(workspaceId: string, intervalMinutes?: number): () => void
getStoredBackups(workspaceId: string): Array<{timestamp, backup}>
validateRestore(backup: WorkspaceBackup): Promise<{valid, warnings}>
```

**WorkspaceBackup**:
```typescript
{
  exportDate: string;         // ISO timestamp
  version: string;            // "1.0"
  exportedBy?: string;        // User ID
  workspace: {
    id: string;
    name: string;
    description?: string;
  };
  metadata: {
    projectCount: number;
    memberCount: number;
    totalRecords: number;
  };
  projects?: Array<{id, name, status}>;
  members?: Array<{email, role}>;
}
```

### ActivityLogging

**Main Methods**:
```typescript
logActivity(
  workspaceId: string,
  userId: string,
  activityType: ActivityType,
  description: string,
  details?: Record<string, unknown>
): Promise<void>

getActivityLog(
  workspaceId: string,
  limit?: number,
  offset?: number
): Promise<ActivityLog[]>

getActivitySummary(
  workspaceId: string,
  days?: number
): Promise<Record<ActivityType, number>>

getUserActivity(
  workspaceId: string,
  userId: string,
  limit?: number
): Promise<ActivityLog[]>
```

**Helper Methods**:
```typescript
logMemberAdded(workspaceId, userId, memberEmail)
logMemberRemoved(workspaceId, userId, memberEmail)
logMemberRoleChanged(workspaceId, userId, memberEmail, role)
logProjectCreated(workspaceId, userId, projectName)
logDataExported(workspaceId, userId, format)
logDataImported(workspaceId, userId, recordCount)
logBackupCreated(workspaceId, userId)
```

## Usage Examples

### Export and Download
```typescript
const backup = await BackupRestore.createBackup(workspaceId, userId);
BackupRestore.downloadBackup(backup, 'json');
await ActivityLogging.logDataExported(workspaceId, userId, 'json');
```

### Import with Validation
```typescript
const file = fileInput.files[0];
const text = await file.text();
const data = JSON.parse(text);

const validation = DataValidation.validateExportFile(data);
if (!validation.valid) {
  const errorMsg = DataValidation.formatErrors(validation.errors);
  console.error('Import failed:', errorMsg);
  return;
}

// Proceed with import...
await ActivityLogging.logDataImported(workspaceId, userId, data.projects.length);
```

### Automatic Backups
```typescript
// Start automatic backups every 60 minutes
const unsubscribe = BackupRestore.scheduleBackups(workspaceId, 60);

// Later, stop backups:
unsubscribe();
```

### Activity Analytics
```typescript
// Get summary of activities from last 7 days
const summary = await ActivityLogging.getActivitySummary(workspaceId, 7);
console.log(`Exported ${summary.data_exported} times this week`);

// Get one user's activities
const userActivities = await ActivityLogging.getUserActivity(
  workspaceId,
  userId,
  20
);
```

## Security Considerations

✓ SQL queries use parameterized statements (Neon protection)  
✓ Validation checks all data before processing  
✓ Activity logs are immutable (append-only)  
✓ Backups stored in browser localStorage (not synced to server)  
✓ Import requires explicit user action  
✓ Restore requires confirmation dialog  
✓ Role-based access to export/import/backup  

## Performance Notes

- Activity logs indexed by workspace_id and created_at
- Pagination support for large activity logs
- Backups stored locally (no server requests for retrieval)
- Automatic backup rotation keeps last 10 only
- JSON export format is human-readable and portable

## Migration Path from Phase B

Phase C builds directly on Phase B:
- Uses workspace_members table for backup consistency
- Extends access control model for new operations
- Integrates with collaboration status indicator
- Logs all member management activities

## Testing Checklist

- [ ] Data validation catches malformed data
- [ ] Export creates valid JSON/CSV files
- [ ] Import with validation accepts good files
- [ ] Import with validation rejects bad files
- [ ] Backups include projects and members
- [ ] Scheduled backups run on time
- [ ] Activity logs record all operations
- [ ] Activity summary aggregates correctly
- [ ] UI components display data properly
- [ ] Error messages are clear and helpful

## Files Created

- ✓ src/utils/dataValidation.ts (data validation)
- ✓ src/utils/backupRestore.ts (backup/restore system)
- ✓ src/utils/activityLogging.ts (activity audit trail)
- ✓ src/components/DataManagement.tsx (UI for data ops)
- ✓ src/components/ActivityLog.tsx (activity display)
- ✓ db/migrations/001_workspace_members.sql (updated with activity_logs table)

## Next Steps (Phase D)

Phase D will add:
- [ ] Real-time member presence
- [ ] Advanced filtering for activity logs
- [ ] Activity export and reporting
- [ ] Workspace data analytics
- [ ] Automated compliance reports

