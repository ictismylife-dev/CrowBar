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
