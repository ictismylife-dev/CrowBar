/**
 * Workspace analytics and reporting utilities
 */

import { neon } from '../client';
import type { ActivityType } from './activityLogging';

export interface WorkspaceMetrics {
  totalMembers: number;
  activeMembers: number;
  totalProjects: number;
  activeProjects: number;
  recentActivities: number;
  lastActivityTime: Date | null;
  memberGrowth: Array<{ date: string; count: number }>;
  projectGrowth: Array<{ date: string; count: number }>;
}

export interface ActivityMetrics {
  date: string;
  activityType: ActivityType;
  count: number;
  users: number;
}

export interface MemberAnalytics {
  memberId: string;
  email: string;
  role: string;
  activityCount: number;
  lastActivity: Date | null;
  joinDate: Date;
}

export interface ProjectStats {
  projectId: string;
  projectName: string;
  status: string;
  memberCount: number;
  activityCount: number;
  createdAt: Date;
}

export const Analytics = {
  /**
   * Get workspace metrics
   */
  async getWorkspaceMetrics(workspaceId: string): Promise<WorkspaceMetrics> {
    if (!neon) {
      return {
        totalMembers: 0,
        activeMembers: 0,
        totalProjects: 0,
        activeProjects: 0,
        recentActivities: 0,
        lastActivityTime: null,
        memberGrowth: [],
        projectGrowth: []
      };
    }

    try {
      // Get member counts
      const membersResult = await neon.sql`
        SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN role != 'viewer' THEN 1 ELSE 0 END) as active
        FROM workspace_members
        WHERE workspace_id = ${workspaceId}
      `;

      const memberStats = membersResult.rows?.[0] || { total: 0, active: 0 };

      // Get project counts
      const projectsResult = await neon.sql`
        SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active
        FROM projects
        WHERE workspace_id = ${workspaceId}
      `;

      const projectStats = projectsResult.rows?.[0] || { total: 0, active: 0 };

      // Get recent activities
      const activitiesResult = await neon.sql`
        SELECT COUNT(*) as count, MAX(created_at) as last_activity
        FROM activity_logs
        WHERE workspace_id = ${workspaceId}
          AND created_at >= NOW() - INTERVAL '30 days'
      `;

      const activityStats = activitiesResult.rows?.[0] || { count: 0, last_activity: null };

      return {
        totalMembers: memberStats.total || 0,
        activeMembers: memberStats.active || 0,
        totalProjects: projectStats.total || 0,
        activeProjects: projectStats.active || 0,
        recentActivities: activityStats.count || 0,
        lastActivityTime: activityStats.last_activity ? new Date(activityStats.last_activity) : null,
        memberGrowth: [],
        projectGrowth: []
      };
    } catch (error) {
      console.error('Failed to fetch workspace metrics:', error);
      return {
        totalMembers: 0,
        activeMembers: 0,
        totalProjects: 0,
        activeProjects: 0,
        recentActivities: 0,
        lastActivityTime: null,
        memberGrowth: [],
        projectGrowth: []
      };
    }
  },

  /**
   * Get activity metrics for a date range
   */
  async getActivityMetrics(
    workspaceId: string,
    days: number = 7
  ): Promise<ActivityMetrics[]> {
    if (!neon) return [];

    try {
      const result = await neon.sql`
        SELECT 
          DATE(created_at) as date,
          activity_type,
          COUNT(*) as count,
          COUNT(DISTINCT user_id) as users
        FROM activity_logs
        WHERE workspace_id = ${workspaceId}
          AND created_at >= NOW() - INTERVAL '${days} days'
        GROUP BY DATE(created_at), activity_type
        ORDER BY date DESC, activity_type
      `;

      return (result.rows || []).map((row: any) => ({
        date: row.date,
        activityType: row.activity_type as ActivityType,
        count: row.count,
        users: row.users
      }));
    } catch (error) {
      console.error('Failed to fetch activity metrics:', error);
      return [];
    }
  },

  /**
   * Get member analytics
   */
  async getMemberAnalytics(workspaceId: string): Promise<MemberAnalytics[]> {
    if (!neon) return [];

    try {
      const result = await neon.sql`
        SELECT 
          wm.id as member_id,
          wm.email,
          wm.role,
          COUNT(al.id) as activity_count,
          MAX(al.created_at) as last_activity,
          wm.created_at as join_date
        FROM workspace_members wm
        LEFT JOIN activity_logs al ON al.user_id = wm.id AND al.workspace_id = wm.workspace_id
        WHERE wm.workspace_id = ${workspaceId}
        GROUP BY wm.id, wm.email, wm.role, wm.created_at
        ORDER BY activity_count DESC
      `;

      return (result.rows || []).map((row: any) => ({
        memberId: row.member_id,
        email: row.email,
        role: row.role,
        activityCount: row.activity_count || 0,
        lastActivity: row.last_activity ? new Date(row.last_activity) : null,
        joinDate: new Date(row.join_date)
      }));
    } catch (error) {
      console.error('Failed to fetch member analytics:', error);
      return [];
    }
  },

  /**
   * Get project statistics
   */
  async getProjectStats(workspaceId: string): Promise<ProjectStats[]> {
    if (!neon) return [];

    try {
      const result = await neon.sql`
        SELECT 
          p.id as project_id,
          p.name as project_name,
          p.status,
          COUNT(DISTINCT wm.id) as member_count,
          COUNT(DISTINCT al.id) as activity_count,
          p.created_at
        FROM projects p
        LEFT JOIN workspace_members wm ON wm.workspace_id = p.workspace_id
        LEFT JOIN activity_logs al ON al.workspace_id = p.workspace_id 
          AND al.description LIKE CONCAT('%', p.name, '%')
        WHERE p.workspace_id = ${workspaceId}
        GROUP BY p.id, p.name, p.status, p.created_at
        ORDER BY activity_count DESC
      `;

      return (result.rows || []).map((row: any) => ({
        projectId: row.project_id,
        projectName: row.project_name,
        status: row.status,
        memberCount: row.member_count || 0,
        activityCount: row.activity_count || 0,
        createdAt: new Date(row.created_at)
      }));
    } catch (error) {
      console.error('Failed to fetch project stats:', error);
      return [];
    }
  },

  /**
   * Calculate member presence score (0-100)
   */
  calculatePresenceScore(lastActivity: Date | null, joinDate: Date): number {
    if (!lastActivity) return 0;

    const now = new Date();
    const daysSinceActivity = (now.getTime() - lastActivity.getTime()) / (1000 * 60 * 60 * 24);
    const daysActive = (now.getTime() - joinDate.getTime()) / (1000 * 60 * 60 * 24);

    // Recently active (within 7 days): 100
    if (daysSinceActivity <= 7) return 100;
    // Active within 30 days: 75
    if (daysSinceActivity <= 30) return 75;
    // Active within 90 days: 50
    if (daysSinceActivity <= 90) return 50;
    // Older than 90 days: 25
    return 25;
  },

  /**
   * Get top contributors
   */
  async getTopContributors(
    workspaceId: string,
    limit: number = 10
  ): Promise<Array<{ email: string; activityCount: number; role: string }>> {
    if (!neon) return [];

    try {
      const result = await neon.sql`
        SELECT 
          wm.email,
          wm.role,
          COUNT(al.id) as activity_count
        FROM workspace_members wm
        LEFT JOIN activity_logs al ON al.user_id = wm.id
        WHERE wm.workspace_id = ${workspaceId}
        GROUP BY wm.id, wm.email, wm.role
        ORDER BY activity_count DESC
        LIMIT ${limit}
      `;

      return (result.rows || []).map((row: any) => ({
        email: row.email,
        activityCount: row.activity_count || 0,
        role: row.role
      }));
    } catch (error) {
      console.error('Failed to fetch top contributors:', error);
      return [];
    }
  },

  /**
   * Get engagement score for workspace
   */
  async getEngagementScore(workspaceId: string): Promise<number> {
    if (!neon) return 0;

    try {
      const metrics = await this.getWorkspaceMetrics(workspaceId);
      const contributors = await this.getTopContributors(workspaceId, 100);

      if (metrics.totalMembers === 0) return 0;

      // Calculate engagement
      const memberEngagement = (metrics.activeMembers / metrics.totalMembers) * 50;
      const activityEngagement = Math.min(
        (metrics.recentActivities / 30) * 50,
        50
      );

      return Math.round(memberEngagement + activityEngagement);
    } catch (error) {
      console.error('Failed to calculate engagement score:', error);
      return 0;
    }
  }
};
