/**
 * Member presence tracking for real-time collaboration
 */

import { neon } from '../client';

export interface MemberPresence {
  memberId: string;
  email: string;
  status: 'online' | 'idle' | 'offline';
  lastSeen: Date;
  currentActivity?: string;
}

const PRESENCE_TIMEOUT = 5 * 60 * 1000; // 5 minutes
const IDLE_TIMEOUT = 15 * 60 * 1000; // 15 minutes

export const MemberPresence = {
  /**
   * Update member presence status
   */
  async updatePresence(
    workspaceId: string,
    memberId: string,
    activity?: string
  ): Promise<void> {
    if (!neon) return;

    try {
      const now = new Date().toISOString();
      await neon.sql`
        INSERT INTO member_presence (workspace_id, member_id, last_seen, current_activity)
        VALUES (${workspaceId}, ${memberId}, ${now}, ${activity || null})
        ON CONFLICT (workspace_id, member_id) 
        DO UPDATE SET 
          last_seen = ${now},
          current_activity = ${activity || null}
      `;
    } catch (error) {
      console.error('Failed to update presence:', error);
    }
  },

  /**
   * Get member presence for workspace
   */
  async getWorkspacePresence(workspaceId: string): Promise<MemberPresence[]> {
    if (!neon) return [];

    try {
      const result = await neon.sql`
        SELECT 
          mp.member_id,
          wm.email,
          mp.last_seen,
          mp.current_activity
        FROM member_presence mp
        JOIN workspace_members wm ON wm.id = mp.member_id
        WHERE mp.workspace_id = ${workspaceId}
        ORDER BY mp.last_seen DESC
      `;

      const now = Date.now();
      return (result.rows || []).map((row: any) => {
        const lastSeen = new Date(row.last_seen);
        const timeSince = now - lastSeen.getTime();

        let status: 'online' | 'idle' | 'offline';
        if (timeSince < PRESENCE_TIMEOUT) {
          status = 'online';
        } else if (timeSince < IDLE_TIMEOUT) {
          status = 'idle';
        } else {
          status = 'offline';
        }

        return {
          memberId: row.member_id,
          email: row.email,
          status,
          lastSeen,
          currentActivity: row.current_activity || undefined
        };
      });
    } catch (error) {
      console.error('Failed to fetch workspace presence:', error);
      return [];
    }
  },

  /**
   * Get online members count
   */
  async getOnlineCount(workspaceId: string): Promise<number> {
    const presence = await this.getWorkspacePresence(workspaceId);
    return presence.filter(p => p.status === 'online').length;
  },

  /**
   * Clean up old presence data
   */
  async cleanupOldPresence(workspaceId: string): Promise<void> {
    if (!neon) return;

    try {
      await neon.sql`
        DELETE FROM member_presence
        WHERE workspace_id = ${workspaceId}
          AND last_seen < NOW() - INTERVAL '7 days'
      `;
    } catch (error) {
      console.error('Failed to cleanup presence:', error);
    }
  }
};
