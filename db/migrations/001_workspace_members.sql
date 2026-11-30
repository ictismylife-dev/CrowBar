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
