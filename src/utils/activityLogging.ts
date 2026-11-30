/**
 * Activity logging for workspace collaboration tracking
 */

import { neon } from '../client';

export type ActivityType = 
  | 'member_added'
  | 'member_removed'
  | 'member_role_changed'
  | 'project_created'
  | 'project_updated'
  | 'project_deleted'
  | 'data_exported'
  | 'data_imported'
  | 'backup_created'
  | 'workspace_updated';

export interface ActivityLog {
  id?: string;
  workspaceId: string;
  userId: string;
  activityType: ActivityType;
  description: string;
  details?: Record<string, unknown>;
  timestamp: Date;
}

export const ActivityLogging = {
  /**
   * Log an activity to the database
   */
  async logActivity(
    workspaceId: string,
    userId: string,
    activityType: ActivityType,
    description: string,
    details?: Record<string, unknown>
  ): Promise<void> {
    if (!neon) {
      console.warn('Database unavailable, logging to console instead');
      console.log('[Activity]', { workspaceId, userId, activityType, description });
      return;
    }

    try {
      await neon.sql`
        INSERT INTO activity_logs (workspace_id, user_id, activity_type, description, details, created_at)
        VALUES (
          ${workspaceId},
          ${userId},
          ${activityType},
          ${description},
          ${JSON.stringify(details || {})},
          CURRENT_TIMESTAMP
        )
      `;
    } catch (error) {
      console.error('Failed to log activity:', error);
      // Don't throw - logging failures shouldn't break the app
    }
  },

  /**
   * Get activity log for a workspace
   */
  async getActivityLog(
    workspaceId: string,
    limit: number = 50,
    offset: number = 0
  ): Promise<ActivityLog[]> {
    if (!neon) return [];

    try {
      const result = await neon.sql`
        SELECT 
          id, workspace_id as "workspaceId", user_id as "userId", 
          activity_type as "activityType", description, details,
          created_at as "timestamp"
        FROM activity_logs
        WHERE workspace_id = ${workspaceId}
        ORDER BY created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `;

      return (result.rows || []).map((row: any) => ({
        id: row.id,
        workspaceId: row.workspaceId,
        userId: row.userId,
        activityType: row.activityType as ActivityType,
        description: row.description,
        details: row.details ? JSON.parse(row.details) : undefined,
        timestamp: new Date(row.timestamp)
      }));
    } catch (error) {
      console.error('Failed to fetch activity log:', error);
      return [];
    }
  },

  /**
   * Get activity summary for a workspace
   */
  async getActivitySummary(workspaceId: string, days: number = 7): Promise<Record<ActivityType, number>> {
    if (!neon) return {} as Record<ActivityType, number>;

    try {
      const result = await neon.sql`
        SELECT activity_type, COUNT(*) as count
        FROM activity_logs
        WHERE workspace_id = ${workspaceId}
          AND created_at >= NOW() - INTERVAL '${days} days'
        GROUP BY activity_type
      `;

      const summary = {} as Record<ActivityType, number>;
      (result.rows || []).forEach((row: any) => {
        summary[row.activity_type as ActivityType] = row.count;
      });

      return summary;
    } catch (error) {
      console.error('Failed to fetch activity summary:', error);
      return {};
    }
  },

  /**
   * Get user activity
   */
  async getUserActivity(
    workspaceId: string,
    userId: string,
    limit: number = 20
  ): Promise<ActivityLog[]> {
    if (!neon) return [];

    try {
      const result = await neon.sql`
        SELECT 
          id, workspace_id as "workspaceId", user_id as "userId",
          activity_type as "activityType", description, details,
          created_at as "timestamp"
        FROM activity_logs
        WHERE workspace_id = ${workspaceId} AND user_id = ${userId}
        ORDER BY created_at DESC
        LIMIT ${limit}
      `;

      return (result.rows || []).map((row: any) => ({
        id: row.id,
        workspaceId: row.workspaceId,
        userId: row.userId,
        activityType: row.activityType as ActivityType,
        description: row.description,
        details: row.details ? JSON.parse(row.details) : undefined,
        timestamp: new Date(row.timestamp)
      }));
    } catch (error) {
      console.error('Failed to fetch user activity:', error);
      return [];
    }
  },

  /**
   * Log common activities with pre-formatted messages
   */
  logMemberAdded: (workspaceId: string, userId: string, memberEmail: string) =>
    ActivityLogging.logActivity(workspaceId, userId, 'member_added', `Added member ${memberEmail}`, { memberEmail }),

  logMemberRemoved: (workspaceId: string, userId: string, memberEmail: string) =>
    ActivityLogging.logActivity(workspaceId, userId, 'member_removed', `Removed member ${memberEmail}`, { memberEmail }),

  logMemberRoleChanged: (workspaceId: string, userId: string, memberEmail: string, role: string) =>
    ActivityLogging.logActivity(
      workspaceId, userId, 'member_role_changed',
      `Changed ${memberEmail} role to ${role}`,
      { memberEmail, role }
    ),

  logProjectCreated: (workspaceId: string, userId: string, projectName: string) =>
    ActivityLogging.logActivity(workspaceId, userId, 'project_created', `Created project "${projectName}"`, { projectName }),

  logDataExported: (workspaceId: string, userId: string, format: string) =>
    ActivityLogging.logActivity(workspaceId, userId, 'data_exported', `Exported workspace data as ${format}`, { format }),

  logDataImported: (workspaceId: string, userId: string, recordCount: number) =>
    ActivityLogging.logActivity(workspaceId, userId, 'data_imported', `Imported ${recordCount} record(s)`, { recordCount }),

  logBackupCreated: (workspaceId: string, userId: string) =>
    ActivityLogging.logActivity(workspaceId, userId, 'backup_created', 'Created workspace backup')
};
