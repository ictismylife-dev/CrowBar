import React from 'react';
import type { WorkspaceRole } from '../types';

/**
 * Access control utilities for workspace permissions
 */

export const AccessControl = {
  /**
   * Check if user can view workspace
   */
  canView(role: WorkspaceRole | null): boolean {
    return role !== null && ['viewer', 'editor', 'owner', 'admin'].includes(role);
  },

  /**
   * Check if user can edit workspace data
   */
  canEdit(role: WorkspaceRole | null): boolean {
    return role !== null && ['editor', 'owner', 'admin'].includes(role);
  },

  /**
   * Check if user can manage workspace members
   */
  canManageMembers(role: WorkspaceRole | null): boolean {
    return role !== null && ['owner', 'admin'].includes(role);
  },

  /**
   * Check if user can delete workspace data
   */
  canDelete(role: WorkspaceRole | null): boolean {
    return role !== null && ['owner', 'admin'].includes(role);
  },

  /**
   * Check if user can export workspace data
   */
  canExport(role: WorkspaceRole | null): boolean {
    return role !== null && ['viewer', 'editor', 'owner', 'admin'].includes(role);
  },

  /**
   * Check if user can import data
   */
  canImport(role: WorkspaceRole | null): boolean {
    return role !== null && ['editor', 'owner', 'admin'].includes(role);
  },

  /**
   * Check if user can access admin panel
   */
  canAccessAdmin(role: WorkspaceRole | null): boolean {
    return role !== null && ['owner', 'admin'].includes(role);
  },

  /**
   * Check if user can modify settings
   */
  canModifySettings(role: WorkspaceRole | null): boolean {
    return role !== null && ['owner', 'admin'].includes(role);
  },

  /**
   * Get role display name
   */
  getRoleLabel(role: WorkspaceRole | null): string {
    const labels: Record<string, string> = {
      'viewer': 'Viewer (Read-only)',
      'editor': 'Editor',
      'owner': 'Owner',
      'admin': 'Administrator'
    };
    return labels[role ?? ''] || 'Unknown';
  },

  /**
   * Get role description
   */
  getRoleDescription(role: WorkspaceRole | null): string {
    const descriptions: Record<string, string> = {
      'viewer': 'Can view workspace data but cannot make changes',
      'editor': 'Can view and edit workspace data',
      'owner': 'Full control including member management',
      'admin': 'Full control over workspace and platform settings'
    };
    return descriptions[role ?? ''] || 'Unknown role';
  },

  /**
   * Check if one role outranks another
   */
  hasHigherRole(userRole: WorkspaceRole | null, comparisonRole: WorkspaceRole | null): boolean {
    const hierarchy: Record<string, number> = {
      'viewer': 1,
      'editor': 2,
      'owner': 3,
      'admin': 4
    };
    const userLevel = hierarchy[userRole ?? ''] ?? 0;
    const compLevel = hierarchy[comparisonRole ?? ''] ?? 0;
    return userLevel > compLevel;
  }
};

/**
 * HOC to protect components based on role
 */
export function withAccessControl<P extends object>(
  Component: React.ComponentType<P>,
  requiredRole: WorkspaceRole | WorkspaceRole[],
  fallback?: React.ReactNode
) {
  return function ProtectedComponent({
    userRole,
    ...props
  }: P & { userRole: WorkspaceRole | null }) {
    const required = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
    const hasAccess = required.some(role => AccessControl.canView(userRole) && 
      (userRole === role || AccessControl.hasHigherRole(userRole, role)));

    if (!hasAccess) {
      return fallback ?? React.createElement('p', { className: 'access-denied' }, "You don't have permission to view this content.");
    }

    return React.createElement(Component, props as P);
  };
}
