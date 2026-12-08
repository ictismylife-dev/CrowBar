import { AlertCircle, Loader2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { AppIconKey, AppInputPayload, LauncherApp } from '../shared/types.ts';
import { AppIcon, ICON_OPTIONS } from './AppIcon.tsx';

const SUGGESTED_CATEGORIES = [
  'Engineering',
  'Analytics',
  'Operations',
  'Design',
  'Infrastructure',
  'Utilities',
];

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function AppEditorModal({
  open,
  editingApp,
  existingCategories,
  onClose,
  onSave,
}: {
  open: boolean;
  editingApp: LauncherApp | null;
  existingCategories: string[];
  onClose: () => void;
  onSave: (payload: AppInputPayload, existingId?: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('Engineering');
  const [description, setDescription] = useState('');
  const [iconKey, setIconKey] = useState<AppIconKey>('globe');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingApp) {
      setName(editingApp.name);
      setUrl(editingApp.url);
      setCategory(editingApp.category);
      setDescription(editingApp.description);
      setIconKey(editingApp.iconKey);
    } else {
      setName('');
      setUrl('https://');
      setCategory('Engineering');
      setDescription('');
      setIconKey('globe');
    }
    setError(null);
    setSaving(false);
  }, [open, editingApp]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const categoryChoices = Array.from(new Set([...SUGGESTED_CATEGORIES, ...existingCategories]));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    const trimmedCategory = category.trim();

    if (!trimmedName) {
      setError('Enter an application name.');
      return;
    }
    if (!isSafeHttpUrl(trimmedUrl)) {
      setError('Enter a valid URL starting with https:// or http://.');
      return;
    }
    if (!trimmedCategory) {
      setError('Specify a category for this application.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          name: trimmedName,
          url: trimmedUrl,
          category: trimmedCategory,
          description: description.trim(),
          iconKey,
        },
        editingApp?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save application.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-editor-title"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-white/[0.1] bg-[#141A23] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <h2 id="app-editor-title" className="text-lg font-semibold text-slate-100">
            {editingApp ? 'Edit Application' : 'Add Application'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close application editor"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.08] text-slate-400 transition-colors duration-150 hover:border-white/[0.16] hover:text-slate-100 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="app-name" className="block text-sm font-medium text-slate-200">
              Application Name
            </label>
            <input
              id="app-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder="Grafana Metrics"
              className="mt-1.5 h-11 w-full rounded-lg border border-white/[0.1] bg-[#0B0E14] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
              autoFocus
            />
          </div>

          <div>
            <label htmlFor="app-url" className="block text-sm font-medium text-slate-200">
              Launch URL
            </label>
            <input
              id="app-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              maxLength={500}
              placeholder="https://metrics.internal.company"
              className="mt-1.5 h-11 w-full rounded-lg border border-white/[0.1] bg-[#0B0E14] px-3.5 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="app-category" className="block text-sm font-medium text-slate-200">
              Category
            </label>
            <input
              id="app-category"
              type="text"
              list="crowbar-category-suggestions"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              maxLength={40}
              placeholder="Engineering"
              className="mt-1.5 h-11 w-full rounded-lg border border-white/[0.1] bg-[#0B0E14] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
            <datalist id="crowbar-category-suggestions">
              {categoryChoices.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-200">Icon</span>
            <div className="mt-1.5 grid grid-cols-5 gap-2">
              {ICON_OPTIONS.map((opt) => {
                const selected = iconKey === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setIconKey(opt.key)}
                    title={opt.label}
                    className={`flex h-11 items-center justify-center gap-1.5 rounded-lg border text-xs transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 ${
                      selected
                        ? 'border-amber-500 bg-amber-500/15 text-amber-400'
                        : 'border-white/[0.08] bg-[#0B0E14] text-slate-400 hover:border-white/[0.16] hover:text-slate-200'
                    }`}
                  >
                    <AppIcon iconKey={opt.key} className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="app-description" className="block text-sm font-medium text-slate-200">
              Notes <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="app-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={240}
              placeholder="Cluster telemetry dashboards and alerting rules."
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#0B0E14] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="h-10 rounded-lg border border-white/[0.1] px-4 text-sm font-medium text-slate-300 transition-colors duration-150 hover:border-white/[0.2] hover:text-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-amber-500 px-5 text-sm font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-400 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{editingApp ? 'Save Changes' : 'Add Application'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
