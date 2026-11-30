/**
 * Advanced activity filtering and search utilities
 */

import { neon } from '../client';
import type { ActivityType, ActivityLog } from './activityLogging';

export interface ActivityFilter {
  workspaceId: string;
  startDate?: Date;
  endDate?: Date;
  activityTypes?: ActivityType[];
  userId?: string;
  keywords?: string;
  limit?: number;
  offset?: number;
}

export interface FilteredResults {
  activities: ActivityLog[];
  total: number;
  hasMore: boolean;
}

export const ActivityFiltering = {
  /**
   * Search activities with advanced filtering
   */
  async searchActivities(filter: ActivityFilter): Promise<FilteredResults> {
    if (!neon) return { activities: [], total: 0, hasMore: false };

    try {
      let query = `
        SELECT 
          id, workspace_id, user_id, activity_type, description, details, created_at
        FROM activity_logs
        WHERE workspace_id = $1
      `;
      const params: (string | Date | number | null)[] = [filter.workspaceId];
      let paramCount = 2;

      // Add date range filter
      if (filter.startDate) {
        query += ` AND created_at >= $${paramCount}`;
        params.push(filter.startDate);
        paramCount++;
      }

      if (filter.endDate) {
        query += ` AND created_at <= $${paramCount}`;
        params.push(filter.endDate);
        paramCount++;
      }

      // Add activity type filter
      if (filter.activityTypes && filter.activityTypes.length > 0) {
        const types = filter.activityTypes.map((_, i) => `$${paramCount + i}`).join(',');
        query += ` AND activity_type IN (${types})`;
        params.push(...filter.activityTypes);
        paramCount += filter.activityTypes.length;
      }

      // Add user filter
      if (filter.userId) {
        query += ` AND user_id = $${paramCount}`;
        params.push(filter.userId);
        paramCount++;
      }

      // Add keyword search
      if (filter.keywords) {
        query += ` AND (description ILIKE $${paramCount} OR CAST(details AS TEXT) ILIKE $${paramCount})`;
        params.push(`%${filter.keywords}%`);
        paramCount++;
      }

      query += ` ORDER BY created_at DESC`;

      // Get total count first
      const countQuery = query.replace(
        'SELECT id, workspace_id, user_id, activity_type, description, details, created_at',
        'SELECT COUNT(*) as count'
      );

      // Add pagination
      const limit = filter.limit || 20;
      const offset = filter.offset || 0;
      query += ` LIMIT $${paramCount} OFFSET $${paramCount + 1}`;
      params.push(limit + 1, offset);

      // Execute queries
      const countResult = await neon.sql(countQuery, params.slice(0, -2) as any);
      const total = (countResult.rows?.[0]?.count as number) || 0;

      const result = await neon.sql(query, params as any);
      const activities = (result.rows || []).slice(0, limit).map((row: any) => ({
        id: row.id,
        workspaceId: row.workspace_id,
        userId: row.user_id,
        activityType: row.activity_type,
        description: row.description,
        details: row.details ? JSON.parse(row.details) : undefined,
        timestamp: new Date(row.created_at)
      }));

      return {
        activities,
        total,
        hasMore: (result.rows || []).length > limit
      };
    } catch (error) {
      console.error('Failed to search activities:', error);
      return { activities: [], total: 0, hasMore: false };
    }
  },

  /**
   * Get activities by user
   */
  async getActivitiesByUser(
    workspaceId: string,
    userId: string,
    limit: number = 20
  ): Promise<ActivityLog[]> {
    return this.searchActivities({
      workspaceId,
      userId,
      limit
    }).then(r => r.activities);
  },

  /**
   * Get activities by type
   */
  async getActivitiesByType(
    workspaceId: string,
    activityTypes: ActivityType[],
    limit: number = 20
  ): Promise<ActivityLog[]> {
    return this.searchActivities({
      workspaceId,
      activityTypes,
      limit
    }).then(r => r.activities);
  },

  /**
   * Get activities in date range
   */
  async getActivitiesInRange(
    workspaceId: string,
    startDate: Date,
    endDate: Date
  ): Promise<ActivityLog[]> {
    return this.searchActivities({
      workspaceId,
      startDate,
      endDate
    }).then(r => r.activities);
  },

  /**
   * Search activities by keyword
   */
  async searchByKeyword(
    workspaceId: string,
    keyword: string,
    limit: number = 20
  ): Promise<ActivityLog[]> {
    return this.searchActivities({
      workspaceId,
      keywords: keyword,
      limit
    }).then(r => r.activities);
  },

  /**
   * Get activity trends for period
   */
  async getActivityTrends(
    workspaceId: string,
    days: number = 30
  ): Promise<Array<{ date: string; count: number }>> {
    if (!neon) return [];

    try {
      const result = await neon.sql`
        SELECT 
          DATE(created_at) as date,
          COUNT(*) as count
        FROM activity_logs
        WHERE workspace_id = ${workspaceId}
          AND created_at >= NOW() - INTERVAL '${days} days'
        GROUP BY DATE(created_at)
        ORDER BY date DESC
      `;

      return (result.rows || []).map((row: any) => ({
        date: row.date,
        count: row.count
      }));
    } catch (error) {
      console.error('Failed to fetch activity trends:', error);
      return [];
    }
  },

  /**
   * Export activities to CSV
   */
  async exportActivitiesToCSV(filter: ActivityFilter): Promise<string> {
    const result = await this.searchActivities({ ...filter, limit: 10000 });
    const activities = result.activities;

    const headers = ['Date', 'Time', 'User ID', 'Activity Type', 'Description', 'Details'];
    const rows = activities.map(a => [
      a.timestamp.toLocaleDateString(),
      a.timestamp.toLocaleTimeString(),
      a.userId,
      a.activityType,
      a.description,
      a.details ? JSON.stringify(a.details) : ''
    ]);

    const csv = [
      headers.map(h => `"${h}"`).join(','),
      ...rows.map(r => r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    return csv;
  }
};
