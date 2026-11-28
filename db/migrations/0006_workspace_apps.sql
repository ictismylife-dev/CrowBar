CREATE TABLE public.app_catalog (
  app_id text PRIMARY KEY CHECK (app_id ~ '^[a-z][a-z0-9-]{0,62}$')
);

CREATE TABLE public.workspace_apps (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  app_id text NOT NULL REFERENCES public.app_catalog(app_id),
  enabled_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, app_id)
);

ALTER TABLE public.app_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_apps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_catalog, public.workspace_apps FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION public.is_workspace_app_enabled(target_workspace_id uuid, target_app_id text)
RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT NOT public.is_platform_maintenance_admin()
    AND EXISTS (
      SELECT 1 FROM public.workspace_members AS member
      WHERE member.workspace_id = target_workspace_id AND member.user_id = auth.user_id()
    )
    AND EXISTS (
      SELECT 1 FROM public.workspace_apps AS installed
      WHERE installed.workspace_id = target_workspace_id AND installed.app_id = target_app_id
    )
$$;

CREATE FUNCTION public.list_workspace_apps(target_workspace_id uuid)
RETURNS TABLE (app_id text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF auth.user_id() IS NULL OR public.is_platform_maintenance_admin() OR NOT EXISTS (
    SELECT 1 FROM public.workspace_members AS member
    WHERE member.workspace_id = target_workspace_id AND member.user_id = auth.user_id()
  ) THEN
    RAISE EXCEPTION 'Workspace membership is required';
  END IF;
  RETURN QUERY SELECT installed.app_id FROM public.workspace_apps AS installed
  WHERE installed.workspace_id = target_workspace_id ORDER BY installed.app_id;
END;
$$;

CREATE FUNCTION public.set_workspace_app_enabled(target_workspace_id uuid, target_app_id text, enabled boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM public.require_workspace_owner(target_workspace_id);
  IF enabled IS NULL THEN RAISE EXCEPTION 'App enabled state is required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_catalog AS app WHERE app.app_id = target_app_id) THEN
    RAISE EXCEPTION 'App is not available';
  END IF;
  IF enabled THEN
    INSERT INTO public.workspace_apps (workspace_id, app_id)
    VALUES (target_workspace_id, target_app_id) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.workspace_apps
    WHERE workspace_id = target_workspace_id AND app_id = target_app_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.is_workspace_app_enabled(uuid, text),
  public.list_workspace_apps(uuid), public.set_workspace_app_enabled(uuid, text, boolean)
  FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.is_workspace_app_enabled(uuid, text),
  public.list_workspace_apps(uuid), public.set_workspace_app_enabled(uuid, text, boolean)
  TO authenticated;
