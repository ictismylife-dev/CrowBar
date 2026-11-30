import { useEffect, useState } from 'react';
import { CheckmarkCircleRegular, ErrorCircleRegular, SyncRegular } from '@fluentui/react-icons';

interface CollaborationStatusProps {
  isOnline: boolean;
  syncStatus: 'idle' | 'syncing' | 'error';
  lastSyncTime: Date | null;
  memberCount?: number;
  className?: string;
}

export function CollaborationStatus({
  isOnline,
  syncStatus,
  lastSyncTime,
  memberCount = 0,
  className = ''
}: CollaborationStatusProps) {
  const [displayTime, setDisplayTime] = useState('');

  useEffect(() => {
    if (!lastSyncTime) return;

    function updateTime() {
      const now = new Date();
      const diff = now.getTime() - lastSyncTime.getTime();
      const minutes = Math.floor(diff / 60000);
      const hours = Math.floor(diff / 3600000);

      if (minutes === 0) {
        setDisplayTime('just now');
      } else if (minutes < 60) {
        setDisplayTime(`${minutes}m ago`);
      } else if (hours < 24) {
        setDisplayTime(`${hours}h ago`);
      } else {
        setDisplayTime('today');
      }
    }

    updateTime();
    const interval = setInterval(updateTime, 30000);
    return () => clearInterval(interval);
  }, [lastSyncTime]);

  const statusIcon = (() => {
    if (syncStatus === 'syncing') return <SyncRegular className="sync-spinner" />;
    if (syncStatus === 'error') return <ErrorCircleRegular />;
    return <CheckmarkCircleRegular />;
  })();

  const statusText = (() => {
    if (!isOnline) return 'Offline';
    if (syncStatus === 'syncing') return 'Syncing...';
    if (syncStatus === 'error') return 'Sync error';
    return 'Synced';
  })();

  const statusClass = (() => {
    if (!isOnline) return 'offline';
    if (syncStatus === 'syncing') return 'syncing';
    if (syncStatus === 'error') return 'error';
    return 'synced';
  })();

  return (
    <div className={`collaboration-status ${statusClass} ${className}`}>
      <span className="status-icon">{statusIcon}</span>
      <div className="status-info">
        <span className="status-text">{statusText}</span>
        {lastSyncTime && (
          <span className="sync-time">{displayTime}</span>
        )}
      </div>
      {memberCount > 0 && (
        <div className="member-count" title={`${memberCount} member${memberCount !== 1 ? 's' : ''} in workspace`}>
          👥 {memberCount}
        </div>
      )}
    </div>
  );
}
