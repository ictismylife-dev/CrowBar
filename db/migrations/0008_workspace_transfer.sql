CREATE TABLE public.workspace_import_ids (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('clients', 'projects', 'people')),
  source_id uuid NOT NULL,
  target_id uuid NOT NULL,
  PRIMARY KEY (workspace_id, entity_type, source_id)
);
ALTER TABLE public.workspace_import_ids ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_import_ids FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION public.export_workspace_records(target_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
  workspace_name text;
BEGIN
  IF public.is_platform_maintenance_admin() OR NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = target_workspace_id AND m.user_id = auth.user_id()
  ) THEN
    RAISE EXCEPTION 'Workspace membership is required';
  END IF;
  SELECT name INTO workspace_name FROM public.workspaces WHERE id = target_workspace_id;
  IF workspace_name IS NULL THEN RAISE EXCEPTION 'Workspace not found'; END IF;
  RETURN jsonb_build_object(
    'format', 'crowbar-workspace', 'version', 1, 'workspace_name', workspace_name,
    'clients', COALESCE((SELECT jsonb_agg(to_jsonb(c) - 'workspace_id' ORDER BY c.id)
      FROM public.clients c WHERE c.workspace_id = target_workspace_id), '[]'::jsonb),
    'projects', COALESCE((SELECT jsonb_agg(to_jsonb(p) - 'workspace_id' ORDER BY p.id)
      FROM public.projects p WHERE p.workspace_id = target_workspace_id), '[]'::jsonb),
    'people', COALESCE((SELECT jsonb_agg(to_jsonb(p) - 'workspace_id' ORDER BY p.id)
      FROM public.people p WHERE p.workspace_id = target_workspace_id), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.export_workspace_records(uuid) FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.export_workspace_records(uuid) TO authenticated;

CREATE FUNCTION public.import_workspace_records(target_workspace_id uuid, payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  item jsonb;
  source_id uuid;
  target_id uuid;
  mapped_client uuid;
  client_map jsonb := '{}'::jsonb;
  seen_clients jsonb := '{}'::jsonb;
  seen_projects jsonb := '{}'::jsonb;
  seen_people jsonb := '{}'::jsonb;
  client_record public.clients%ROWTYPE;
  project_record public.projects%ROWTYPE;
  person_record public.people%ROWTYPE;
  added_clients integer := 0;
  added_projects integer := 0;
  added_people integer := 0;
  skipped_clients integer := 0;
  skipped_projects integer := 0;
  skipped_people integer := 0;
BEGIN
  IF auth.user_id() IS NULL OR public.is_platform_maintenance_admin() OR NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = target_workspace_id AND m.user_id = auth.user_id() AND m.role IN ('owner', 'editor')
  ) THEN
    RAISE EXCEPTION 'Workspace owner or editor authorization is required';
  END IF;
  IF jsonb_typeof(payload) IS DISTINCT FROM 'object'
    OR payload->>'format' IS DISTINCT FROM 'crowbar-workspace'
    OR payload->'version' IS DISTINCT FROM '1'::jsonb
    OR jsonb_typeof(payload->'workspace_name') IS DISTINCT FROM 'string'
    OR jsonb_typeof(payload->'clients') IS DISTINCT FROM 'array'
    OR jsonb_typeof(payload->'projects') IS DISTINCT FROM 'array'
    OR jsonb_typeof(payload->'people') IS DISTINCT FROM 'array'
    OR payload - ARRAY['format', 'version', 'workspace_name', 'clients', 'projects', 'people'] <> '{}'::jsonb
  THEN RAISE EXCEPTION 'Invalid CrowBar workspace file'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(target_workspace_id::text, 0));

  FOR item IN SELECT value FROM jsonb_array_elements(payload->'clients') LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR NOT item ?& ARRAY['id','name','industry','color','status','archived_at','created_at']
      OR item - ARRAY['id','name','industry','color','status','archived_at','created_at'] <> '{}'::jsonb
    THEN RAISE EXCEPTION 'Invalid client record'; END IF;
    SELECT * INTO client_record FROM jsonb_populate_record(NULL::public.clients, item);
    source_id := client_record.id;
    IF source_id IS NULL OR seen_clients ? source_id::text THEN RAISE EXCEPTION 'Invalid or duplicate client ID'; END IF;
    seen_clients := seen_clients || jsonb_build_object(source_id::text, true);
    target_id := NULL;
    SELECT id INTO target_id FROM public.clients WHERE workspace_id = target_workspace_id AND id = source_id;
    IF target_id IS NULL THEN
      SELECT i.target_id INTO target_id FROM public.workspace_import_ids i
      WHERE i.workspace_id = target_workspace_id AND i.entity_type = 'clients' AND i.source_id = client_record.id;
      IF target_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clients WHERE workspace_id = target_workspace_id AND id = target_id) THEN
        RAISE EXCEPTION 'Imported client mapping no longer exists';
      END IF;
    END IF;
    IF target_id IS NULL THEN
      target_id := gen_random_uuid();
      INSERT INTO public.clients(id, workspace_id, name, industry, color, status, archived_at, created_at)
      VALUES (target_id, target_workspace_id, client_record.name, client_record.industry, client_record.color, client_record.status, client_record.archived_at, client_record.created_at);
      INSERT INTO public.workspace_import_ids VALUES (target_workspace_id, 'clients', source_id, target_id);
      added_clients := added_clients + 1;
    ELSE skipped_clients := skipped_clients + 1;
    END IF;
    client_map := client_map || jsonb_build_object(source_id::text, target_id);
  END LOOP;

  FOR item IN SELECT value FROM jsonb_array_elements(payload->'projects') LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR NOT item ?& ARRAY['id','name','status','client_id','code','color','billable','notes','archived_at','created_at']
      OR item - ARRAY['id','name','status','client_id','code','color','billable','notes','archived_at','created_at'] <> '{}'::jsonb
    THEN RAISE EXCEPTION 'Invalid project record'; END IF;
    SELECT * INTO project_record FROM jsonb_populate_record(NULL::public.projects, item);
    source_id := project_record.id;
    IF source_id IS NULL OR seen_projects ? source_id::text THEN RAISE EXCEPTION 'Invalid or duplicate project ID'; END IF;
    seen_projects := seen_projects || jsonb_build_object(source_id::text, true);
    mapped_client := NULL;
    IF project_record.client_id IS NOT NULL THEN
      mapped_client := (client_map->>project_record.client_id::text)::uuid;
      IF mapped_client IS NULL THEN RAISE EXCEPTION 'Project references a client missing from the file'; END IF;
    END IF;
    target_id := NULL;
    SELECT id INTO target_id FROM public.projects WHERE workspace_id = target_workspace_id AND id = source_id;
    IF target_id IS NULL THEN
      SELECT i.target_id INTO target_id FROM public.workspace_import_ids i
      WHERE i.workspace_id = target_workspace_id AND i.entity_type = 'projects' AND i.source_id = project_record.id;
      IF target_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.projects WHERE workspace_id = target_workspace_id AND id = target_id) THEN
        RAISE EXCEPTION 'Imported project mapping no longer exists';
      END IF;
    END IF;
    IF target_id IS NULL THEN
      target_id := gen_random_uuid();
      INSERT INTO public.projects(id, workspace_id, name, status, client_id, code, color, billable, notes, archived_at, created_at)
      VALUES (target_id, target_workspace_id, project_record.name, project_record.status, mapped_client, project_record.code,
        project_record.color, project_record.billable, project_record.notes, project_record.archived_at, project_record.created_at);
      INSERT INTO public.workspace_import_ids VALUES (target_workspace_id, 'projects', source_id, target_id);
      added_projects := added_projects + 1;
    ELSE skipped_projects := skipped_projects + 1;
    END IF;
  END LOOP;

  FOR item IN SELECT value FROM jsonb_array_elements(payload->'people') LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR NOT item ?& ARRAY['id','first_name','last_name','role','department','employment_type','email','max_capacity_percent','avatar_color','is_active','is_placeholder','notes','archived_at','created_at']
      OR item - ARRAY['id','first_name','last_name','role','department','employment_type','email','max_capacity_percent','avatar_color','is_active','is_placeholder','notes','archived_at','created_at'] <> '{}'::jsonb
    THEN RAISE EXCEPTION 'Invalid person record'; END IF;
    SELECT * INTO person_record FROM jsonb_populate_record(NULL::public.people, item);
    source_id := person_record.id;
    IF source_id IS NULL OR seen_people ? source_id::text THEN RAISE EXCEPTION 'Invalid or duplicate person ID'; END IF;
    seen_people := seen_people || jsonb_build_object(source_id::text, true);
    target_id := NULL;
    SELECT id INTO target_id FROM public.people WHERE workspace_id = target_workspace_id AND id = source_id;
    IF target_id IS NULL THEN
      SELECT i.target_id INTO target_id FROM public.workspace_import_ids i
      WHERE i.workspace_id = target_workspace_id AND i.entity_type = 'people' AND i.source_id = person_record.id;
      IF target_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.people WHERE workspace_id = target_workspace_id AND id = target_id) THEN
        RAISE EXCEPTION 'Imported person mapping no longer exists';
      END IF;
    END IF;
    IF target_id IS NULL THEN
      target_id := gen_random_uuid();
      INSERT INTO public.people(id, workspace_id, first_name, last_name, role, department, employment_type, email,
        max_capacity_percent, avatar_color, is_active, is_placeholder, notes, archived_at, created_at)
      VALUES (target_id, target_workspace_id, person_record.first_name, person_record.last_name, person_record.role,
        person_record.department, person_record.employment_type, person_record.email, person_record.max_capacity_percent,
        person_record.avatar_color, person_record.is_active, person_record.is_placeholder, person_record.notes, person_record.archived_at, person_record.created_at);
      INSERT INTO public.workspace_import_ids VALUES (target_workspace_id, 'people', source_id, target_id);
      added_people := added_people + 1;
    ELSE skipped_people := skipped_people + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object(
    'added', jsonb_build_object('clients', added_clients, 'projects', added_projects, 'people', added_people),
    'skipped', jsonb_build_object('clients', skipped_clients, 'projects', skipped_projects, 'people', skipped_people)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.import_workspace_records(uuid, jsonb) FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.import_workspace_records(uuid, jsonb) TO authenticated;
