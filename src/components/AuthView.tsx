import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Shield } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import workbenchHeroImg from '../assets/images/crowbar_workbench_hero_1796724519855.jpg';
import {
  claimPocAdminAccount,
  loginAccount,
  registerAccount,
  type AuthResponse,
  type ConfigStatusResponse,
} from '../lib/api.ts';

type AuthMode = 'login' | 'register';

export function AuthView({
  configStatus,
  onConfigRefresh,
  onAuthenticated,
  onOpenSchema,
}: {
  configStatus: ConfigStatusResponse | null;
  onConfigRefresh: () => void;
  onAuthenticated: (auth: AuthResponse) => void;
  onOpenSchema: () => void;
}) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const [pocUsername, setPocUsername] = useState('admin');
  const [pocPassword, setPocPassword] = useState('');
  const [showPocPassword, setShowPocPassword] = useState(false);
  const [pocSubmitting, setPocSubmitting] = useState(false);
  const [pocError, setPocError] = useState<string | null>(null);

  const rdsConfigured = configStatus?.configured ?? null;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedIdentifier = identifier.trim();
    if (!trimmedIdentifier) {
      setError(mode === 'register' ? 'Enter a valid email address.' : 'Enter your email or username.');
      return;
    }

    if (mode === 'register') {
      if (!trimmedIdentifier.includes('@')) {
        setError('Enter a valid email address.');
        return;
      }
      if (fullName.trim().length < 2) {
        setError('Enter your full name (at least 2 characters).');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
    } else if (!password) {
      setError('Enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        const result = await registerAccount({
          fullName: fullName.trim(),
          email: trimmedIdentifier,
          password,
        });
        if (result.requiresEmailConfirmation || !result.accessToken) {
          setNotice(
            result.message ||
              'Account created. Check your inbox to confirm your email, then sign in.'
          );
          setMode('login');
          setPassword('');
        } else {
          onAuthenticated(result);
        }
      } else {
        const result = await loginAccount({
          identifier: trimmedIdentifier,
          password,
        });
        onAuthenticated(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePocSetup = async (e: FormEvent) => {
    e.preventDefault();
    setPocError(null);

    const trimmedUser = pocUsername.trim();
    if (trimmedUser.length < 2) {
      setPocError('Username must be at least 2 characters.');
      return;
    }
    if (pocPassword.length < 4) {
      setPocError('Choose a password with at least 4 characters.');
      return;
    }

    setPocSubmitting(true);
    try {
      const result = await claimPocAdminAccount({
        username: trimmedUser,
        password: pocPassword,
      });
      onConfigRefresh();
      onAuthenticated(result);
    } catch (err) {
      setPocError(err instanceof Error ? err.message : 'Unable to initialize PoC admin.');
      onConfigRefresh();
    } finally {
      setPocSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="border-b border-white/[0.08] bg-[#0B0E14]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              switchMode('login');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            CrowBar
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`transition-colors duration-150 hover:text-slate-100 whitespace-nowrap shrink-0 ${
                mode === 'login' ? 'text-slate-100 underline decoration-amber-500 underline-offset-8' : ''
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`transition-colors duration-150 hover:text-slate-100 whitespace-nowrap shrink-0 ${
                mode === 'register' ? 'text-slate-100 underline decoration-amber-500 underline-offset-8' : ''
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={onOpenSchema}
              className="transition-colors duration-150 hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              SQL Schema
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
              className="h-10 rounded-lg bg-amber-500 px-4 text-xs font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-400 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
            >
              {mode === 'login' ? 'Create Account' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 items-stretch lg:grid-cols-12">
        {/* Left Visual Workbench Panel */}
        <section className="relative hidden overflow-hidden border-r border-white/[0.08] bg-[#141A23] lg:col-span-5 lg:flex lg:flex-col lg:justify-end">
          {!imageFailed ? (
            <img
              src={workbenchHeroImg}
              alt="Dark machined steel and anodized aluminum precision workbench surface"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#1C2330] via-[#121720] to-[#0B0E14]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/65 to-[#0B0E14]/25" />

          <div className="relative z-10 p-10">
            <p className="text-xs font-medium tracking-wide text-amber-400">
              Application Workbench
            </p>
            <h1 className="mt-3 max-w-md text-3xl font-bold leading-tight text-slate-100">
              Every web app and internal tool, one keystroke away.
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">
              Organize dashboards, repositories, consoles, and utilities in a personal directory backed by AWS RDS PostgreSQL.
            </p>
          </div>
        </section>

        {/* Right Auth Panel */}
        <section className="flex items-center justify-center px-6 py-12 lg:col-span-7 lg:px-14">
          <div className="w-full max-w-md">
            <div className="mb-6 lg:hidden">
              <h1 className="text-2xl font-bold text-slate-100">
                CrowBar Application Launcher
              </h1>
              <p className="mt-1.5 text-sm text-slate-400">
                Sign in or create an account to access your AWS RDS application directory.
              </p>
            </div>

            {rdsConfigured === false && (
              <div className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
                <div className="flex items-start gap-3">
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-amber-300">
                      AWS RDS Configuration Required
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-amber-100/90">
                      Set <span className="font-mono text-white">RDS_HOST</span>,{' '}
                      <span className="font-mono text-white">RDS_DATABASE</span>,{' '}
                      <span className="font-mono text-white">RDS_USER</span>, and either{' '}
                      <span className="font-mono text-white">RDS_AUTH_MODE=iam</span> +{' '}
                      <span className="font-mono text-white">RDS_REGION</span> (with AWS credentials/IAM role) or{' '}
                      <span className="font-mono text-white">RDS_PASSWORD</span> in server Secrets, then run the schema SQL.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenSchema}
                      className="mt-2.5 text-xs font-semibold text-amber-400 underline underline-offset-4 hover:text-amber-300"
                    >
                      View SQL Schema
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-white/[0.08] bg-[#141A23] p-6 sm:p-7">
              {/* Segmented mode selector */}
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B0E14] p-1 border border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`h-10 rounded-md text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-[#1D2532] text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`h-10 rounded-md text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-[#1D2532] text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <div className="mt-6">
                <h2 className="text-xl font-semibold text-slate-100">
                  {mode === 'login' ? 'Sign in to your launcher' : 'Create your CrowBar account'}
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  {mode === 'login'
                    ? 'Enter your credentials to open your workspace.'
                    : 'Register an account stored in AWS RDS PostgreSQL.'}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                {notice && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-200"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                    <span>{notice}</span>
                  </div>
                )}

                {mode === 'register' && (
                  <div>
                    <label htmlFor="auth-fullname" className="block text-sm font-medium text-slate-200">
                      Full Name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Mercer"
                      className="mt-1.5 h-11 w-full rounded-lg border border-white/[0.1] bg-[#0B0E14] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="auth-identifier" className="block text-sm font-medium text-slate-200">
                    {mode === 'login' ? 'Email or Username' : 'Email Address'}
                  </label>
                  <input
                    id="auth-identifier"
                    type={mode === 'login' ? 'text' : 'email'}
                    autoComplete={mode === 'login' ? 'username' : 'email'}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={mode === 'login' ? 'alex@company.com or admin' : 'alex@company.com'}
                    className="mt-1.5 h-11 w-full rounded-lg border border-white/[0.1] bg-[#0B0E14] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="auth-password" className="block text-sm font-medium text-slate-200">
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                      className="h-11 w-full rounded-lg border border-white/[0.1] bg-[#0B0E14] pl-3.5 pr-11 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-md text-slate-400 transition-colors hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 text-sm font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-400 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
                </button>

                {mode === 'login' && configStatus?.pocReady && !configStatus?.pocClaimable && (
                  <p className="pt-1 text-center text-xs text-slate-400">
                    PoC testing active — sign in with your PoC admin username and password.
                  </p>
                )}
              </form>
            </div>

            {configStatus?.pocClaimable && (
              <div className="mt-5 rounded-xl border border-white/[0.08] bg-[#141A23] p-5">
                <div className="flex items-start gap-3">
                  <Shield className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      PoC Testing Account Setup
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      Set a temporary PoC admin password to test the launcher immediately before connecting AWS RDS.
                    </p>
                  </div>
                </div>

                <form onSubmit={handlePocSetup} className="mt-4 space-y-3">
                  {pocError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" aria-hidden="true" />
                      <span>{pocError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="poc-username" className="block text-xs font-medium text-slate-300">
                        PoC Username
                      </label>
                      <input
                        id="poc-username"
                        type="text"
                        value={pocUsername}
                        onChange={(e) => setPocUsername(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-white/[0.1] bg-[#0B0E14] px-3 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="poc-password" className="block text-xs font-medium text-slate-300">
                        PoC Password
                      </label>
                      <div className="relative mt-1">
                        <input
                          id="poc-password"
                          type={showPocPassword ? 'text' : 'password'}
                          value={pocPassword}
                          onChange={(e) => setPocPassword(e.target.value)}
                          placeholder="Set test password"
                          className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#0B0E14] pl-3 pr-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPocPassword((prev) => !prev)}
                          aria-label={showPocPassword ? 'Hide PoC password' : 'Show PoC password'}
                          className="absolute right-1 top-0.5 flex h-9 w-8 items-center justify-center rounded text-slate-400 hover:text-slate-200"
                        >
                          {showPocPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={pocSubmitting}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-4 text-xs font-semibold text-amber-300 transition-colors duration-150 hover:bg-amber-500/25 disabled:opacity-60"
                  >
                    {pocSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    <span>Claim PoC Account & Enter</span>
                  </button>
                </form>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
