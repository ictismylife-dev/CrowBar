import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppEditorModal } from './components/AppEditorModal.tsx';
import { AuthView } from './components/AuthView.tsx';
import { DeleteConfirmModal } from './components/DeleteConfirmModal.tsx';
import { LauncherWorkspace } from './components/LauncherWorkspace.tsx';
import { SchemaModal } from './components/SchemaModal.tsx';
import {
  ApiError,
  createApp,
  deleteApp,
  fetchApps,
  getConfigStatus,
  logoutAccount,
  recordAppLaunch,
  refreshAuthSession,
  updateApp,
  type AuthResponse,
  type ConfigStatusResponse,
} from './lib/api.ts';
import type { AppInputPayload, AuthUser, LauncherApp } from './shared/types.ts';

interface SessionState {
  user: AuthUser;
  accessToken: string;
  refreshToken: string | null;
}

export default function App() {
  const [configStatus, setConfigStatus] = useState<ConfigStatusResponse | null>(null);
  // Keep auth tokens strictly in React memory (never localStorage/sessionStorage)
  const [session, setSession] = useState<SessionState | null>(null);
  const sessionRef = useRef<SessionState | null>(null);
  sessionRef.current = session;

  const [apps, setApps] = useState<LauncherApp[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [appsError, setAppsError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<LauncherApp | null>(null);
  const [deletingApp, setDeletingApp] = useState<LauncherApp | null>(null);
  const [schemaModalOpen, setSchemaModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }, []);

  const refreshConfigStatus = useCallback(() => {
    getConfigStatus()
      .then((res) => setConfigStatus(res))
      .catch(() => setConfigStatus(null));
  }, []);

  useEffect(() => {
    refreshConfigStatus();
  }, [refreshConfigStatus]);

  const withFreshToken = useCallback(
    async <T,>(operation: (token: string) => Promise<T>): Promise<T> => {
      const current = sessionRef.current;
      if (!current) {
        throw new ApiError('Not authenticated.', 401);
      }

      try {
        return await operation(current.accessToken);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401 && current.refreshToken) {
          const refreshed = await refreshAuthSession(current.refreshToken);
          if (refreshed.accessToken) {
            const nextSession: SessionState = {
              user: refreshed.user,
              accessToken: refreshed.accessToken,
              refreshToken: refreshed.refreshToken ?? current.refreshToken,
            };
            setSession(nextSession);
            sessionRef.current = nextSession;
            return await operation(refreshed.accessToken);
          }
        }
        if (err instanceof ApiError && err.status === 401) {
          setSession(null);
          setApps([]);
        }
        throw err;
      }
    },
    []
  );

  const loadApplications = useCallback(async () => {
    if (!sessionRef.current) return;
    setAppsLoading(true);
    setAppsError(null);
    setSchemaMissing(false);
    try {
      const data = await withFreshToken((token) => fetchApps(token));
      setApps(data.apps);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SCHEMA_MISSING') {
        setSchemaMissing(true);
      } else {
        setAppsError(err instanceof Error ? err.message : 'Unable to load applications.');
      }
    } finally {
      setAppsLoading(false);
    }
  }, [withFreshToken]);

  useEffect(() => {
    if (session) {
      void loadApplications();
    }
  }, [session?.user.id, loadApplications]);

  const handleAuthenticated = (auth: AuthResponse) => {
    if (!auth.accessToken) return;
    setSession({
      user: auth.user,
      accessToken: auth.accessToken,
      refreshToken: auth.refreshToken,
    });
    showToast(`Signed in as ${auth.user.fullName}`);
  };

  const handleLogout = async () => {
    const token = sessionRef.current?.accessToken ?? null;
    setSession(null);
    setApps([]);
    setAppsError(null);
    setSchemaMissing(false);
    try {
      await logoutAccount(token);
    } catch {
      // Session already cleared locally
    }
    showToast('Signed out');
  };

  const handleSaveApp = async (payload: AppInputPayload, existingId?: string) => {
    if (existingId) {
      const { app } = await withFreshToken((token) => updateApp(token, existingId, payload));
      setApps((prev) => prev.map((item) => (item.id === existingId ? app : item)));
      showToast(`Updated ${app.name}`);
    } else {
      const { app } = await withFreshToken((token) => createApp(token, payload));
      setApps((prev) => [app, ...prev]);
      showToast(`Added ${app.name}`);
    }
  };

  const handleDeleteApp = async (id: string) => {
    const target = apps.find((item) => item.id === id);
    await withFreshToken((token) => deleteApp(token, id));
    setApps((prev) => prev.filter((item) => item.id !== id));
    showToast(target ? `Removed ${target.name}` : 'Application removed');
  };

  const handleLaunchApp = async (app: LauncherApp) => {
    // Optimistically update launch count in UI while persisting in Supabase
    const optimisticTime = new Date().toISOString();
    setApps((prev) =>
      prev.map((item) =>
        item.id === app.id
          ? {
              ...item,
              launchCount: item.launchCount + 1,
              lastLaunchedAt: optimisticTime,
            }
          : item
      )
    );

    try {
      const { app: updated } = await withFreshToken((token) => recordAppLaunch(token, app.id));
      setApps((prev) => prev.map((item) => (item.id === app.id ? updated : item)));
    } catch {
      // Keep UI responsive even if launch metric call fails
    }
  };

  const existingCategories = useMemo(
    () => Array.from(new Set(apps.map((a) => a.category))).sort(),
    [apps]
  );

  return (
    <>
      {session ? (
        <LauncherWorkspace
          user={session.user}
          apps={apps}
          loading={appsLoading}
          error={appsError}
          schemaMissing={schemaMissing}
          onRetry={loadApplications}
          onAddApp={() => {
            setEditingApp(null);
            setEditorOpen(true);
          }}
          onEditApp={(app) => {
            setEditingApp(app);
            setEditorOpen(true);
          }}
          onDeleteApp={(app) => setDeletingApp(app)}
          onLaunchApp={handleLaunchApp}
          onOpenSchema={() => setSchemaModalOpen(true)}
          onLogout={handleLogout}
          onNotify={showToast}
        />
      ) : (
        <AuthView
          configStatus={configStatus}
          onConfigRefresh={refreshConfigStatus}
          onAuthenticated={handleAuthenticated}
          onOpenSchema={() => setSchemaModalOpen(true)}
        />
      )}

      <AppEditorModal
        open={editorOpen}
        editingApp={editingApp}
        existingCategories={existingCategories}
        onClose={() => setEditorOpen(false)}
        onSave={handleSaveApp}
      />

      <DeleteConfirmModal
        app={deletingApp}
        onClose={() => setDeletingApp(null)}
        onConfirm={handleDeleteApp}
      />

      <SchemaModal open={schemaModalOpen} onClose={() => setSchemaModalOpen(false)} />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-lg border border-white/[0.12] bg-[#141A23] px-4 py-2.5 text-sm font-medium text-slate-100 shadow-xl"
        >
          {toastMessage}
        </div>
      )}
    </>
  );
}
