CREATE FUNCTION public.save_allocat_range(
  target_workspace_id uuid, target_person_id uuid, target_project_id uuid,
  target_year integer, start_month integer, end_month integer, target_percentage numeric, target_status text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE saved jsonb;
BEGIN
  IF start_month IS NULL OR end_month IS NULL OR start_month < 1 OR end_month > 12 OR start_month > end_month THEN
    RAISE EXCEPTION 'Invalid allocation month range';
  END IF;
  WITH updated AS (
    INSERT INTO public.allocat_monthly_allocations
      (workspace_id, person_id, project_id, planning_year, month, percentage, status)
    SELECT target_workspace_id, target_person_id, target_project_id, target_year, month_number, target_percentage, target_status
    FROM generate_series(start_month, end_month) AS month_number
    ON CONFLICT (workspace_id, person_id, project_id, planning_year, month)
    DO UPDATE SET percentage = EXCLUDED.percentage, status = EXCLUDED.status
    RETURNING *
  )
  SELECT jsonb_agg(to_jsonb(updated) ORDER BY month) INTO saved FROM updated;
  RETURN saved;
END;
$$;
REVOKE ALL ON FUNCTION public.save_allocat_range(uuid, uuid, uuid, integer, integer, integer, numeric, text) FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.save_allocat_range(uuid, uuid, uuid, integer, integer, integer, numeric, text) TO authenticated;
