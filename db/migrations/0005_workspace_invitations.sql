CREATE TABLE public.workspace_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  invitee_id text NOT NULL,
  invited_by text NOT NULL,
  role text NOT NULL CHECK (role IN ('editor', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  UNIQUE (workspace_id, invitee_id)
);

ALTER TABLE public.workspace_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_invitations FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION public.require_workspace_owner(target_workspace_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF auth.user_id() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.workspace_members AS member
    WHERE member.workspace_id = target_workspace_id
      AND member.user_id = auth.user_id() AND member.role = 'owner'
  ) OR public.is_platform_maintenance_admin() THEN
    RAISE EXCEPTION 'Workspace owner authorization is required';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.require_workspace_owner(uuid) FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION public.invite_workspace_user(target_workspace_id uuid, target_user_id text, target_role text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM public.require_workspace_owner(target_workspace_id);
  IF target_user_id IS NULL OR target_user_id = '' OR target_user_id <> btrim(target_user_id) THEN
    RAISE EXCEPTION 'A valid user ID is required';
  END IF;
  IF target_role IS NULL OR target_role NOT IN ('editor', 'viewer') THEN
    RAISE EXCEPTION 'Invitation role must be editor or viewer';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM neon_auth."user" AS account WHERE account.id::text = target_user_id) THEN
    RAISE EXCEPTION 'CrowBar account not found';
  END IF;
  PERFORM public.lock_platform_role(target_user_id);
  IF EXISTS (SELECT 1 FROM public.platform_maintenance_admins WHERE user_id = target_user_id) THEN
    RAISE EXCEPTION 'Platform administrators cannot join workspaces';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = target_workspace_id AND user_id = target_user_id
  ) THEN
    RAISE EXCEPTION 'User is already a workspace member';
  END IF;
  INSERT INTO public.workspace_invitations AS invitation (workspace_id, invitee_id, invited_by, role)
  VALUES (target_workspace_id, target_user_id, auth.user_id(), target_role)
  ON CONFLICT (workspace_id, invitee_id) DO UPDATE
  SET id = gen_random_uuid(), invited_by = EXCLUDED.invited_by, role = EXCLUDED.role,
      created_at = now(), expires_at = now() + interval '7 days'
  WHERE invitation.expires_at <= now();
  IF NOT FOUND THEN RAISE EXCEPTION 'An invitation is already pending for this user'; END IF;
END;
$$;

CREATE FUNCTION public.list_my_workspace_invitations()
RETURNS TABLE (invitation_id uuid, workspace_id uuid, workspace_name text, role text, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF auth.user_id() IS NULL OR public.is_platform_maintenance_admin() THEN
    RAISE EXCEPTION 'Workspace user authorization is required';
  END IF;
  RETURN QUERY
  SELECT invitation.id, workspace.id, workspace.name, invitation.role, invitation.expires_at
  FROM public.workspace_invitations AS invitation
  JOIN public.workspaces AS workspace ON workspace.id = invitation.workspace_id
  WHERE invitation.invitee_id = auth.user_id() AND invitation.expires_at > now()
  ORDER BY invitation.created_at, invitation.id;
END;
$$;

CREATE FUNCTION public.list_workspace_invitations(target_workspace_id uuid)
RETURNS TABLE (invitation_id uuid, user_id text, role text, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM public.require_workspace_owner(target_workspace_id);
  RETURN QUERY
  SELECT invitation.id, invitation.invitee_id, invitation.role, invitation.expires_at
  FROM public.workspace_invitations AS invitation
  WHERE invitation.workspace_id = target_workspace_id AND invitation.expires_at > now()
  ORDER BY invitation.created_at, invitation.id;
END;
$$;

CREATE FUNCTION public.accept_workspace_invitation(target_invitation_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  invitation public.workspace_invitations%ROWTYPE;
  current_user_id text := auth.user_id();
BEGIN
  IF current_user_id IS NULL THEN RAISE EXCEPTION 'Authentication is required'; END IF;
  PERFORM public.lock_platform_role(current_user_id);
  IF public.is_platform_maintenance_admin() THEN
    RAISE EXCEPTION 'Platform administrators cannot join workspaces';
  END IF;
  SELECT * INTO invitation FROM public.workspace_invitations
  WHERE id = target_invitation_id AND invitee_id = current_user_id AND expires_at > now()
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation not found or expired'; END IF;
  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (invitation.workspace_id, current_user_id, invitation.role);
  DELETE FROM public.workspace_invitations WHERE id = invitation.id;
  RETURN invitation.workspace_id;
END;
$$;

CREATE FUNCTION public.decline_workspace_invitation(target_invitation_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  DELETE FROM public.workspace_invitations
  WHERE id = target_invitation_id AND invitee_id = auth.user_id() AND expires_at > now();
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation not found or expired'; END IF;
END;
$$;

CREATE FUNCTION public.cancel_workspace_invitation(target_workspace_id uuid, target_invitation_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM public.require_workspace_owner(target_workspace_id);
  DELETE FROM public.workspace_invitations
  WHERE id = target_invitation_id AND workspace_id = target_workspace_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation not found'; END IF;
END;
$$;

CREATE FUNCTION public.list_workspace_members(target_workspace_id uuid)
RETURNS TABLE (user_id text, role text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM public.require_workspace_owner(target_workspace_id);
  RETURN QUERY
  SELECT member.user_id, member.role FROM public.workspace_members AS member
  WHERE member.workspace_id = target_workspace_id ORDER BY member.created_at, member.user_id;
END;
$$;

CREATE FUNCTION public.set_workspace_member_role(target_workspace_id uuid, target_user_id text, target_role text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM public.require_workspace_owner(target_workspace_id);
  IF target_role IS NULL OR target_role NOT IN ('editor', 'viewer') THEN
    RAISE EXCEPTION 'Member role must be editor or viewer';
  END IF;
  UPDATE public.workspace_members SET role = target_role
  WHERE workspace_id = target_workspace_id AND user_id = target_user_id AND role IN ('editor', 'viewer');
  IF NOT FOUND THEN RAISE EXCEPTION 'Editable workspace member not found'; END IF;
END;
$$;

CREATE FUNCTION public.remove_workspace_member(target_workspace_id uuid, target_user_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM public.require_workspace_owner(target_workspace_id);
  DELETE FROM public.workspace_members
  WHERE workspace_id = target_workspace_id AND user_id = target_user_id AND role IN ('editor', 'viewer');
  IF NOT FOUND THEN RAISE EXCEPTION 'Removable workspace member not found'; END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.invite_workspace_user(uuid, text, text),
  public.list_my_workspace_invitations(), public.list_workspace_invitations(uuid),
  public.accept_workspace_invitation(uuid), public.decline_workspace_invitation(uuid),
  public.cancel_workspace_invitation(uuid, uuid), public.list_workspace_members(uuid),
  public.set_workspace_member_role(uuid, text, text), public.remove_workspace_member(uuid, text)
  FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.invite_workspace_user(uuid, text, text),
  public.list_my_workspace_invitations(), public.list_workspace_invitations(uuid),
  public.accept_workspace_invitation(uuid), public.decline_workspace_invitation(uuid),
  public.cancel_workspace_invitation(uuid, uuid), public.list_workspace_members(uuid),
  public.set_workspace_member_role(uuid, text, text), public.remove_workspace_member(uuid, text)
  TO authenticated;
