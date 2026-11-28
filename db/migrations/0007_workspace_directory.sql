CREATE TABLE public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  industry text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '#2563EB',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'lead', 'completed')),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE TABLE public.people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  first_name text NOT NULL CHECK (char_length(btrim(first_name)) BETWEEN 1 AND 120),
  last_name text NOT NULL CHECK (char_length(btrim(last_name)) BETWEEN 1 AND 120),
  role text NOT NULL CHECK (char_length(btrim(role)) BETWEEN 1 AND 120),
  department text NOT NULL DEFAULT '',
  employment_type text NOT NULL DEFAULT 'Internal' CHECK (employment_type IN ('Internal', 'External', 'B2B')),
  email text NOT NULL DEFAULT '',
  max_capacity_percent integer NOT NULL DEFAULT 100 CHECK (max_capacity_percent BETWEEN 0 AND 100),
  avatar_color text NOT NULL DEFAULT '#2563EB',
  is_active boolean NOT NULL DEFAULT true,
  is_placeholder boolean NOT NULL DEFAULT false,
  notes text NOT NULL DEFAULT '',
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.projects
  ADD COLUMN client_id uuid,
  ADD COLUMN code text NOT NULL DEFAULT '',
  ADD COLUMN color text NOT NULL DEFAULT '#2563EB',
  ADD COLUMN billable boolean NOT NULL DEFAULT true,
  ADD COLUMN notes text NOT NULL DEFAULT '',
  ADD COLUMN archived_at timestamptz,
  ADD CONSTRAINT projects_client_same_workspace
    FOREIGN KEY (workspace_id, client_id) REFERENCES public.clients(workspace_id, id);

CREATE INDEX clients_workspace_id_idx ON public.clients(workspace_id);
CREATE INDEX people_workspace_id_idx ON public.people(workspace_id);
CREATE INDEX projects_workspace_client_idx ON public.projects(workspace_id, client_id);

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.people ENABLE ROW LEVEL SECURITY;

CREATE POLICY clients_read_member ON public.clients FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = clients.workspace_id AND m.user_id = auth.user_id()));
CREATE POLICY clients_insert_editor ON public.clients FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = clients.workspace_id AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')));
CREATE POLICY clients_update_editor ON public.clients FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = clients.workspace_id AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = clients.workspace_id AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')));
CREATE POLICY clients_no_maintenance_access ON public.clients AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_platform_maintenance_admin()) WITH CHECK (NOT public.is_platform_maintenance_admin());

CREATE POLICY people_read_member ON public.people FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = people.workspace_id AND m.user_id = auth.user_id()));
CREATE POLICY people_insert_editor ON public.people FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = people.workspace_id AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')));
CREATE POLICY people_update_editor ON public.people FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = people.workspace_id AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = people.workspace_id AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')));
CREATE POLICY people_no_maintenance_access ON public.people AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_platform_maintenance_admin()) WITH CHECK (NOT public.is_platform_maintenance_admin());

REVOKE ALL ON public.clients, public.people FROM PUBLIC, anonymous;
GRANT SELECT, INSERT ON public.clients, public.people TO authenticated;
GRANT UPDATE (name, industry, color, status, archived_at) ON public.clients TO authenticated;
GRANT UPDATE (first_name, last_name, role, department, employment_type, email, max_capacity_percent,
  avatar_color, is_active, is_placeholder, notes, archived_at) ON public.people TO authenticated;
DROP POLICY projects_delete_editor ON public.projects;
REVOKE UPDATE, DELETE ON public.projects FROM PUBLIC, anonymous, authenticated;
GRANT UPDATE (name, status, client_id, code, color, billable, notes, archived_at) ON public.projects TO authenticated;
