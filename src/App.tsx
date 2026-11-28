import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Badge, Button, Card, Dialog, DialogBody, DialogSurface, DialogTitle, Input, Select } from '@fluentui/react-components';
import { AddRegular, AppsRegular, HomeRegular, SettingsRegular, SignOutRegular } from '@fluentui/react-icons';
import { neon } from './client';
import { ConnectionWizard } from './ConnectionWizard';
import { SetupWizard } from './SetupWizard';
import { PlatformConsole } from './PlatformConsole';
import { WorkspaceInvitations, WorkspaceMembers } from './WorkspaceAccess';
import { WorkspaceApps, WorkspaceDashboardApps } from './WorkspaceApps';
import { WorkspaceSettings } from './WorkspaceSettings';
import { WorkspaceDirectory } from './WorkspaceDirectory';
import { WorkspaceTransferPanel } from './WorkspaceTransfer';

type User = {
  id: string;
  email: string;
};

type LoginTarget = 'user' | 'admin';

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

function AuthPanel({ onAuthenticated, onChangeConnection }: { onAuthenticated: (user: User, target: LoginTarget) => void; onChangeConnection: () => void }) {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [target, setTarget] = useState<LoginTarget>('user');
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
      onAuthenticated({ id: user.id, email: user.email }, target);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page auth-landing">
      <div className="auth-intro">
        <Brand />
        <div>
          <p className="auth-intro-label">A HOME FOR PROJECT WORK</p>
          <h2>Make room for better project decisions.</h2>
          <p>Bring your projects, people and planning tools together in one workspace.</p>
          <div className="auth-intro-divider" />
          <span>One workspace. A growing toolkit.</span>
        </div>
      </div>
      <section className="auth-card">
        <Brand />
        <div className="login-choice" role="group" aria-label="Sign-in destination">
          {(['user', 'admin'] as const).map((choice) => (
            <Button appearance={target === choice ? 'secondary' : 'subtle'} aria-pressed={target === choice} className={target === choice ? 'selected' : ''} key={choice} onClick={() => { setTarget(choice); setMode('sign-in'); setError(''); }} type="button">
              {choice === 'user' ? 'Workspace user' : 'Platform admin'}
            </Button>
          ))}
        </div>
        <p className="eyebrow">{target === 'admin' ? 'PLATFORM MAINTENANCE' : 'YOUR PROJECT WORKSPACE'}</p>
        <h1>{target === 'admin' ? 'Admin sign in' : mode === 'sign-in' ? 'Welcome back' : 'Create your account'}</h1>
        <p className="muted">{target === 'admin' ? 'Sign in with an authorized platform administrator account.' : 'Bring your project tools together, one workspace at a time.'}</p>
        <form className="form-stack" onSubmit={submit}>
          <label>
            Email
            <Input
              autoComplete="email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          <label>
            Password
            <Input
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          {error && <p className="error-message" role="alert">{error}</p>}
          <Button appearance="primary" className="button-wide" disabled={busy} type="submit">
            {busy ? 'Please wait…' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
          </Button>
        </form>
        {target === 'user' && <p className="auth-switch">
          {mode === 'sign-in' ? 'New to CrowBar?' : 'Already have an account?'}{' '}
          <Button appearance="subtle"
            className="text-button"
            onClick={() => {
              setError('');
              setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in');
            }}
            type="button"
          >
            {mode === 'sign-in' ? 'Create account' : 'Sign in'}
          </Button>
        </p>}
        <p className="auth-switch"><Button appearance="subtle" onClick={onChangeConnection} type="button">Change connection</Button></p>
      </section>
    </main>
  );
}

function Brand() {
  return (
    <div className="brand">
      <img alt="" height="40" src={`${import.meta.env.BASE_URL}crowbar-192.png`} width="40" />
      <span>CrowBar</span>
    </div>
  );
}

function App({ settingsSlot }: { settingsSlot: HTMLElement | null }) {
  const [user, setUser] = useState<User | null>(null);
  const [loginTarget, setLoginTarget] = useState<LoginTarget | null>(null);
  const [showConnectionSetup, setShowConnectionSetup] = useState(false);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<Workspace | null>(null);
  const [workspaceRole, setWorkspaceRole] = useState<WorkspaceRole | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [setupState, setSetupState] = useState<'checking' | 'required' | 'complete' | 'error'>('checking');
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [isMaintenanceAdmin, setIsMaintenanceAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [projectStatus, setProjectStatus] = useState<ProjectStatus>('planned');
  const [showWorkspaceForm, setShowWorkspaceForm] = useState(false);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [activeView, setActiveView] = useState<'projects' | 'apps' | 'settings'>('projects');
  const [openedAppId, setOpenedAppId] = useState<string | null>(null);
  const [toolToolbarSlot, setToolToolbarSlot] = useState<HTMLDivElement | null>(null);
  const [directoryVersion, setDirectoryVersion] = useState(0);
  const workspaceLoadId = useRef(0);
  const activeWorkspaceId = useRef<string | null>(null);
  const projectTrigger = useRef<HTMLButtonElement | null>(null);
  const newProjectButton = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!showProjectForm && projectTrigger.current) {
      const target = projectTrigger.current.isConnected ? projectTrigger.current : newProjectButton.current;
      projectTrigger.current = null;
      target?.focus();
    }
  }, [showProjectForm]);

  function openProjectForm(event: MouseEvent<HTMLButtonElement>) {
    projectTrigger.current = event.currentTarget;
    setShowProjectForm(true);
  }

  function openWorkspaceForm() {
    setError('');
    setWorkspaceName('');
    setActiveView('projects');
    setShowWorkspaceForm(true);
  }

  function openAppShop() {
    setOpenedAppId(null);
    setActiveView('apps');
  }

  function openWorkspaceApp(appId: string) {
    setOpenedAppId(appId);
    setActiveView('apps');
  }

  function selectWorkspace(id: string) {
    const next = workspaces.find((workspace) => workspace.id === id);
    if (!next) return;
    setShowWorkspaceForm(false);
    setWorkspaceName('');
    void loadWorkspace(next);
  }

  const loadWorkspace = useCallback(async (workspace: Workspace) => {
    if (!neon) return;
    const loadId = ++workspaceLoadId.current;
    activeWorkspaceId.current = workspace.id;
    setOpenedAppId(null);
    setError('');
    setActiveWorkspace(workspace);
    setWorkspaceRole(null);
    setProjects([]);
    try {
      const [projectsResult, membershipResult] = await Promise.all([
        neon
          .from('projects')
          .select('id,name,status')
          .eq('workspace_id', workspace.id)
          .is('archived_at', null)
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
    } catch (cause) {
      if (loadId !== workspaceLoadId.current) return;
      setProjects([]);
      setError(cause instanceof Error ? cause.message : 'Unable to load this workspace.');
    }
  }, []);

  async function refreshAfterImport(workspaceId: string) {
    if (!neon || activeWorkspaceId.current !== workspaceId) return;
    const loadId = workspaceLoadId.current;
    setDirectoryVersion((version) => version + 1);
    try {
      const result = await neon.from('projects').select('id,name,status')
        .eq('workspace_id', workspaceId).is('archived_at', null).order('name');
      if (result.error) throw new Error(result.error.message);
      if (!Array.isArray(result.data) || !result.data.every(isProject)) throw new Error('The refreshed projects returned invalid data.');
      if (loadId === workspaceLoadId.current && activeWorkspaceId.current === workspaceId) setProjects(result.data);
    } catch (cause) {
      if (loadId === workspaceLoadId.current && activeWorkspaceId.current === workspaceId) {
        setError(cause instanceof Error ? `Import succeeded, but projects could not be refreshed: ${cause.message}` : 'Import succeeded, but projects could not be refreshed.');
      }
    }
  }

  const loadDashboard = useCallback(async (target: LoginTarget | null = null, preferredWorkspaceId?: string) => {
    if (!neon) return;
    setLoading(true);
    setSetupState('checking');
    setError('');
    try {
      const setupResult = await neon.rpc('get_installation_status');
      if (setupResult.error) throw new Error(`Unable to check installation setup: ${setupResult.error.message}`);
      const status = setupResult.data?.[0];
      if (!status || typeof status.setup_complete !== 'boolean' || typeof status.is_platform_admin !== 'boolean' || typeof status.is_maintenance_admin !== 'boolean') {
        throw new Error('Installation setup returned an invalid status. Check that all migrations have been applied.');
      }
      setIsPlatformAdmin(status.is_platform_admin);
      setIsMaintenanceAdmin(status.is_maintenance_admin);
      if (!status.setup_complete) {
        setSetupState('required');
        return;
      }
      setSetupState('complete');
      if (status.is_maintenance_admin || target === 'admin') {
        setWorkspaces([]);
        activeWorkspaceId.current = null;
        setActiveWorkspace(null);
        setWorkspaceRole(null);
        setProjects([]);
        return;
      }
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
        activeWorkspaceId.current = null;
        setActiveWorkspace(null);
        setWorkspaceRole(null);
        setProjects([]);
        setShowWorkspaceForm(true);
        return;
      }
      setShowWorkspaceForm(false);
      await loadWorkspace(rows.find((workspace) => workspace.id === preferredWorkspaceId) ?? rows[0]);
    } catch (cause) {
      setSetupState('error');
      setError(cause instanceof Error ? cause.message : 'Unable to load your workspaces.');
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
          await loadDashboard();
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
      setUser(null);
      setLoginTarget(null);
      setWorkspaces([]);
      activeWorkspaceId.current = null;
      setActiveWorkspace(null);
      setWorkspaceRole(null);
      setProjects([]);
      setSetupState('checking');
      setIsPlatformAdmin(false);
      setIsMaintenanceAdmin(false);
      setActiveView('projects');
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
      await loadWorkspace(workspace);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create the workspace.');
    } finally {
      setBusy(false);
    }
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!neon || !user || !activeWorkspace) return;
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
      setProjectName('');
      setShowProjectForm(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create the project.');
    } finally {
      setBusy(false);
    }
  }

  if (!neon || showConnectionSetup) return <ConnectionWizard onCancel={neon ? () => setShowConnectionSetup(false) : undefined} />;

  if (loading) {
    return <main className="loading-screen"><span className="loader" />Loading CrowBar…</main>;
  }

  if (!user) {
    return (
      <>
        {error && <div className="global-error" role="alert">{error}</div>}
        <AuthPanel onChangeConnection={() => setShowConnectionSetup(true)} onAuthenticated={(currentUser, target) => {
          setUser(currentUser);
          setLoginTarget(target);
          void loadDashboard(target);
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
          <p className="muted">Check the Neon connection and confirm all migrations have been applied.</p>
          <Button appearance="primary" onClick={() => void loadDashboard(loginTarget)} type="button">Try again</Button>{' '}
          <Button appearance="subtle" onClick={() => void signOut()} type="button">Sign out</Button>{' '}
          <Button appearance="subtle" onClick={() => setShowConnectionSetup(true)} type="button">Change connection</Button>
        </section>
      </main>
    );
  }

  if (setupState === 'required') {
    return <SetupWizard email={user.email} externalError={error} isAdmin={isPlatformAdmin || isMaintenanceAdmin} isMaintenanceAdmin={isMaintenanceAdmin} onRefresh={() => void loadDashboard(loginTarget)} onSignOut={() => void signOut()} userId={user.id} />;
  }

  if (loginTarget === 'admin' && !isMaintenanceAdmin) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <Brand />
          <h1>Administrator access required</h1>
          <p className="muted">This account is not a platform administrator. Sign out and choose Workspace user to access your workspace.</p>
          {error && <p className="error-message" role="alert">{error}</p>}
          <Button appearance="primary" onClick={() => void signOut()} type="button">Sign out</Button>
        </section>
      </main>
    );
  }

  if (isMaintenanceAdmin) {
    return <PlatformConsole email={user.email} onChangeConnection={() => setShowConnectionSetup(true)} onSignOut={() => void signOut()} userId={user.id} />;
  }

  return (
    <div className="app-shell">
      {settingsSlot && createPortal(
        <Button appearance="subtle" aria-label="Settings" aria-pressed={activeView === 'settings'} className="settings-button" icon={<SettingsRegular />} onClick={() => setActiveView('settings')} title="Settings" type="button">
          <span className="settings-label">Settings</span>
        </Button>,
        settingsSlot
      )}
      <aside className="sidebar">
        <Brand />
        <div className="workspace-label">WORKSPACE</div>
        {workspaces.length > 1 && (
          <Select
            aria-label="Select workspace"
            className="workspace-select"
            disabled={busy}
            onChange={(event) => selectWorkspace(event.target.value)}
            value={activeWorkspace?.id ?? ''}
          >
            {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
          </Select>
        )}
        {activeWorkspace && workspaces.length <= 1 && <div className="workspace-name">{activeWorkspace.name}</div>}
        {workspaceRole && <div className="workspace-role">{workspaceRole === 'viewer' ? 'Read-only access' : `${workspaceRole[0].toUpperCase()}${workspaceRole.slice(1)} access`}</div>}
        {activeWorkspace && <Button appearance="subtle" className="workspace-create" disabled={busy} icon={<AddRegular />} onClick={openWorkspaceForm} type="button">New workspace</Button>}
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="Main navigation" className="main-nav">
          <Button appearance="subtle" aria-current={activeView === 'projects' ? 'page' : undefined} className={activeView === 'projects' ? 'nav-item selected' : 'nav-item'} icon={<HomeRegular />} onClick={() => setActiveView('projects')} type="button">Dashboard</Button>
        </nav>
        <nav aria-label="AppShop navigation" className="main-nav appshop-nav">
          <Button appearance="subtle" aria-current={activeView === 'apps' ? 'page' : undefined} className={activeView === 'apps' ? 'nav-item selected' : 'nav-item'} icon={<AppsRegular />} onClick={openAppShop} type="button">AppShop</Button>
        </nav>
        <div className="sidebar-bottom">
          <span className="user-avatar">{user.email.slice(0, 1).toUpperCase()}</span>
          <span className="user-identity"><strong>Signed in</strong><span className="user-email">{user.email}</span></span>
          <Button appearance="subtle" aria-label="Sign out" icon={<SignOutRegular />} onClick={() => void signOut()} title="Sign out" type="button" />
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand"><Brand /></div>
          <div className="breadcrumb">Workspace <span>/</span> {activeView === 'projects' ? 'Dashboard' : activeView === 'apps' ? 'AppShop' : 'Settings'}</div>
          <div className="topbar-actions">
            <Button appearance="subtle" aria-label="Sign out" className="mobile-signout" icon={<SignOutRegular />} onClick={() => void signOut()} type="button" />
          </div>
        </header>
        <div aria-label="Tool options" className="tool-toolbar" ref={setToolToolbarSlot} role="region" />

        {workspaces.length > 1 && (
          <div className="mobile-workspace">
            <label htmlFor="mobile-workspace">Workspace</label>
            <Select disabled={busy} id="mobile-workspace" onChange={(event) => selectWorkspace(event.target.value)} value={activeWorkspace?.id ?? ''}>
              {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
            </Select>
          </div>
        )}
        {error && <div className="inline-error" role="alert">{error}</div>}
        <details className="account-details">
          <summary>Account details</summary>
          <p>Your user ID: <code>{user.id}</code></p>
        </details>

        {activeView === 'projects' ? (
          <section className="page-section">
            <div className="page-heading">
              <div>
                <p className="eyebrow">OVERVIEW</p>
                <h1>Dashboard</h1>
                <p className="muted">Your projects and tools, together in {activeWorkspace?.name ?? 'your workspace'}.</p>
              </div>
              {activeWorkspace && <div className="page-heading-actions">
                <Button className="mobile-create-workspace" disabled={busy} icon={<AddRegular />} onClick={openWorkspaceForm} type="button">New workspace</Button>
                {!showWorkspaceForm && (workspaceRole === 'owner' || workspaceRole === 'editor') &&
                  <Button appearance="primary" icon={<AddRegular />} onClick={openProjectForm} ref={newProjectButton} type="button">New project</Button>}
              </div>}
            </div>

            <WorkspaceInvitations onAccepted={(workspaceId) => void loadDashboard(loginTarget, workspaceId)} />

            {activeWorkspace && workspaceRole && <div className="overview-grid" aria-label="Workspace overview">
              <div className="overview-card"><span>WORKSPACE</span><strong>{activeWorkspace.name}</strong><small>{workspaceRole === 'viewer' ? 'Read-only access' : `${workspaceRole[0].toUpperCase()}${workspaceRole.slice(1)} access`}</small></div>
              <div className="overview-card"><span>PROJECTS</span><strong>{projects.length}</strong><small>Current workspace projects</small></div>
              <div className="overview-card"><span>ACTIVE</span><strong>{projects.filter((project) => project.status === 'active').length}</strong><small>Projects in progress</small></div>
            </div>}
            {activeWorkspace && workspaceRole && !showWorkspaceForm && <WorkspaceDashboardApps key={activeWorkspace.id}
              workspaceId={activeWorkspace.id} onOpen={openWorkspaceApp} onShop={openAppShop} />}
            {!showWorkspaceForm && <div className="dashboard-section-heading"><h2>Projects</h2></div>}
            {showWorkspaceForm ? (
              <form className="create-card" onSubmit={createWorkspace}>
                <div>
                  <h2>{activeWorkspace ? 'Create another workspace' : 'Create your workspace'}</h2>
                  <p className="muted">You will be its owner. Your other workspaces will remain separate.</p>
                </div>
                <label>
                  Workspace name
                  <Input autoFocus disabled={busy} maxLength={80} onChange={(event) => setWorkspaceName(event.target.value)} required value={workspaceName} />
                </label>
                <div className="access-actions">
                  <Button appearance="primary" disabled={busy || !workspaceName.trim()} type="submit">
                    {busy ? 'Creating…' : 'Create workspace'}
                  </Button>
                  {activeWorkspace && <Button disabled={busy} onClick={() => { setShowWorkspaceForm(false); setWorkspaceName(''); setError(''); }} type="button">Cancel</Button>}
                </div>
              </form>
            ) : !activeWorkspace ? (
              <div className="empty-state">
                <div className="empty-icon">⌂</div>
                <h2>Start with a workspace</h2>
                <p>Create a workspace to keep projects and tools together.</p>
                <Button appearance="primary" onClick={openWorkspaceForm} type="button">Create workspace</Button>
              </div>
            ) : projects.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">▦</div>
                <h2>No projects yet</h2>
                <p>{workspaceRole === 'viewer' ? 'There are no projects to view in this workspace.' : 'Create the first project to start organizing this workspace.'}</p>
                {(workspaceRole === 'owner' || workspaceRole === 'editor') && <Button appearance="primary" onClick={openProjectForm} type="button">Create project</Button>}
              </div>
            ) : (
              <div className="project-grid">
                {projects.map((project) => (
                  <Card className="project-card" key={project.id}>
                    <div className="project-card-top">
                      <div className="project-mark">{project.name.slice(0, 1).toUpperCase()}</div>
                      <Badge appearance="tint" color={project.status === 'active' ? 'success' : project.status === 'on_hold' ? 'warning' : 'informative'}>{project.status.replace('_', ' ')}</Badge>
                    </div>
                    <h2>{project.name}</h2>
                    <p className="project-subtitle">Project workspace</p>
                  </Card>
                ))}
              </div>
            )}

            <Dialog onOpenChange={(_, data) => setShowProjectForm(data.open)} open={showProjectForm}>
              <DialogSurface>
                <form className="form-stack" onSubmit={createProject}>
                  <DialogBody>
                    <div className="dialog-heading">
                      <div>
                      <p className="eyebrow">PROJECT</p>
                      <DialogTitle>Create a project</DialogTitle>
                      </div>
                    </div>
                  <label>
                    Project name
                    <Input autoFocus maxLength={120} onChange={(event) => setProjectName(event.target.value)} required value={projectName} />
                  </label>
                  <label>
                    Status
                    <Select onChange={(event) => { if (isProjectStatus(event.target.value)) setProjectStatus(event.target.value); }} value={projectStatus}>
                      {projectStatuses.map((status) => <option key={status} value={status}>{status.replace('_', ' ')}</option>)}
                    </Select>
                  </label>
                  <div className="dialog-actions">
                    <Button onClick={() => setShowProjectForm(false)} type="button">Cancel</Button>
                    <Button appearance="primary" disabled={busy || !projectName.trim()} type="submit">
                      {busy ? 'Creating…' : 'Create project'}
                    </Button>
                  </div>
                  </DialogBody>
                </form>
              </DialogSurface>
            </Dialog>
          </section>
        ) : activeView === 'apps' ? (
          <section className="page-section">
            <div className="page-heading">
              <div>
                <p className="eyebrow">YOUR TOOLKIT</p>
                <h1>AppShop</h1>
                <p className="muted">Focused tools that work together around your projects.</p>
              </div>
            </div>
            <WorkspaceApps
              key={activeWorkspace?.id ?? 'no-workspace'}
              openedId={openedAppId}
              setOpenedId={setOpenedAppId}
              toolbarSlot={toolToolbarSlot}
              workspace={activeWorkspace && workspaceRole ? { ...activeWorkspace, role: workspaceRole } : null}
            />
          </section>
        ) : (
          <section className="page-section">
            <div className="page-heading">
              <div>
                <p className="eyebrow">WORKSPACE</p>
                <h1>Settings</h1>
                <p className="muted">Manage settings for {activeWorkspace?.name ?? 'your workspace'}.</p>
              </div>
            </div>
            {!activeWorkspace ? <p className="muted">Create or select a workspace to manage its settings.</p>
              : !workspaceRole ? <p className="muted">Workspace access is unavailable.</p>
                : (
                    <>
                      {workspaceRole === 'owner' ? <>
                      <WorkspaceSettings key={`settings-${activeWorkspace.id}`} onError={setError} workspace={activeWorkspace} onUpdated={(updated) => {
                        setWorkspaces((current) => current.map((workspace) => workspace.id === updated.id ? updated : workspace));
                        setActiveWorkspace((current) => current?.id === updated.id ? updated : current);
                      }} />
                      <WorkspaceMembers key={`members-${activeWorkspace.id}`} workspaceId={activeWorkspace.id} />
                      </> : <p className="muted">Only workspace owners can change workspace name and access.</p>}
                      <WorkspaceTransferPanel key={`transfer-${activeWorkspace.id}`} workspaceId={activeWorkspace.id}
                        canEdit={workspaceRole === 'owner' || workspaceRole === 'editor'}
                        onImported={(workspaceId) => void refreshAfterImport(workspaceId)} />
                      <WorkspaceDirectory
                        key={`directory-${activeWorkspace.id}-${directoryVersion}`}
                        workspaceId={activeWorkspace.id}
                        canEdit={workspaceRole === 'owner' || workspaceRole === 'editor'}
                        onError={setError}
                        onBackgroundChange={() => {
                          if (activeWorkspaceId.current === activeWorkspace.id) setDirectoryVersion((version) => version + 1);
                        }}
                        onProjectChanged={(project) => {
                          if (activeWorkspaceId.current !== activeWorkspace.id) return;
                          setProjects((current) => {
                            const remaining = current.filter((entry) => entry.id !== project.id);
                            return project.archived_at ? remaining : [...remaining, { id: project.id, name: project.name, status: project.status }]
                              .sort((a, b) => a.name.localeCompare(b.name));
                          });
                        }}
                      />
                    </>
                  )}
          </section>
        )}
      </main>

      <nav aria-label="Mobile navigation" className="mobile-nav">
        <Button appearance="subtle" aria-current={activeView === 'projects' ? 'page' : undefined} className={activeView === 'projects' ? 'mobile-nav-item selected' : 'mobile-nav-item'} icon={<HomeRegular />} onClick={() => setActiveView('projects')} type="button">Dashboard</Button>
        <Button appearance="subtle" aria-current={activeView === 'apps' ? 'page' : undefined} className={activeView === 'apps' ? 'mobile-nav-item selected' : 'mobile-nav-item'} icon={<AppsRegular />} onClick={openAppShop} type="button">AppShop</Button>
      </nav>
    </div>
  );
}

export default App;
