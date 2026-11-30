import type { MemberPresence } from '../utils/memberPresence';

interface MemberPresenceIndicatorProps {
  members: MemberPresence[];
  isLoading?: boolean;
}

const StatusColors: Record<string, string> = {
  'online': '#10b981',    // green
  'idle': '#f59e0b',      // amber
  'offline': '#6b7280'    // gray
};

const StatusLabels: Record<string, string> = {
  'online': 'Online Now',
  'idle': 'Idle',
  'offline': 'Offline'
};

export function MemberPresenceIndicator({
  members,
  isLoading = false
}: MemberPresenceIndicatorProps) {
  if (isLoading) {
    return <div className="presence-loading">Loading...</div>;
  }

  const onlineMembers = members.filter(m => m.status === 'online');
  const idleMembers = members.filter(m => m.status === 'idle');
  const offlineMembers = members.filter(m => m.status === 'offline');

  return (
    <div className="member-presence">
      <h4>Team Status</h4>

      <div className="presence-summary">
        <div className="presence-stat online">
          <span className="status-dot" style={{ background: StatusColors.online }} />
          <span className="stat-label">Online: {onlineMembers.length}</span>
        </div>
        <div className="presence-stat idle">
          <span className="status-dot" style={{ background: StatusColors.idle }} />
          <span className="stat-label">Idle: {idleMembers.length}</span>
        </div>
        <div className="presence-stat offline">
          <span className="status-dot" style={{ background: StatusColors.offline }} />
          <span className="stat-label">Offline: {offlineMembers.length}</span>
        </div>
      </div>

      <div className="presence-list">
        {onlineMembers.length > 0 && (
          <div className="presence-group">
            <h5>Online Now</h5>
            {onlineMembers.map(member => (
              <div key={member.memberId} className="presence-item">
                <span className="status-dot" style={{ background: StatusColors.online }} />
                <span className="member-email">{member.email}</span>
                {member.currentActivity && (
                  <span className="member-activity">{member.currentActivity}</span>
                )}
              </div>
            ))}
          </div>
        )}

        {idleMembers.length > 0 && (
          <div className="presence-group">
            <h5>Idle</h5>
            {idleMembers.map(member => (
              <div key={member.memberId} className="presence-item">
                <span className="status-dot" style={{ background: StatusColors.idle }} />
                <span className="member-email">{member.email}</span>
                <span className="last-seen">
                  {member.lastSeen.toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}

        {offlineMembers.length > 0 && (
          <div className="presence-group collapsed">
            <h5>Offline ({offlineMembers.length})</h5>
          </div>
        )}
      </div>
    </div>
  );
}
