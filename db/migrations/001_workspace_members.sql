-- Workspace members table for collaboration
CREATE TABLE IF NOT EXISTS workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL,
  name VARCHAR(255),
  role VARCHAR(50) NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'editor', 'viewer')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE(workspace_id, email),
  INDEX(workspace_id),
  INDEX(email)
);

-- Add collaboration metadata to workspaces table
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS 
  members_count INT DEFAULT 1,
ADD COLUMN IF NOT EXISTS 
  last_activity TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

-- Create view for active workspace members
CREATE OR REPLACE VIEW v_active_workspace_members AS
SELECT 
  wm.id,
  wm.workspace_id,
  wm.email,
  wm.name,
  wm.role,
  wm.created_at,
  w.name as workspace_name
FROM workspace_members wm
JOIN workspaces w ON w.id = wm.workspace_id
ORDER BY wm.created_at;

-- Activity logging table
CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  activity_type VARCHAR(50) NOT NULL,
  description TEXT NOT NULL,
  details JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX(workspace_id),
  INDEX(user_id),
  INDEX(created_at DESC)
);

-- Create view for activity summary
CREATE OR REPLACE VIEW v_activity_summary AS
SELECT 
  workspace_id,
  DATE(created_at) as activity_date,
  activity_type,
  COUNT(*) as activity_count
FROM activity_logs
GROUP BY workspace_id, DATE(created_at), activity_type;

-- Member presence tracking table
CREATE TABLE IF NOT EXISTS member_presence (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES workspace_members(id) ON DELETE CASCADE,
  last_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  current_activity VARCHAR(255),
  PRIMARY KEY (workspace_id, member_id),
  INDEX(workspace_id),
  INDEX(last_seen)
);

-- Create indexes for analytics queries
CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at 
  ON activity_logs(workspace_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_user_type 
  ON activity_logs(workspace_id, user_id, activity_type);

-- Analytics summary materialized view (can be refreshed periodically)
CREATE OR REPLACE VIEW v_workspace_analytics AS
SELECT 
  w.id as workspace_id,
  w.name as workspace_name,
  COUNT(DISTINCT wm.id) as total_members,
  SUM(CASE WHEN wm.role != 'viewer' THEN 1 ELSE 0 END) as active_members,
  COUNT(DISTINCT p.id) as total_projects,
  SUM(CASE WHEN p.status = 'active' THEN 1 ELSE 0 END) as active_projects,
  COUNT(DISTINCT al.id) as total_activities,
  MAX(al.created_at) as last_activity
FROM workspaces w
LEFT JOIN workspace_members wm ON wm.workspace_id = w.id
LEFT JOIN projects p ON p.workspace_id = w.id
LEFT JOIN activity_logs al ON al.workspace_id = w.id
GROUP BY w.id, w.name;
