CREATE TABLE public.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.workspace_members (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'active', 'on_hold', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX workspace_members_user_id_idx ON public.workspace_members(user_id);
CREATE INDEX projects_workspace_id_idx ON public.projects(workspace_id);

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY workspaces_select_member_or_creator
  ON public.workspaces FOR SELECT TO authenticated
  USING (
    created_by = auth.user_id()
    OR EXISTS (
      SELECT 1
      FROM public.workspace_members AS member
      WHERE member.workspace_id = workspaces.id
        AND member.user_id = auth.user_id()
    )
  );

CREATE POLICY workspaces_update_owner
  ON public.workspaces FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workspace_members AS member
      WHERE member.workspace_id = workspaces.id
        AND member.user_id = auth.user_id()
        AND member.role = 'owner'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workspace_members AS member
      WHERE member.workspace_id = workspaces.id
        AND member.user_id = auth.user_id()
        AND member.role = 'owner'
    )
  );

CREATE POLICY workspaces_delete_owner
  ON public.workspaces FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workspace_members AS member
      WHERE member.workspace_id = workspaces.id
        AND member.user_id = auth.user_id()
        AND member.role = 'owner'
    )
  );

CREATE POLICY workspace_members_select_self
  ON public.workspace_members FOR SELECT TO authenticated
  USING (user_id = auth.user_id());

CREATE POLICY projects_select_workspace_member
  ON public.projects FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workspace_members AS member
      WHERE member.workspace_id = projects.workspace_id
        AND member.user_id = auth.user_id()
    )
  );

CREATE POLICY projects_insert_editor
  ON public.projects FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workspace_members AS member
      WHERE member.workspace_id = projects.workspace_id
        AND member.user_id = auth.user_id()
        AND member.role IN ('owner', 'editor')
    )
  );

CREATE POLICY projects_update_editor
  ON public.projects FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workspace_members AS member
      WHERE member.workspace_id = projects.workspace_id
        AND member.user_id = auth.user_id()
        AND member.role IN ('owner', 'editor')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workspace_members AS member
      WHERE member.workspace_id = projects.workspace_id
        AND member.user_id = auth.user_id()
        AND member.role IN ('owner', 'editor')
    )
  );

CREATE POLICY projects_delete_editor
  ON public.projects FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workspace_members AS member
      WHERE member.workspace_id = projects.workspace_id
        AND member.user_id = auth.user_id()
        AND member.role IN ('owner', 'editor')
    )
  );

CREATE FUNCTION public.create_workspace(workspace_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  current_user_id text;
  new_workspace_id uuid;
  normalized_name text;
BEGIN
  current_user_id := auth.user_id();
  normalized_name := btrim(workspace_name);

  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to create a workspace';
  END IF;

  IF normalized_name IS NULL OR char_length(normalized_name) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Workspace name must be between 1 and 80 characters';
  END IF;

  INSERT INTO public.workspaces (name, created_by)
  VALUES (normalized_name, current_user_id)
  RETURNING id INTO new_workspace_id;

  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (new_workspace_id, current_user_id, 'owner');

  RETURN new_workspace_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_workspace(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_workspace(text) TO authenticated;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, UPDATE, DELETE ON public.workspaces TO authenticated;
GRANT SELECT ON public.workspace_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects TO authenticated;
