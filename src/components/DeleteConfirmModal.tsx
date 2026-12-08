import { Loader2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { LauncherApp } from '../shared/types.ts';

export function DeleteConfirmModal({
  app,
  onClose,
  onConfirm,
}: {
  app: LauncherApp | null;
  onClose: () => void;
  onConfirm: (id: string) => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!app) return;
    setDeleting(false);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [app, deleting, onClose]);

  if (!app) return null;

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirm(app.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
      onClick={() => !deleting && onClose()}
    >
      <div
        className="w-full max-w-md rounded-xl border border-white/[0.1] bg-[#141A23] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-400">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 id="delete-modal-title" className="text-base font-semibold text-slate-100">
              Remove {app.name}?
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              This removes the launcher card and its launch count from your Supabase directory.
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="h-10 rounded-lg border border-white/[0.1] px-4 text-sm font-medium text-slate-300 transition-colors duration-150 hover:border-white/[0.2] hover:text-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={deleting}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-red-500 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {deleting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>Remove App</span>
          </button>
        </div>
      </div>
    </div>
  );
}
