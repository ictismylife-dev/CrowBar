import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { neon } from './client';
import { SetupWizard } from './SetupWizard';

type User = {
  id: string;
  email: string;
};

type Workspace = {
  id: string;
  name: string;
};

type WorkspaceRole = 'owner' | 'editor' | 'viewer';

type ProjectStatus = 'planned' | 'active' | 'on_hold' | 'completed';

type Project = {
  id: string;
  name: string;
  status: ProjectStatus;
};

type DashboardCache = {
  workspace: Workspace;
  projects: Project[];
  savedAt: string;
};

const cacheKey = (userId: string) => `crowbar:dashboard:${userId}`;

const projectStatuses: ProjectStatus[] = ['planned', 'active', 'on_hold', 'completed'];

function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return value === 'owner' || value === 'editor' || value === 'viewer';
}

function isProjectStatus(value: unknown): value is ProjectStatus {
  return typeof value === 'string' && projectStatuses.some((status) => status === value);
}

function isProject(value: unknown): value is Project {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'id' in value &&
    typeof value.id === 'string' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'status' in value &&
    isProjectStatus(value.status)
  );
}

function readCache(userId: string): DashboardCache | null {
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    if (!('workspace' in value) || !('projects' in value) || !('savedAt' in value)) return null;
    const workspace = value.workspace;
    if (
      typeof workspace !== 'object' ||
      workspace === null ||
      !('id' in workspace) ||
      typeof workspace.id !== 'string' ||
      !('name' in workspace) ||
      typeof workspace.name !== 'string' ||
      !Array.isArray(value.projects) ||
      !value.projects.every(isProject) ||
      typeof value.savedAt !== 'string'
    ) return null;
    return {
      workspace: { id: workspace.id, name: workspace.name },
      projects: value.projects,
      savedAt: value.savedAt
    };
  } catch (cause) {
    console.warn('Unable to read the cached CrowBar dashboard.', cause);
    return null;
  }
}

function writeCache(userId: string, cache: DashboardCache): string | null {
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(cache));
    return null;
  } catch (cause) {
    return cause instanceof Error ? cause.message : 'Browser storage is unavailable.';
  }
}

function AuthPanel({ onAuthenticated }: { onAuthenticated: (user: User) => void }) {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!neon) return;
    setError('');
    setBusy(true);
    try {
      const result = mode === 'sign-up'
        ? await neon.auth.signUp.email({
            name: email.split('@')[0] || 'CrowBar user',
            email,
            password
          })
        : await neon.auth.signIn.email({ email, password });

      if (result.error) {
        setError(result.error.message || 'Authentication failed.');
        return;
      }

      const session = await neon.auth.getSession();
      const user = session.data?.user;
      if (!user?.id || !user.email) {
        setError(mode === 'sign-up'
          ? 'Your account was created. If email verification is enabled, verify your email, then sign in.'
          : 'Authentication succeeded, but no user session was returned. Please sign in again.');
        return;
      }
      onAuthenticated({ id: user.id, email: user.email });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <Brand />
        <p className="eyebrow">YOUR PROJECT WORKSPACE</p>
        <h1>{mode === 'sign-in' ? 'Welcome back' : 'Create your account'}</h1>
        <p className="muted">Bring your project tools together, one workspace at a time.</p>
        <form className="form-stack" onSubmit={submit}>
          <label>
            Email
            <input
              autoComplete="email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          <label>
            Password
            <input
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          {error && <p className="error-message" role="alert">{error}</p>}
          <button className="button button-primary button-wide" disabled={busy} type="submit">
            {busy ? 'Please wait…' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
          </button>
        </form>
        <p className="auth-switch">
          {mode === 'sign-in' ? 'New to CrowBar?' : 'Already have an account?'}{' '}
          <button
            className="text-button"
            onClick={() => {
              setError('');
              setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in');
            }}
            type="button"
          >
            {mode === 'sign-in' ? 'Create account' : 'Sign in'}
          </button>
        </p>
      </section>
    </main>
  );
}

function Brand() {
  return (
    <div className="brand">
      <img alt="" height="40" src={`${import.meta.env.BASE_URL}crowbar.svg`} width="40" />
      <span>CrowBar</span>
    </div>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<Workspace | null>(null);
  const [workspaceRole, setWorkspaceRole] = useState<WorkspaceRole | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [offlineSnapshot, setOfflineSnapshot] = useState<DashboardCache | null>(null);
  const [loading, setLoading] = useState(true);
  const [setupState, setSetupState] = useState<'checking' | 'required' | 'complete' | 'error'>('checking');
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [projectStatus, setProjectStatus] = useState<ProjectStatus>('planned');
  const [showWorkspaceForm, setShowWorkspaceForm] = useState(false);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [activeView, setActiveView] = useState<'projects' | 'apps'>('projects');
  const workspaceLoadId = useRef(0);

  const loadWorkspace = useCallback(async (workspace: Workspace, currentUser: User) => {
    if (!neon) return;
    const loadId = ++workspaceLoadId.current;
    setError('');
    setOfflineSnapshot(null);
    setActiveWorkspace(workspace);
    setWorkspaceRole(null);
    setProjects([]);
    try {
      const [projectsResult, membershipResult] = await Promise.all([
        neon
          .from('projects')
          .select('id,name,status')
          .eq('workspace_id', workspace.id)
          .order('name'),
        neon
          .from('workspace_members')
          .select('role')
          .eq('workspace_id', workspace.id)
      ]);
      if (projectsResult.error) throw new Error(projectsResult.error.message || 'Unable to load projects.');
      if (membershipResult.error) throw new Error(membershipResult.error.message || 'Unable to load workspace access.');
      if (loadId !== workspaceLoadId.current) return;

      const role = membershipResult.data?.[0]?.role;
      if (!isWorkspaceRole(role)) throw new Error('You do not have a valid role in this workspace.');
      const nextProjects = (projectsResult.data ?? []).filter(isProject);
      setWorkspaceRole(role);
      setProjects(nextProjects);
      const snapshot: DashboardCache = {
        workspace,
        projects: nextProjects,
        savedAt: new Date().toISOString()
      };
      const cacheError = writeCache(currentUser.id, snapshot);
      if (cacheError) setError(`Dashboard loaded, but the offline copy could not be saved: ${cacheError}`);
    } catch (cause) {
      if (loadId !== workspaceLoadId.current) return;
      const cached = readCache(currentUser.id);
      if (!navigator.onLine && cached?.workspace.id === workspace.id) {
        setProjects(cached.projects);
        setWorkspaceRole(null);
        setOfflineSnapshot(cached);
      } else {
        setProjects([]);
        setError(cause instanceof Error ? cause.message : 'Unable to load this workspace.');
      }
    }
  }, []);

  const loadDashboard = useCallback(async (currentUser: User, preferredWorkspaceId?: string) => {
    if (!neon) return;
    setLoading(true);
    setSetupState('checking');
    setError('');
    try {
      const setupResult = await neon.rpc('get_installation_status');
      if (setupResult.error) throw new Error(`Unable to check installation setup: ${setupResult.error.message}`);
      const status = setupResult.data?.[0];
      if (!status || typeof status.setup_complete !== 'boolean' || typeof status.is_platform_admin !== 'boolean') {
        throw new Error('Installation setup returned an invalid status. Check that all migrations have been applied.');
      }
      setIsPlatformAdmin(status.is_platform_admin);
      if (!status.setup_complete) {
        setSetupState('required');
        return;
      }
      setSetupState('complete');
      const result = await neon
        .from('workspaces')
        .select('id,name')
        .order('name');
      if (result.error) throw new Error(result.error.message);

      const rows = (result.data ?? []).filter(
        (workspace): workspace is Workspace =>
          typeof workspace.id === 'string' && typeof workspace.name === 'string'
      );
      setWorkspaces(rows);
      if (rows.length === 0) {
        setActiveWorkspace(null);
        setWorkspaceRole(null);
        setProjects([]);
        setShowWorkspaceForm(true);
        return;
      }
      const cached = readCache(currentUser.id);
      const selected = rows.find((workspace) => workspace.id === preferredWorkspaceId)
        ?? rows.find((workspace) => workspace.id === cached?.workspace.id) ?? rows[0];
      await loadWorkspace(selected, currentUser);
    } catch (cause) {
      const cached = readCache(currentUser.id);
      if (!navigator.onLine && cached) {
        setSetupState('complete');
        setWorkspaces([cached.workspace]);
        setActiveWorkspace(cached.workspace);
        setWorkspaceRole(null);
        setProjects(cached.projects);
        setOfflineSnapshot(cached);
      } else {
        setSetupState('error');
        setError(cause instanceof Error ? cause.message : 'Unable to load your workspaces.');
      }
    } finally {
      setLoading(false);
    }
  }, [loadWorkspace]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      if (!neon) {
        setLoading(false);
        return;
      }
      try {
        const result = await neon.auth.getSession();
        if (!active) return;
        if (result.error) {
          setError(result.error.message || 'Unable to load this workspace.');
        } else if (result.data?.user?.id && result.data.user.email) {
          const currentUser = { id: result.data.user.id, email: result.data.user.email };
          setUser(currentUser);
          await loadDashboard(currentUser);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Unable to restore your session.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => {
      active = false;
    };
  }, [loadDashboard]);

  async function signOut() {
    if (!neon || !user) return;
    setError('');
    workspaceLoadId.current += 1;
    try {
      const result = await neon.auth.signOut();
      if (result.error) {
        setError(result.error.message || 'Unable to sign out.');
        return;
      }
      localStorage.removeItem(cacheKey(user.id));
      setUser(null);
      setWorkspaces([]);
      setActiveWorkspace(null);
      setWorkspaceRole(null);
      setProjects([]);
      setOfflineSnapshot(null);
      setSetupState('checking');
      setIsPlatformAdmin(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to sign out.');
    }
  }

  async function createWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!neon || !user) return;
    setBusy(true);
    setError('');
    try {
      const result = await neon.rpc('create_workspace', { workspace_name: workspaceName.trim() });
      if (result.error) throw new Error(result.error.message);
      const workspaceId = typeof result.data === 'string' ? result.data : '';
      if (!workspaceId) throw new Error('Workspace creation returned no workspace ID.');
      const workspace = { id: workspaceId, name: workspaceName.trim() };
      setWorkspaces((current) => [...current, workspace]);
      setShowWorkspaceForm(false);
      setWorkspaceName('');
      await loadWorkspace(workspace, user);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create the workspace.');
    } finally {
      setBusy(false);
    }
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!neon || !user || !activeWorkspace || offlineSnapshot) return;
    setBusy(true);
    setError('');
    try {
      const result = await neon
        .from('projects')
        .insert({ workspace_id: activeWorkspace.id, name: projectName.trim(), status: projectStatus })
        .select('id,name,status')
        .single();
      if (result.error) throw new Error(result.error.message);
      if (!result.data || typeof result.data.id !== 'string' || !isProjectStatus(result.data.status)) {
        throw new Error('Project creation returned an invalid project record.');
      }
      if (typeof result.data.name !== 'string') {
        throw new Error('Project creation returned an invalid project name.');
      }
      const nextProjects = [...projects, {
        id: result.data.id,
        name: result.data.name,
        status: result.data.status
      }].sort((a, b) => a.name.localeCompare(b.name));
      setProjects(nextProjects);
      const cacheError = writeCache(user.id, {
        workspace: activeWorkspace,
        projects: nextProjects,
        savedAt: new Date().toISOString()
      });
      if (cacheError) setError(`Project created, but the offline copy could not be updated: ${cacheError}`);
      setProjectName('');
      setShowProjectForm(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create the project.');
    } finally {
      setBusy(false);
    }
  }

  if (!neon) {
    return (
      <main className="auth-page">
        <section className="auth-card setup-card">
          <Brand />
          <p className="eyebrow">SETUP REQUIRED</p>
          <h1>Connect CrowBar to Neon</h1>
          <p className="muted">
            First, an operator must enable Neon Auth and the Data API, apply both database migrations, and configure
            <code> VITE_NEON_AUTH_URL</code> and <code>VITE_NEON_DATA_API_URL</code> for this deployment.
            These are public service URLs, not database credentials. Restart or redeploy CrowBar after configuring them.
          </p>
          <p>Then sign in to authorize the platform administrator and set up the first workspace. See the README for operator instructions.</p>
        </section>
      </main>
    );
  }

  if (loading) {
    return <main className="loading-screen"><span className="loader" />Loading CrowBar…</main>;
  }

  if (!user) {
    return (
      <>
        {error && <div className="global-error" role="alert">{error}</div>}
        <AuthPanel onAuthenticated={(currentUser) => {
          setUser(currentUser);
          void loadDashboard(currentUser);
        }} />
      </>
    );
  }

  if (setupState === 'error') {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <Brand />
          <h1>Unable to check setup</h1>
          <p className="error-message" role="alert">{error}</p>
          <p className="muted">Check the Neon connection and confirm both migrations have been applied.</p>
          <button className="button button-primary" onClick={() => void loadDashboard(user)} type="button">Try again</button>{' '}
          <button className="text-button" onClick={() => void signOut()} type="button">Sign out</button>
        </section>
      </main>
    );
  }

  if (setupState === 'required') {
    return <SetupWizard email={user.email} externalError={error} isAdmin={isPlatformAdmin} onRefresh={(workspaceId) => void loadDashboard(user, workspaceId)} onSignOut={() => void signOut()} userId={user.id} />;
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <div className="workspace-label">WORKSPACE</div>
        {workspaces.length > 1 && (
          <select
            aria-label="Select workspace"
            className="workspace-select"
            onChange={(event) => {
              const next = workspaces.find((workspace) => workspace.id === event.target.value);
              if (next) void loadWorkspace(next, user);
            }}
            value={activeWorkspace?.id ?? ''}
          >
            {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
          </select>
        )}
        {activeWorkspace && workspaces.length <= 1 && <div className="workspace-name">{activeWorkspace.name}</div>}
        <nav aria-label="Main navigation" className="main-nav">
          <button className={activeView === 'projects' ? 'nav-item selected' : 'nav-item'} onClick={() => setActiveView('projects')} type="button">
            <span className="nav-icon">▦</span> Dashboard
          </button>
          <button className={activeView === 'apps' ? 'nav-item selected' : 'nav-item'} onClick={() => setActiveView('apps')} type="button">
            <span className="nav-icon">⌘</span> Apps
          </button>
        </nav>
        <div className="sidebar-bottom">
          <span className="user-avatar">{user.email.slice(0, 1).toUpperCase()}</span>
          <span className="user-email">{user.email}</span>
          <button aria-label="Sign out" className="icon-button" onClick={() => void signOut()} title="Sign out" type="button">↗</button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand"><Brand /></div>
          <div className="breadcrumb">Workspace <span>/</span> {activeView === 'projects' ? 'Dashboard' : 'Apps'}</div>
          <div className="topbar-actions">
            {offlineSnapshot && <span className="offline-pill">Offline snapshot</span>}
            <button className="icon-button mobile-signout" onClick={() => void signOut()} type="button">Sign out</button>
          </div>
        </header>

        {workspaces.length > 1 && (
          <div className="mobile-workspace">
            <label htmlFor="mobile-workspace">Workspace</label>
            <select id="mobile-workspace" onChange={(event) => {
              const next = workspaces.find((workspace) => workspace.id === event.target.value);
              if (next) void loadWorkspace(next, user);
            }} value={activeWorkspace?.id ?? ''}>
              {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
            </select>
          </div>
        )}
        {error && <div className="inline-error" role="alert">{error}</div>}
        {offlineSnapshot && (
          <div className="offline-notice" role="status">
            Showing saved, read-only data from {new Date(offlineSnapshot.savedAt).toLocaleString()}.
          </div>
        )}

        {activeView === 'projects' ? (
          <section className="page-section">
            <div className="page-heading">
              <div>
                <p className="eyebrow">OVERVIEW</p>
                <h1>Dashboard</h1>
                <p className="muted">Your projects and tools, together in {activeWorkspace?.name ?? 'your workspace'}.</p>
              </div>
              {activeWorkspace && !offlineSnapshot && (workspaceRole === 'owner' || workspaceRole === 'editor') && (
                <button className="button button-primary" onClick={() => setShowProjectForm(true)} type="button">
                  <span aria-hidden="true">+</span> New project
                </button>
              )}
            </div>

            <div className="dashboard-section-heading"><h2>Projects</h2><button className="text-button" onClick={() => setActiveView('apps')} type="button">Explore apps →</button></div>
            {showWorkspaceForm ? (
              <form className="create-card" onSubmit={createWorkspace}>
                <div>
                  <h2>Create your workspace</h2>
                  <p className="muted">You will be its owner. Invitations can be added later.</p>
                </div>
                <label>
                  Workspace name
                  <input autoFocus maxLength={80} onChange={(event) => setWorkspaceName(event.target.value)} required value={workspaceName} />
                </label>
                <button className="button button-primary" disabled={busy || !workspaceName.trim()} type="submit">
                  {busy ? 'Creating…' : 'Create workspace'}
                </button>
              </form>
            ) : !activeWorkspace ? (
              <div className="empty-state">
                <div className="empty-icon">⌂</div>
                <h2>Start with a workspace</h2>
                <p>Create a workspace to keep projects and tools together.</p>
                <button className="button button-primary" onClick={() => setShowWorkspaceForm(true)} type="button">Create workspace</button>
              </div>
            ) : projects.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">▦</div>
                <h2>No projects yet</h2>
                <p>Create the first project to start organizing this workspace.</p>
                {!offlineSnapshot && (workspaceRole === 'owner' || workspaceRole === 'editor') && <button className="button button-primary" onClick={() => setShowProjectForm(true)} type="button">Create project</button>}
              </div>
            ) : (
              <div className="project-grid">
                {projects.map((project) => (
                  <article className="project-card" key={project.id}>
                    <div className="project-card-top">
                      <div className="project-mark">{project.name.slice(0, 1).toUpperCase()}</div>
                      <span className={`status-badge status-${project.status}`}>{project.status.replace('_', ' ')}</span>
                    </div>
                    <h2>{project.name}</h2>
                    <p className="project-subtitle">Project workspace</p>
                  </article>
                ))}
              </div>
            )}

            {showProjectForm && (
              <div className="modal-backdrop" onMouseDown={(event) => {
                if (event.target === event.currentTarget) setShowProjectForm(false);
              }}>
                <form aria-labelledby="new-project-title" className="dialog-card form-stack" onSubmit={createProject}>
                  <div className="dialog-heading">
                    <div>
                      <p className="eyebrow">PROJECT</p>
                      <h2 id="new-project-title">Create a project</h2>
                    </div>
                    <button aria-label="Close dialog" className="icon-button" onClick={() => setShowProjectForm(false)} type="button">×</button>
                  </div>
                  <label>
                    Project name
                    <input autoFocus maxLength={120} onChange={(event) => setProjectName(event.target.value)} required value={projectName} />
                  </label>
                  <label>
                    Status
                    <select onChange={(event) => setProjectStatus(event.target.value as ProjectStatus)} value={projectStatus}>
                      {projectStatuses.map((status) => <option key={status} value={status}>{status.replace('_', ' ')}</option>)}
                    </select>
                  </label>
                  <div className="dialog-actions">
                    <button className="button button-quiet" onClick={() => setShowProjectForm(false)} type="button">Cancel</button>
                    <button className="button button-primary" disabled={busy || !projectName.trim()} type="submit">
                      {busy ? 'Creating…' : 'Create project'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </section>
        ) : (
          <section className="page-section">
            <div className="page-heading">
              <div>
                <p className="eyebrow">YOUR TOOLKIT</p>
                <h1>Apps</h1>
                <p className="muted">Focused tools that work together around your projects.</p>
              </div>
            </div>
            <article className="app-card">
              <div className="app-card-icon allocat-icon">A</div>
              <div className="app-card-copy">
                <div className="app-title-line"><h2>AlloCat</h2><span className="planned-pill">Future module</span></div>
                <p>Resource and capacity planning for people, projects, allocations, and leave.</p>
              </div>
              <span className="app-arrow" aria-hidden="true">→</span>
            </article>
          </section>
        )}
      </main>

      <nav aria-label="Mobile navigation" className="mobile-nav">
        <button className={activeView === 'projects' ? 'mobile-nav-item selected' : 'mobile-nav-item'} onClick={() => setActiveView('projects')} type="button"><span>▦</span>Dashboard</button>
        <button className={activeView === 'apps' ? 'mobile-nav-item selected' : 'mobile-nav-item'} onClick={() => setActiveView('apps')} type="button"><span>⌘</span>Apps</button>
      </nav>
    </div>
  );
}

export default App;
