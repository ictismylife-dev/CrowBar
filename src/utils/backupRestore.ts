/**
 * Backup and restore utilities for CrowBar workspaces
 */

import { neon } from '../client';
import type { Workspace } from '../types';

export interface WorkspaceBackup {
  exportDate: string;
  version: string;
  exportedBy?: string;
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
  projects?: Array<{
    id: string;
    name: string;
    status: string;
  }>;
  members?: Array<{
    email: string;
    role: string;
  }>;
}

export const BackupRestore = {
  /**
   * Create a workspace backup
   */
  async createBackup(workspaceId: string, userId?: string): Promise<WorkspaceBackup> {
    if (!neon) throw new Error('Database connection unavailable');

    try {
      // Fetch workspace
      const wsResult = await neon.sql`
        SELECT id, name, description FROM workspaces WHERE id = ${workspaceId}
      `;

      if (wsResult.error || !wsResult.rows?.[0]) {
        throw new Error('Workspace not found');
      }

      const workspace = wsResult.rows[0];

      // Fetch projects
      const projResult = await neon.sql`
        SELECT id, name, status FROM projects WHERE workspace_id = ${workspaceId}
      `;

      const projects = projResult.rows || [];

      // Fetch members
      const membersResult = await neon.sql`
        SELECT email, role FROM workspace_members WHERE workspace_id = ${workspaceId}
      `;

      const members = membersResult.rows || [];

      const backup: WorkspaceBackup = {
        exportDate: new Date().toISOString(),
        version: '1.0',
        exportedBy: userId,
        workspace: {
          id: workspace.id as string,
          name: workspace.name as string,
          description: workspace.description as string | undefined
        },
        metadata: {
          projectCount: projects.length,
          memberCount: members.length,
          totalRecords: projects.length + members.length + 1
        },
        projects: projects.map((p: any) => ({
          id: p.id,
          name: p.name,
          status: p.status
        })),
        members: members.map((m: any) => ({
          email: m.email,
          role: m.role
        }))
      };

      return backup;
    } catch (error) {
      throw error instanceof Error ? error : new Error(String(error));
    }
  },

  /**
   * Export backup as JSON file
   */
  exportBackupAsJSON(backup: WorkspaceBackup): string {
    return JSON.stringify(backup, null, 2);
  },

  /**
   * Export backup as CSV
   */
  exportBackupAsCSV(backup: WorkspaceBackup): string {
    const lines: string[] = [];

    // Header
    lines.push('CrowBar Workspace Backup Export');
    lines.push(`Workspace,${backup.workspace.name}`);
    lines.push(`Export Date,${backup.exportDate}`);
    lines.push(`Version,${backup.version}`);
    lines.push('');

    // Projects
    if (backup.projects && backup.projects.length > 0) {
      lines.push('PROJECTS');
      lines.push('ID,Name,Status');
      backup.projects.forEach(p => {
        lines.push(`"${p.id}","${p.name}","${p.status}"`);
      });
      lines.push('');
    }

    // Members
    if (backup.members && backup.members.length > 0) {
      lines.push('MEMBERS');
      lines.push('Email,Role');
      backup.members.forEach(m => {
        lines.push(`"${m.email}","${m.role}"`);
      });
    }

    return lines.join('\n');
  },

  /**
   * Download backup file
   */
  downloadBackup(backup: WorkspaceBackup, format: 'json' | 'csv' = 'json'): void {
    const content = format === 'json'
      ? this.exportBackupAsJSON(backup)
      : this.exportBackupAsCSV(backup);

    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json' : 'text/csv'
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `crowbar-backup-${backup.workspace.name}-${Date.now()}.${format}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  /**
   * Schedule automatic backups
   */
  scheduleBackups(workspaceId: string, intervalMinutes: number = 60): () => void {
    const backupFn = async () => {
      try {
        const backup = await this.createBackup(workspaceId);
        // Store in localStorage with timestamp
        const key = `crowbar:backup:${workspaceId}:${Date.now()}`;
        localStorage.setItem(key, JSON.stringify(backup));

        // Keep only last 10 backups
        const allBackups = Object.keys(localStorage)
          .filter(k => k.startsWith(`crowbar:backup:${workspaceId}:`))
          .sort()
          .reverse();

        for (let i = 10; i < allBackups.length; i++) {
          localStorage.removeItem(allBackups[i]);
        }
      } catch (error) {
        console.error('Auto-backup failed:', error);
      }
    };

    // Run immediately
    backupFn();

    // Then run on interval
    const interval = setInterval(backupFn, intervalMinutes * 60 * 1000);

    // Return cleanup function
    return () => clearInterval(interval);
  },

  /**
   * Get stored backups for a workspace
   */
  getStoredBackups(workspaceId: string): Array<{ timestamp: number; backup: WorkspaceBackup }> {
    const backups: Array<{ timestamp: number; backup: WorkspaceBackup }> = [];

    Object.keys(localStorage)
      .filter(k => k.startsWith(`crowbar:backup:${workspaceId}:`))
      .forEach(key => {
        try {
          const timestamp = parseInt(key.split(':').pop() || '0');
          const backup = JSON.parse(localStorage.getItem(key) || '{}') as WorkspaceBackup;
          backups.push({ timestamp, backup });
        } catch (e) {
          console.warn('Failed to parse backup:', key);
        }
      });

    return backups.sort((a, b) => b.timestamp - a.timestamp);
  },

  /**
   * Restore from backup (dry-run only - manual verification needed)
   */
  async validateRestore(backup: WorkspaceBackup): Promise<{ valid: boolean; warnings: string[] }> {
    const warnings: string[] = [];

    if (!backup.workspace?.id) {
      return { valid: false, warnings: ['Invalid workspace data in backup'] };
    }

    if (backup.projects && backup.projects.length > 0) {
      warnings.push(`Will restore ${backup.projects.length} project(s)`);
    }

    if (backup.members && backup.members.length > 0) {
      warnings.push(`Will restore ${backup.members.length} member(s)`);
    }

    return { valid: true, warnings };
  }
};
