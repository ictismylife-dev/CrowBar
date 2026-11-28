CREATE FUNCTION public.list_platform_users()
RETURNS TABLE (user_id text, name text, email text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF NOT public.is_platform_maintenance_admin() THEN
    RAISE EXCEPTION 'Platform administrator authorization is required';
  END IF;
  RETURN QUERY
  SELECT account.id::text, account.name::text, account.email::text
  FROM neon_auth."user" AS account ORDER BY account.email, account.id;
END;
$$;

CREATE FUNCTION public.list_platform_workspaces()
RETURNS TABLE (workspace_id uuid, name text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF NOT public.is_platform_maintenance_admin() THEN
    RAISE EXCEPTION 'Platform administrator authorization is required';
  END IF;
  RETURN QUERY
  SELECT workspace.id, workspace.name
  FROM public.workspaces AS workspace ORDER BY workspace.name, workspace.id;
END;
$$;

REVOKE ALL ON FUNCTION public.list_platform_users(), public.list_platform_workspaces() FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.list_platform_users(), public.list_platform_workspaces() TO authenticated;
