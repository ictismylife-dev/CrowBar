import { useEffect, useState } from 'react';
import { Button, Spinner } from '@fluentui/react-components';
import { ChevronDownRegular } from '@fluentui/react-icons';
import type { ActivityLog as ActivityLogType, ActivityType } from '../utils/activityLogging';

interface ActivityLogProps {
  workspaceId: string;
  limit?: number;
  onLoadMore?: () => Promise<void>;
  activities?: ActivityLogType[];
  isLoading?: boolean;
}

const ActivityTypeLabels: Record<ActivityType, string> = {
  'member_added': '👤 Member Added',
  'member_removed': '👤 Member Removed',
  'member_role_changed': '🔐 Role Changed',
  'project_created': '📋 Project Created',
  'project_updated': '📋 Project Updated',
  'project_deleted': '🗑️ Project Deleted',
  'data_exported': '💾 Data Exported',
  'data_imported': '💾 Data Imported',
  'backup_created': '🔄 Backup Created',
  'workspace_updated': '⚙️ Workspace Updated'
};

export function ActivityLog({
  workspaceId,
  limit = 20,
  onLoadMore,
  activities = [],
  isLoading = false
}: ActivityLogProps) {
  const [displayCount, setDisplayCount] = useState(limit);

  if (activities.length === 0) {
    return (
      <div className="activity-log-empty">
        <p className="muted">No activities yet</p>
      </div>
    );
  }

  const displayedActivities = activities.slice(0, displayCount);
  const hasMore = displayedActivities.length < activities.length;

  async function handleLoadMore() {
    if (onLoadMore) {
      await onLoadMore();
    }
    setDisplayCount(prev => prev + limit);
  }

  return (
    <div className="activity-log">
      <div className="activity-feed">
        {displayedActivities.map((activity, index) => (
          <div key={activity.id || index} className="activity-item">
            <div className="activity-timestamp">
              {activity.timestamp.toLocaleString()}
            </div>
            <div className="activity-content">
              <span className="activity-type">
                {ActivityTypeLabels[activity.activityType] || activity.activityType}
              </span>
              <span className="activity-description">{activity.description}</span>
              {activity.details && Object.keys(activity.details).length > 0 && (
                <details className="activity-details">
                  <summary>Details</summary>
                  <pre>{JSON.stringify(activity.details, null, 2)}</pre>
                </details>
              )}
            </div>
          </div>
        ))}
      </div>

      {hasMore && (
        <div className="activity-load-more">
          <Button
            appearance="secondary"
            disabled={isLoading}
            icon={<ChevronDownRegular />}
            onClick={handleLoadMore}
            type="button"
          >
            {isLoading ? 'Loading...' : 'Load More'}
          </Button>
        </div>
      )}
    </div>
  );
}
