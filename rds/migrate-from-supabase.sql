-- =============================================================================
-- CrowBar: Supabase -> AWS RDS (PostgreSQL) Data Migration Guide
-- =============================================================================
--
-- Step 1: Apply the target schema to your AWS RDS PostgreSQL database:
--   psql "host=$RDS_HOST port=5432 dbname=$RDS_DATABASE user=$RDS_USER sslmode=require" -f rds/schema.sql
--
-- Step 2: Export existing applications from Supabase as CSV:
--   psql "$SUPABASE_DB_URL" -c "\copy (
--     SELECT id, user_id, name, url, category, description, icon_key,
--            launch_count, last_launched_at, created_at, updated_at
--     FROM public.applications
--   ) TO 'applications_export.csv' WITH CSV HEADER"
--
-- Step 3: Export Supabase user emails & metadata (passwords use Supabase GoTrue
--         bcrypt hashes and are NOT exported; users will register or be assigned
--         new scrypt credentials in RDS):
--   psql "$SUPABASE_DB_URL" -c "\copy (
--     SELECT id, lower(email) AS email,
--            COALESCE(NULLIF(raw_user_meta_data->>'full_name', ''), split_part(email, '@', 1)) AS full_name,
--            created_at
--     FROM auth.users
--     WHERE email IS NOT NULL
--   ) TO 'users_export.csv' WITH CSV HEADER"
--
-- Step 4: Stage imported users & applications in RDS, then re-link once users
--         re-register on CrowBar (or generate scrypt hashes before importing):

create table if not exists public.supabase_users_staging (
  legacy_user_id uuid primary key,
  email text not null unique,
  full_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.supabase_applications_staging (
  id uuid primary key,
  legacy_user_id uuid not null,
  name text not null,
  url text not null,
  category text not null default 'General',
  description text not null default '',
  icon_key text not null default 'globe',
  launch_count integer not null default 0,
  last_launched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- After loading CSVs into the staging tables with \copy, run the query below
-- whenever a migrated user creates their CrowBar account in public.users to
-- transfer their historical application cards automatically:

-- INSERT INTO public.applications (
--   id, user_id, name, url, category, description, icon_key,
--   launch_count, last_launched_at, created_at, updated_at
-- )
-- SELECT
--   sa.id, u.id, sa.name, sa.url, sa.category, sa.description, sa.icon_key,
--   sa.launch_count, sa.last_launched_at, sa.created_at, sa.updated_at
-- FROM public.supabase_applications_staging sa
-- JOIN public.supabase_users_staging su ON su.legacy_user_id = sa.legacy_user_id
-- JOIN public.users u ON lower(u.email) = lower(su.email)
-- ON CONFLICT (id) DO NOTHING;
