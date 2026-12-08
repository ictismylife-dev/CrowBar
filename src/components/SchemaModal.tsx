import { Check, Copy, X } from 'lucide-react';
import { useEffect, useState } from 'react';

const SQL_SCHEMA = `create extension if not exists "pgcrypto";

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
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

alter table public.applications enable row level security;

drop policy if exists "Users can view own applications" on public.applications;
create policy "Users can view own applications"
  on public.applications for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own applications" on public.applications;
create policy "Users can insert own applications"
  on public.applications for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own applications" on public.applications;
create policy "Users can update own applications"
  on public.applications for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own applications" on public.applications;
create policy "Users can delete own applications"
  on public.applications for delete
  using (auth.uid() = user_id);

create index if not exists idx_applications_user_id on public.applications(user_id);`;

export function SchemaModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(SQL_SCHEMA);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schema-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-white/[0.1] bg-[#141A23] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <h2 id="schema-modal-title" className="text-lg font-semibold text-slate-100">
              Supabase PostgreSQL Table Schema
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Paste and run this SQL once in your Supabase SQL Editor to create the{' '}
              <span className="font-mono text-slate-200">public.applications</span> table with Row-Level Security.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SQL schema dialog"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] text-slate-400 transition-colors duration-150 hover:border-white/[0.16] hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4">
          <pre className="max-h-80 overflow-auto rounded-lg border border-white/[0.08] bg-[#0B0E14] p-4 font-mono text-xs leading-relaxed text-slate-300">
            {SQL_SCHEMA}
          </pre>
        </div>

        <div className="mt-5 flex items-center justify-between gap-4">
          <p className="text-xs text-slate-400">
            Configure <span className="font-mono text-slate-200">SUPABASE_URL</span> and{' '}
            <span className="font-mono text-slate-200">SUPABASE_ANON_KEY</span> in AI Studio Secrets.
          </p>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-amber-500 px-4 text-sm font-medium text-slate-950 transition-colors duration-150 hover:bg-amber-400 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Copied SQL' : 'Copy SQL'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
