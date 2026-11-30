import { useState, useEffect } from 'react';
import type { WorkspaceMetrics } from '../utils/analytics';

interface AnalyticsDashboardProps {
  workspaceId: string;
  metrics?: WorkspaceMetrics;
  engagementScore?: number;
  isLoading?: boolean;
}

export function AnalyticsDashboard({
  workspaceId,
  metrics,
  engagementScore = 0,
  isLoading = false
}: AnalyticsDashboardProps) {
  if (isLoading) {
    return <div className="analytics-loading">Loading metrics...</div>;
  }

  if (!metrics) {
    return <div className="analytics-empty">No metrics available</div>;
  }

  return (
    <div className="analytics-dashboard">
      <h3>Workspace Analytics</h3>

      <div className="metrics-grid">
        {/* Engagement Score */}
        <div className="metric-card engagement">
          <div className="metric-label">Engagement Score</div>
          <div className="metric-value">{engagementScore}%</div>
          <div className="metric-bar">
            <div className="metric-bar-fill" style={{ width: `${engagementScore}%` }} />
          </div>
        </div>

        {/* Members */}
        <div className="metric-card members">
          <div className="metric-label">Team Members</div>
          <div className="metric-value">{metrics.totalMembers}</div>
          <div className="metric-subtitle">
            {metrics.activeMembers} active
          </div>
        </div>

        {/* Projects */}
        <div className="metric-card projects">
          <div className="metric-label">Projects</div>
          <div className="metric-value">{metrics.totalProjects}</div>
          <div className="metric-subtitle">
            {metrics.activeProjects} active
          </div>
        </div>

        {/* Recent Activity */}
        <div className="metric-card activity">
          <div className="metric-label">Activities (30d)</div>
          <div className="metric-value">{metrics.recentActivities}</div>
          <div className="metric-subtitle">
            {metrics.lastActivityTime 
              ? `Last: ${metrics.lastActivityTime.toLocaleDateString()}`
              : 'No recent activity'}
          </div>
        </div>
      </div>
    </div>
  );
}
