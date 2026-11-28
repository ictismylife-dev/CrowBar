CREATE TABLE public.allocat_leave (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  person_id uuid NOT NULL,
  planning_year integer NOT NULL CHECK (planning_year BETWEEN 1 AND 9999),
  category text NOT NULL CHECK (char_length(btrim(category)) BETWEEN 1 AND 120),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  start_month integer NOT NULL CHECK (start_month BETWEEN 1 AND 12),
  end_month integer NOT NULL CHECK (end_month BETWEEN start_month AND 12),
  impact_percent numeric NOT NULL CHECK (impact_percent BETWEEN 0 AND 100),
  notes text NOT NULL DEFAULT '',
  FOREIGN KEY (workspace_id, person_id) REFERENCES public.people(workspace_id, id)
);
CREATE INDEX allocat_leave_workspace_year_idx ON public.allocat_leave(workspace_id, planning_year);
ALTER TABLE public.allocat_leave ENABLE ROW LEVEL SECURITY;
CREATE POLICY allocat_leave_read ON public.allocat_leave FOR SELECT TO authenticated
  USING (public.is_workspace_app_enabled(workspace_id, 'allocat'));
CREATE POLICY allocat_leave_insert ON public.allocat_leave FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_app_enabled(workspace_id, 'allocat') AND EXISTS (
    SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = allocat_leave.workspace_id
      AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')
  ));
CREATE POLICY allocat_leave_update ON public.allocat_leave FOR UPDATE TO authenticated
  USING (public.is_workspace_app_enabled(workspace_id, 'allocat') AND EXISTS (
    SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = allocat_leave.workspace_id
      AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')
  ))
  WITH CHECK (public.is_workspace_app_enabled(workspace_id, 'allocat') AND EXISTS (
    SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = allocat_leave.workspace_id
      AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')
  ));
CREATE POLICY allocat_leave_delete ON public.allocat_leave FOR DELETE TO authenticated
  USING (public.is_workspace_app_enabled(workspace_id, 'allocat') AND EXISTS (
    SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = allocat_leave.workspace_id
      AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')
  ));
REVOKE ALL ON public.allocat_leave FROM PUBLIC, anonymous, authenticated;
GRANT SELECT, INSERT, DELETE ON public.allocat_leave TO authenticated;
GRANT UPDATE (person_id, category, title, start_month, end_month, impact_percent, notes) ON public.allocat_leave TO authenticated;
