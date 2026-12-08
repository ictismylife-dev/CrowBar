import {
  AlertCircle,
  Check,
  Copy,
  Database,
  ExternalLink,
  LogOut,
  Menu,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AuthUser, LauncherApp } from '../shared/types.ts';
import { AppIcon } from './AppIcon.tsx';

export type SortMode = 'recent' | 'most-launched' | 'alphabetical' | 'last-launched';

function extractHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

function getSafeHref(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Fall through to safe hash
  }
  return '#';
}

export function LauncherWorkspace({
  user,
  apps,
  loading,
  error,
  schemaMissing,
  onRetry,
  onAddApp,
  onEditApp,
  onDeleteApp,
  onLaunchApp,
  onOpenSchema,
  onLogout,
  onNotify,
}: {
  user: AuthUser;
  apps: LauncherApp[];
  loading: boolean;
  error: string | null;
  schemaMissing: boolean;
  onRetry: () => void;
  onAddApp: () => void;
  onEditApp: (app: LauncherApp) => void;
  onDeleteApp: (app: LauncherApp) => void;
  onLaunchApp: (app: LauncherApp) => void;
  onOpenSchema: () => void;
  onLogout: () => void;
  onNotify: (message: string) => void;
}) {
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Press "/" to focus search input when not typing inside an input/textarea
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const app of apps) {
      counts.set(app.category, (counts.get(app.category) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [apps]);

  // Reset selected category to ALL if a category no longer has apps after delete/edit
  useEffect(() => {
    if (
      selectedCategory !== 'ALL' &&
      !categoryCounts.some(([cat]) => cat === selectedCategory)
    ) {
      setSelectedCategory('ALL');
    }
  }, [categoryCounts, selectedCategory]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = apps.filter((app) => {
      if (selectedCategory !== 'ALL' && app.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.url.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q) ||
        app.description.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortMode === 'most-launched') {
        return b.launchCount - a.launchCount || a.name.localeCompare(b.name);
      }
      if (sortMode === 'alphabetical') {
        return a.name.localeCompare(b.name);
      }
      if (sortMode === 'last-launched') {
        const aTime = a.lastLaunchedAt ? Date.parse(a.lastLaunchedAt) : 0;
        const bTime = b.lastLaunchedAt ? Date.parse(b.lastLaunchedAt) : 0;
        return bTime - aTime || Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
    return sorted;
  }, [apps, searchQuery, selectedCategory, sortMode]);

  const handleCopyUrl = async (app: LauncherApp) => {
    try {
      await navigator.clipboard.writeText(app.url);
      setCopiedId(app.id);
      onNotify(`Copied ${app.name} URL`);
      setTimeout(() => {
        setCopiedId((current) => (current === app.id ? null : current));
      }, 1800);
    } catch {
      onNotify('Unable to copy URL to clipboard');
    }
  };

  const clearFilters = () => {
    setSelectedCategory('ALL');
    setSearchQuery('');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div className="space-y-6">
        <div>
          <p className="px-3 text-xs font-medium text-slate-400">Categories</p>
          <div className="mt-2 space-y-1">
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('ALL');
                setMobileMenuOpen(false);
              }}
              className={`flex h-10 w-full items-center justify-between rounded-lg px-3 text-sm transition-colors duration-150 ${
                selectedCategory === 'ALL'
                  ? 'bg-amber-500/15 font-medium text-amber-300'
                  : 'text-slate-300 hover:bg-white/[0.04] hover:text-slate-100'
              }`}
            >
              <span className="truncate">All Applications</span>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {apps.length}
              </span>
            </button>

            {categoryCounts.map(([category, count]) => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(category);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex h-10 w-full items-center justify-between rounded-lg px-3 text-sm transition-colors duration-150 ${
                    active
                      ? 'bg-amber-500/15 font-medium text-amber-300'
                      : 'text-slate-300 hover:bg-white/[0.04] hover:text-slate-100'
                  }`}
                >
                  <span className="truncate">{category}</span>
                  <span className="font-mono text-xs tabular-nums text-slate-400">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="border-t border-white/[0.08] pt-4">
        <div className="px-3">
          <p className="truncate text-sm font-medium text-slate-100">{user.fullName}</p>
          <p className="truncate text-xs text-slate-400">{user.email}</p>
        </div>

        <div className="mt-3 space-y-1">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenSchema();
            }}
            className="flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-sm text-slate-300 transition-colors duration-150 hover:bg-white/[0.04] hover:text-slate-100"
          >
            <Database className="h-4 w-4 text-slate-400" aria-hidden="true" />
            <span className="whitespace-nowrap">SQL Schema</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-sm text-slate-300 transition-colors duration-150 hover:bg-white/[0.04] hover:text-red-300"
          >
            <LogOut className="h-4 w-4 text-slate-400" aria-hidden="true" />
            <span className="whitespace-nowrap">Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0B0E14]/95 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single-line Brand wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle category menu"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.08] text-slate-300 lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <a
              href="#workspace"
              onClick={(e) => {
                e.preventDefault();
                clearFilters();
                setSortMode('recent');
              }}
              className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
            >
              CrowBar
            </a>
          </div>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Workspace navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400"
          >
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('ALL');
                setSortMode('recent');
              }}
              className={`transition-colors duration-150 hover:text-slate-100 whitespace-nowrap shrink-0 ${
                sortMode === 'recent' && selectedCategory === 'ALL'
                  ? 'text-slate-100 underline decoration-amber-500 underline-offset-8'
                  : ''
              }`}
            >
              All Apps
            </button>
            <button
              type="button"
              onClick={() => setSortMode('last-launched')}
              className={`transition-colors duration-150 hover:text-slate-100 whitespace-nowrap shrink-0 ${
                sortMode === 'last-launched'
                  ? 'text-slate-100 underline decoration-amber-500 underline-offset-8'
                  : ''
              }`}
            >
              Recently Launched
            </button>
            <button
              type="button"
              onClick={() => setSortMode('most-launched')}
              className={`transition-colors duration-150 hover:text-slate-100 whitespace-nowrap shrink-0 ${
                sortMode === 'most-launched'
                  ? 'text-slate-100 underline decoration-amber-500 underline-offset-8'
                  : ''
              }`}
            >
              Most Used
            </button>
            <button
              type="button"
              onClick={onOpenSchema}
              className="transition-colors duration-150 hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              SQL Schema
            </button>
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onAddApp}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-amber-500 px-4 text-xs font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-400 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Application</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 border-r border-white/[0.08] bg-[#141A23] p-5">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Workspace Shell */}
      <div className="flex flex-1">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-white/[0.08] bg-[#141A23]/60 p-5 lg:block">
          {sidebarContent}
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 px-6 py-8 lg:px-10">
          <div className="mx-auto max-w-6xl">
            {/* Workspace Heading & Search Toolbar */}
            <div className="flex flex-col gap-5 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">
                  {selectedCategory === 'ALL' ? 'Application Directory' : selectedCategory}
                </h1>
                <p className="mt-1 text-sm text-slate-400 tabular-nums">
                  {loading
                    ? 'Loading applications from AWS RDS...'
                    : `${filteredApps.length} of ${apps.length} ${
                        apps.length === 1 ? 'application' : 'applications'
                      }`}
                </p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative w-full sm:w-72">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search apps or URLs ( / )"
                    aria-label="Search applications"
                    className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#141A23] pl-10 pr-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:text-slate-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  aria-label="Sort applications"
                  className="h-10 rounded-lg border border-white/[0.1] bg-[#141A23] px-3 text-sm text-slate-200 focus:border-amber-500 focus:outline-none"
                >
                  <option value="recent">Recently Added</option>
                  <option value="most-launched">Most Launched</option>
                  <option value="last-launched">Recently Launched</option>
                  <option value="alphabetical">Name (A–Z)</option>
                </select>
              </div>
            </div>

            {/* Schema Missing State */}
            {schemaMissing && (
              <div className="mt-8 rounded-xl border border-amber-500/30 bg-[#141A23] p-8">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="max-w-xl">
                    <div className="flex items-center gap-2.5 text-amber-400">
                      <Database className="h-5 w-5" aria-hidden="true" />
                      <h2 className="text-lg font-semibold text-slate-100">
                        Initialize AWS RDS Database Tables
                      </h2>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">
                      The server connected to AWS RDS PostgreSQL, but the{' '}
                      <span className="font-mono text-amber-300">public.users</span> and{' '}
                      <span className="font-mono text-amber-300">public.applications</span> tables do not exist yet. Run{' '}
                      <span className="font-mono text-slate-100">rds/schema.sql</span> against your database, then click retry.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={onOpenSchema}
                      className="h-10 rounded-lg bg-amber-500 px-4 text-sm font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-400 whitespace-nowrap shrink-0"
                    >
                      View SQL Schema
                    </button>
                    <button
                      type="button"
                      onClick={onRetry}
                      className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.1] px-4 text-sm font-medium text-slate-200 transition-colors duration-150 hover:border-white/[0.2] whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Generic Fetch Error State */}
            {!schemaMissing && error && (
              <div
                role="alert"
                className="mt-8 flex flex-col gap-4 rounded-xl border border-red-500/30 bg-red-500/10 p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-red-200">Unable to load applications</p>
                    <p className="mt-0.5 text-sm text-red-200/80">{error}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-red-400/30 px-4 text-sm font-medium text-red-100 transition-colors hover:bg-red-500/20 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {/* Loading Skeletons */}
            {loading && !schemaMissing && (
              <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-52 animate-pulse rounded-xl border border-white/[0.06] bg-[#141A23] p-5"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-lg bg-white/[0.06]" />
                      <div className="h-4 w-36 rounded bg-white/[0.06]" />
                    </div>
                    <div className="mt-4 h-3 w-full rounded bg-white/[0.05]" />
                    <div className="mt-2 h-3 w-2/3 rounded bg-white/[0.05]" />
                    <div className="mt-8 h-9 w-28 rounded-lg bg-white/[0.06]" />
                  </div>
                ))}
              </div>
            )}

            {/* Empty State: No Apps Created Yet */}
            {!loading && !schemaMissing && !error && apps.length === 0 && (
              <div className="mt-10 rounded-xl border border-white/[0.08] bg-[#141A23] px-6 py-14 text-center">
                <h2 className="text-lg font-semibold text-slate-100">
                  Your launcher directory is empty
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
                  Add your web applications, internal dashboards, monitoring consoles, or team utilities to launch them in one click.
                </p>
                <button
                  type="button"
                  onClick={onAddApp}
                  className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-amber-500 px-5 text-sm font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-400 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add First Application</span>
                </button>
              </div>
            )}

            {/* Empty State: Filter / Search Returned Zero Matches */}
            {!loading &&
              !schemaMissing &&
              !error &&
              apps.length > 0 &&
              filteredApps.length === 0 && (
                <div className="mt-10 rounded-xl border border-white/[0.08] bg-[#141A23] px-6 py-12 text-center">
                  <h2 className="text-base font-semibold text-slate-100">
                    No applications match your current filter
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-400">
                    Try another search term or switch back to all categories.
                  </p>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-5 h-10 rounded-lg border border-white/[0.12] px-4 text-sm font-medium text-slate-200 transition-colors hover:border-white/[0.25] hover:text-white whitespace-nowrap"
                  >
                    Clear Filters
                  </button>
                </div>
              )}

            {/* Populated App Card Grid */}
            {!loading && !schemaMissing && filteredApps.length > 0 && (
              <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {filteredApps.map((app) => {
                  const host = extractHostname(app.url);
                  const safeHref = getSafeHref(app.url);
                  const isCopied = copiedId === app.id;

                  return (
                    <article
                      key={app.id}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#141A23] p-5 transition-colors duration-150 hover:border-white/[0.18]"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0B0E14] text-amber-400">
                              <AppIcon iconKey={app.iconKey} className="h-5 w-5" />
                            </div>
                            <h2 className="truncate font-display text-base font-semibold text-slate-100">
                              {app.name}
                            </h2>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onEditApp(app)}
                              aria-label={`Edit ${app.name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:bg-white/[0.06] hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteApp(app)}
                              aria-label={`Remove ${app.name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:bg-red-500/10 hover:text-red-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        <p className="min-h-[2.5rem] line-clamp-2 text-sm leading-relaxed text-slate-400">
                          {app.description || `Open ${app.name} directly in a new browser tab.`}
                        </p>

                        {/* Zero-pill inline unboxed metadata */}
                        <div className="flex items-center gap-2 truncate font-mono text-xs text-slate-400 tabular-nums">
                          <span className="text-slate-300">{app.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{host}</span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0">
                            {app.launchCount} {app.launchCount === 1 ? 'launch' : 'launches'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onLaunchApp(app)}
                          className="inline-flex h-10 items-center gap-2 rounded-lg bg-amber-500 px-4 text-xs font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-400 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                        >
                          <span>Launch</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>

                        <button
                          type="button"
                          onClick={() => handleCopyUrl(app)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 text-xs font-medium text-slate-300 transition-colors duration-150 hover:border-white/[0.18] hover:text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                              <span className="text-emerald-300">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copy URL</span>
                            </>
                          )}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
