CREATE TABLE public.platform_admins (
  user_id text PRIMARY KEY CHECK (char_length(btrim(user_id)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.installation_setup (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  completed_at timestamptz,
  completed_by text,
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE SET NULL
);

INSERT INTO public.installation_setup (singleton) VALUES (true);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.installation_setup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_admins, public.installation_setup FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION public.get_installation_status()
RETURNS TABLE (setup_complete boolean, is_platform_admin boolean)
LANGUAGE plpgsql
SECURITY DEFINER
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
    EXISTS (SELECT 1 FROM public.platform_admins AS admin WHERE admin.user_id = current_user_id)
  FROM public.installation_setup AS setup
  WHERE setup.singleton;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Installation setup record is missing';
  END IF;
END;
$$;

CREATE FUNCTION public.complete_installation_setup(owner_workspace_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  current_user_id text := auth.user_id();
  already_completed timestamptz;
BEGIN
  IF current_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.platform_admins AS admin WHERE admin.user_id = current_user_id
  ) THEN
    RAISE EXCEPTION 'Platform administrator authorization is required';
  END IF;

  SELECT setup.completed_at INTO already_completed
  FROM public.installation_setup AS setup
  WHERE setup.singleton
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Installation setup record is missing';
  END IF;
  IF already_completed IS NOT NULL THEN
    RAISE EXCEPTION 'Installation setup has already been completed';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members AS member
    WHERE member.workspace_id = owner_workspace_id
      AND member.user_id = current_user_id
      AND member.role = 'owner'
  ) THEN
    RAISE EXCEPTION 'You must own the selected workspace';
  END IF;

  UPDATE public.installation_setup
  SET completed_at = now(), completed_by = current_user_id, workspace_id = owner_workspace_id
  WHERE singleton;
END;
$$;

REVOKE ALL ON FUNCTION public.get_installation_status() FROM PUBLIC, anonymous;
REVOKE ALL ON FUNCTION public.complete_installation_setup(uuid) FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.get_installation_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_installation_setup(uuid) TO authenticated;
