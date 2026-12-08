-- CrowBar AWS RDS (PostgreSQL) Schema
-- Run this script against your AWS RDS PostgreSQL database:
--   psql "host=<RDS_HOST> port=5432 dbname=<RDS_DATABASE> user=<RDS_USER> sslmode=require" -f rds/schema.sql

create extension if not exists "pgcrypto";

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  full_name text not null,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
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

create index if not exists idx_users_email on public.users (lower(email));
create index if not exists idx_applications_user_id on public.applications (user_id);
create index if not exists idx_applications_user_created on public.applications (user_id, created_at desc);
