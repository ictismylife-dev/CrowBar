CREATE TABLE public.platform_maintenance_admins (
  user_id text PRIMARY KEY CHECK (char_length(btrim(user_id)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_maintenance_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_maintenance_admins FROM PUBLIC, anonymous, authenticated;

CREATE TABLE public.platform_role_locks (
  user_id text PRIMARY KEY
);
ALTER TABLE public.platform_role_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_role_locks FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION public.lock_platform_role(target_user_id text)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  -- The row write serializes role changes and detects stale repeatable-read snapshots.
  INSERT INTO public.platform_role_locks (user_id) VALUES (target_user_id)
  ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
$$;
REVOKE ALL ON FUNCTION public.lock_platform_role(text) FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION public.is_platform_maintenance_admin()
RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.platform_maintenance_admins WHERE user_id = auth.user_id()
  )
$$;
REVOKE ALL ON FUNCTION public.is_platform_maintenance_admin() FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.is_platform_maintenance_admin() TO authenticated;

CREATE FUNCTION public.enforce_maintenance_separation()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM public.lock_platform_role(NEW.user_id);
  IF TG_TABLE_NAME = 'platform_maintenance_admins' THEN
    IF EXISTS (SELECT 1 FROM public.workspace_members WHERE user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'A workspace member cannot be a platform administrator';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.platform_maintenance_admins WHERE user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'A platform administrator cannot be a workspace member';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_maintenance_separation() FROM PUBLIC, anonymous, authenticated;

CREATE TRIGGER maintenance_admin_separation
  BEFORE INSERT OR UPDATE OF user_id ON public.platform_maintenance_admins
  FOR EACH ROW EXECUTE FUNCTION public.enforce_maintenance_separation();
CREATE TRIGGER workspace_member_separation
  BEFORE INSERT OR UPDATE OF user_id ON public.workspace_members
  FOR EACH ROW EXECUTE FUNCTION public.enforce_maintenance_separation();

CREATE POLICY maintenance_admin_no_workspace_access ON public.workspaces
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_platform_maintenance_admin())
  WITH CHECK (NOT public.is_platform_maintenance_admin());
CREATE POLICY maintenance_admin_no_membership_access ON public.workspace_members
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_platform_maintenance_admin())
  WITH CHECK (NOT public.is_platform_maintenance_admin());
CREATE POLICY maintenance_admin_no_project_access ON public.projects
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_platform_maintenance_admin())
  WITH CHECK (NOT public.is_platform_maintenance_admin());

CREATE OR REPLACE FUNCTION public.create_workspace(workspace_name text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  current_user_id text := auth.user_id();
  new_workspace_id uuid;
  normalized_name text := btrim(workspace_name);
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to create a workspace';
  END IF;
  PERFORM public.lock_platform_role(current_user_id);
  IF public.is_platform_maintenance_admin() THEN
    RAISE EXCEPTION 'Platform administrators cannot create workspace memberships';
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

DROP FUNCTION public.get_installation_status();
CREATE FUNCTION public.get_installation_status()
RETURNS TABLE (setup_complete boolean, is_platform_admin boolean, is_maintenance_admin boolean)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  current_user_id text := auth.user_id();
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required';
  END IF;
  RETURN QUERY
  SELECT setup.completed_at IS NOT NULL,
    EXISTS (SELECT 1 FROM public.platform_admins AS admin WHERE admin.user_id = current_user_id),
    public.is_platform_maintenance_admin()
  FROM public.installation_setup AS setup WHERE setup.singleton;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Installation setup record is missing';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.get_installation_status() FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.get_installation_status() TO authenticated;

CREATE FUNCTION public.complete_platform_setup()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  current_user_id text := auth.user_id();
  already_completed timestamptz;
BEGIN
  IF current_user_id IS NULL OR NOT (
    public.is_platform_maintenance_admin() OR
    EXISTS (SELECT 1 FROM public.platform_admins WHERE user_id = current_user_id)
  ) THEN
    RAISE EXCEPTION 'Platform setup authorization is required';
  END IF;
  SELECT completed_at INTO already_completed
  FROM public.installation_setup WHERE singleton FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Installation setup record is missing'; END IF;
  IF already_completed IS NOT NULL THEN RAISE EXCEPTION 'Installation setup has already been completed'; END IF;
  UPDATE public.installation_setup
  SET completed_at = now(), completed_by = current_user_id
  WHERE singleton;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_platform_setup() FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.complete_platform_setup() TO authenticated;

CREATE FUNCTION public.list_maintenance_admins()
RETURNS TABLE (user_id text, created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF NOT public.is_platform_maintenance_admin() THEN
    RAISE EXCEPTION 'Platform administrator authorization is required';
  END IF;
  RETURN QUERY SELECT admin.user_id, admin.created_at
  FROM public.platform_maintenance_admins AS admin ORDER BY admin.created_at, admin.user_id;
END;
$$;

CREATE FUNCTION public.add_maintenance_admin(target_user_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('crowbar-maintenance-admins'));
  IF NOT public.is_platform_maintenance_admin() THEN
    RAISE EXCEPTION 'Platform administrator authorization is required';
  END IF;
  IF target_user_id IS NULL OR target_user_id <> btrim(target_user_id) OR target_user_id = '' THEN
    RAISE EXCEPTION 'A valid user ID is required';
  END IF;
  INSERT INTO public.platform_maintenance_admins (user_id) VALUES (target_user_id);
END;
$$;

CREATE FUNCTION public.remove_maintenance_admin(target_user_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('crowbar-maintenance-admins'));
  IF NOT public.is_platform_maintenance_admin() THEN
    RAISE EXCEPTION 'Platform administrator authorization is required';
  END IF;
  IF target_user_id = auth.user_id() THEN
    RAISE EXCEPTION 'You cannot remove your own platform administrator role';
  END IF;
  DELETE FROM public.platform_maintenance_admins WHERE user_id = target_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Platform administrator not found'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.list_maintenance_admins(), public.add_maintenance_admin(text), public.remove_maintenance_admin(text) FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.list_maintenance_admins(), public.add_maintenance_admin(text), public.remove_maintenance_admin(text) TO authenticated;
