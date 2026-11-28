INSERT INTO public.app_catalog (app_id) VALUES ('allocat');

ALTER TABLE public.people ADD CONSTRAINT people_workspace_id_id_unique UNIQUE (workspace_id, id);
ALTER TABLE public.projects ADD CONSTRAINT projects_workspace_id_id_unique UNIQUE (workspace_id, id);

CREATE TABLE public.allocat_monthly_allocations (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  person_id uuid NOT NULL,
  project_id uuid NOT NULL,
  planning_year integer NOT NULL CHECK (planning_year BETWEEN 1 AND 9999),
  month integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  percentage numeric NOT NULL CHECK (percentage BETWEEN 0 AND 1000000),
  status text NOT NULL CHECK (status IN ('unknown', 'planned', 'confirmed')),
  PRIMARY KEY (workspace_id, person_id, project_id, planning_year, month),
  FOREIGN KEY (workspace_id, person_id) REFERENCES public.people(workspace_id, id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES public.projects(workspace_id, id)
);

CREATE FUNCTION public.check_allocat_percentage()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE placeholder boolean;
BEGIN
  SELECT p.is_placeholder INTO placeholder FROM public.people p
  WHERE p.workspace_id = NEW.workspace_id AND p.id = NEW.person_id;
  IF placeholder IS NULL THEN RAISE EXCEPTION 'Person is not available in this workspace'; END IF;
  IF NOT placeholder AND NEW.percentage > 100 THEN
    RAISE EXCEPTION 'A non-placeholder person cannot be allocated more than 100%% to one project';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER allocat_percentage_check BEFORE INSERT OR UPDATE ON public.allocat_monthly_allocations
FOR EACH ROW EXECUTE FUNCTION public.check_allocat_percentage();

ALTER TABLE public.allocat_monthly_allocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY allocat_read ON public.allocat_monthly_allocations FOR SELECT TO authenticated
  USING (public.is_workspace_app_enabled(workspace_id, 'allocat'));
CREATE POLICY allocat_insert ON public.allocat_monthly_allocations FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_app_enabled(workspace_id, 'allocat') AND EXISTS (
    SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = allocat_monthly_allocations.workspace_id
      AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')
  ));
CREATE POLICY allocat_update ON public.allocat_monthly_allocations FOR UPDATE TO authenticated
  USING (public.is_workspace_app_enabled(workspace_id, 'allocat') AND EXISTS (
    SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = allocat_monthly_allocations.workspace_id
      AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')
  ))
  WITH CHECK (public.is_workspace_app_enabled(workspace_id, 'allocat') AND EXISTS (
    SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = allocat_monthly_allocations.workspace_id
      AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')
  ));
REVOKE ALL ON public.allocat_monthly_allocations FROM PUBLIC, anonymous, authenticated;
GRANT SELECT, INSERT ON public.allocat_monthly_allocations TO authenticated;
GRANT UPDATE (percentage, status) ON public.allocat_monthly_allocations TO authenticated;
REVOKE ALL ON FUNCTION public.check_allocat_percentage() FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION public.save_allocat_month(
  target_workspace_id uuid, target_person_id uuid, target_project_id uuid,
  target_year integer, target_month integer, target_percentage numeric, target_status text
)
RETURNS jsonb
LANGUAGE sql SECURITY INVOKER
SET search_path = pg_catalog
AS $$
  WITH saved AS (
    INSERT INTO public.allocat_monthly_allocations
      (workspace_id, person_id, project_id, planning_year, month, percentage, status)
    VALUES (target_workspace_id, target_person_id, target_project_id, target_year, target_month, target_percentage, target_status)
    ON CONFLICT (workspace_id, person_id, project_id, planning_year, month)
    DO UPDATE SET percentage = EXCLUDED.percentage, status = EXCLUDED.status
    RETURNING *
  )
  SELECT to_jsonb(saved) FROM saved
$$;
REVOKE ALL ON FUNCTION public.save_allocat_month(uuid, uuid, uuid, integer, integer, numeric, text) FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.save_allocat_month(uuid, uuid, uuid, integer, integer, numeric, text) TO authenticated;
