import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import type { User } from '@supabase/supabase-js';
import {
  claimPocAdmin,
  createPocApp,
  deletePocApp,
  getPocEnvCredentials,
  hasClaimedPocAdmin,
  isPocAdminClaimable,
  launchPocApp,
  listPocApps,
  revokePocToken,
  updatePocApp,
  verifyPocLogin,
  verifyPocToken,
} from './src/server/poc-auth.ts';
import {
  createSupabaseAuthClient,
  createSupabaseUserClient,
  isSupabaseConfigured,
} from './src/server/supabase.ts';
import {
  appInputSchema,
  appUpdateSchema,
  loginSchema,
  pocSetupSchema,
  refreshSchema,
  registerSchema,
  uuidParamSchema,
} from './src/server/validation.ts';
import { APP_ICON_KEYS, type AppIconKey, type AuthUser, type LauncherApp } from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  accessToken?: string;
  isPocSession?: boolean;
}

interface ApplicationRow {
  id: string;
  user_id: string;
  name: string;
  url: string;
  category: string;
  description: string | null;
  icon_key: string | null;
  launch_count: number | null;
  last_launched_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapAuthUser(user: User): AuthUser {
  const metaName =
    typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '';
  const fallbackName = user.email ? user.email.split('@')[0] : 'Operator';
  return {
    id: user.id,
    email: user.email ?? '',
    fullName: metaName || fallbackName,
  };
}

function toSafeIconKey(value: string | null): AppIconKey {
  if (value && (APP_ICON_KEYS as readonly string[]).includes(value)) {
    return value as AppIconKey;
  }
  return 'globe';
}

function mapAppRow(row: ApplicationRow): LauncherApp {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    url: row.url,
    category: row.category,
    description: row.description ?? '',
    iconKey: toSafeIconKey(row.icon_key),
    launchCount: row.launch_count ?? 0,
    lastLaunchedAt: row.last_launched_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function handleSupabaseConfigGuard(res: Response): boolean {
  if (!isSupabaseConfigured()) {
    res.status(503).json({
      code: 'SUPABASE_NOT_CONFIGURED',
      error:
        'Supabase environment secrets (SUPABASE_URL and SUPABASE_ANON_KEY) are not configured on the server.',
    });
    return false;
  }
  return true;
}

function handleDatabaseError(res: Response, error: { code?: string; message?: string } | null) {
  const code = error?.code ?? '';
  if (code === '42P01' || code === 'PGRST205') {
    return res.status(503).json({
      code: 'SCHEMA_MISSING',
      error:
        'The applications table was not found in your Supabase project. Run supabase/schema.sql in your Supabase SQL Editor.',
    });
  }
  console.error('Supabase database operation failed:', code || 'UNKNOWN');
  return res.status(500).json({
    error: 'Unable to complete the database request. Please try again.',
  });
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const pocUser = verifyPocToken(token);
  if (pocUser) {
    req.authUser = pocUser;
    req.accessToken = token;
    req.isPocSession = true;
    return next();
  }

  if (!handleSupabaseConfigGuard(res)) {
    return;
  }

  try {
    const supabase = createSupabaseAuthClient();
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    }
    req.authUser = mapAuthUser(data.user);
    req.accessToken = token;
    req.isPocSession = false;
    next();
  } catch {
    return res.status(401).json({ error: 'Unable to verify session.' });
  }
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Configuration status check (never exposes secrets)
  app.get('/api/config/status', (_req: Request, res: Response) => {
    res.json({
      configured: isSupabaseConfigured(),
      pocClaimable: isPocAdminClaimable(),
      pocReady: getPocEnvCredentials() !== null || hasClaimedPocAdmin(),
    });
  });

  // One-time bootstrap for PoC admin testing credentials when env secret is unset
  app.post('/api/auth/poc-setup', (req: Request, res: Response) => {
    if (!isPocAdminClaimable()) {
      return res.status(409).json({
        error: 'PoC admin credentials are already configured.',
      });
    }

    const parsed = pocSetupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid PoC setup credentials.',
      });
    }

    try {
      const result = claimPocAdmin(parsed.data.username, parsed.data.password);
      return res.status(201).json({
        user: result.user,
        accessToken: result.accessToken,
        refreshToken: null,
      });
    } catch {
      return res.status(409).json({ error: 'PoC admin credentials are already configured.' });
    }
  });

  // Register account via Supabase Auth
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    if (!handleSupabaseConfigGuard(res)) {
      return;
    }

    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid registration details.',
      });
    }

    const { fullName, email, password } = parsed.data;

    try {
      const supabase = createSupabaseAuthClient();
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
          },
        },
      });

      if (error) {
        const status = error.status && error.status >= 400 && error.status < 500 ? error.status : 400;
        return res.status(status).json({ error: error.message || 'Registration failed.' });
      }

      if (!data.user) {
        return res.status(400).json({ error: 'Unable to create account.' });
      }

      if (!data.session) {
        return res.status(201).json({
          user: mapAuthUser(data.user),
          accessToken: null,
          refreshToken: null,
          requiresEmailConfirmation: true,
          message: 'Account created. Check your email inbox to confirm your address before signing in.',
        });
      }

      return res.status(201).json({
        user: mapAuthUser(data.user),
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        requiresEmailConfirmation: false,
      });
    } catch {
      return res.status(500).json({ error: 'Registration service is temporarily unavailable.' });
    }
  });

  // Login via PoC admin credentials or Supabase Auth
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid credentials.',
      });
    }

    const identifier = (parsed.data.identifier ?? parsed.data.email ?? '').trim();
    const { password } = parsed.data;

    const pocSession = verifyPocLogin(identifier, password);
    if (pocSession) {
      return res.json({
        user: pocSession.user,
        accessToken: pocSession.accessToken,
        refreshToken: null,
      });
    }

    if (!isSupabaseConfigured()) {
      return res.status(401).json({
        error: isPocAdminClaimable()
          ? 'Claim your PoC admin password first or configure Supabase Secrets.'
          : 'Invalid username or password.',
      });
    }

    if (!identifier.includes('@')) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    try {
      const supabase = createSupabaseAuthClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: identifier,
        password,
      });

      if (error || !data.session || !data.user) {
        return res.status(401).json({
          error: error?.message || 'Invalid email or password.',
        });
      }

      return res.json({
        user: mapAuthUser(data.user),
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
      });
    } catch {
      return res.status(500).json({ error: 'Sign-in service is temporarily unavailable.' });
    }
  });

  // Refresh session token
  app.post('/api/auth/refresh', async (req: Request, res: Response) => {
    if (!handleSupabaseConfigGuard(res)) {
      return;
    }

    const parsed = refreshSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Refresh token is required.' });
    }

    try {
      const supabase = createSupabaseAuthClient();
      const { data, error } = await supabase.auth.refreshSession({
        refresh_token: parsed.data.refreshToken,
      });

      if (error || !data.session || !data.user) {
        return res.status(401).json({ error: 'Unable to refresh session.' });
      }

      return res.json({
        user: mapAuthUser(data.user),
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
      });
    } catch {
      return res.status(500).json({ error: 'Unable to refresh session.' });
    }
  });

  // Logout
  app.post('/api/auth/logout', async (req: AuthenticatedRequest, res: Response) => {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      const token = header.slice('Bearer '.length).trim();
      if (token.startsWith('poc.')) {
        revokePocToken(token);
      } else if (isSupabaseConfigured() && token) {
        try {
          const supabase = createSupabaseUserClient(token);
          await supabase.auth.signOut();
        } catch {
          // Ignore signOut transport errors and allow client session clear
        }
      }
    }
    return res.json({ ok: true });
  });

  // Current user profile
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    return res.json({ user: req.authUser });
  });

  // List authenticated user's applications
  app.get('/api/apps', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (req.isPocSession) {
      return res.json({ apps: listPocApps() });
    }

    try {
      const supabase = createSupabaseUserClient(req.accessToken!);
      const { data, error } = await supabase
        .from('applications')
        .select('*')
        .eq('user_id', req.authUser!.id)
        .order('created_at', { ascending: false });

      if (error) {
        return handleDatabaseError(res, error);
      }

      const apps = ((data ?? []) as ApplicationRow[]).map(mapAppRow);
      return res.json({ apps });
    } catch {
      return res.status(500).json({ error: 'Failed to load applications.' });
    }
  });

  // Create new application card
  app.post('/api/apps', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = appInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid application payload.',
      });
    }

    const { name, url, category, description, iconKey } = parsed.data;

    if (req.isPocSession) {
      const created = createPocApp({ name, url, category, description, iconKey });
      return res.status(201).json({ app: created });
    }

    try {
      const supabase = createSupabaseUserClient(req.accessToken!);
      const { data, error } = await supabase
        .from('applications')
        .insert({
          user_id: req.authUser!.id,
          name,
          url,
          category,
          description,
          icon_key: iconKey,
        })
        .select('*')
        .single();

      if (error || !data) {
        return handleDatabaseError(res, error);
      }

      return res.status(201).json({ app: mapAppRow(data as ApplicationRow) });
    } catch {
      return res.status(500).json({ error: 'Failed to create application.' });
    }
  });

  // Update existing application card
  app.patch('/api/apps/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const idResult = uuidParamSchema.safeParse(req.params.id);
    if (!idResult.success) {
      return res.status(400).json({ error: 'Invalid application identifier.' });
    }

    const parsed = appUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid update payload.',
      });
    }

    if (req.isPocSession) {
      const updated = updatePocApp(idResult.data, parsed.data);
      if (!updated) {
        return res.status(404).json({ error: 'Application not found.' });
      }
      return res.json({ app: updated });
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.url !== undefined) updates.url = parsed.data.url;
    if (parsed.data.category !== undefined) updates.category = parsed.data.category;
    if (parsed.data.description !== undefined) updates.description = parsed.data.description;
    if (parsed.data.iconKey !== undefined) updates.icon_key = parsed.data.iconKey;

    try {
      const supabase = createSupabaseUserClient(req.accessToken!);
      const { data, error } = await supabase
        .from('applications')
        .update(updates)
        .eq('id', idResult.data)
        .eq('user_id', req.authUser!.id)
        .select('*')
        .maybeSingle();

      if (error) {
        return handleDatabaseError(res, error);
      }

      if (!data) {
        return res.status(404).json({ error: 'Application not found.' });
      }

      return res.json({ app: mapAppRow(data as ApplicationRow) });
    } catch {
      return res.status(500).json({ error: 'Failed to update application.' });
    }
  });

  // Delete application card
  app.delete('/api/apps/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const idResult = uuidParamSchema.safeParse(req.params.id);
    if (!idResult.success) {
      return res.status(400).json({ error: 'Invalid application identifier.' });
    }

    if (req.isPocSession) {
      const deleted = deletePocApp(idResult.data);
      if (!deleted) {
        return res.status(404).json({ error: 'Application not found.' });
      }
      return res.json({ deletedId: idResult.data });
    }

    try {
      const supabase = createSupabaseUserClient(req.accessToken!);
      const { data, error } = await supabase
        .from('applications')
        .delete()
        .eq('id', idResult.data)
        .eq('user_id', req.authUser!.id)
        .select('id')
        .maybeSingle();

      if (error) {
        return handleDatabaseError(res, error);
      }

      if (!data) {
        return res.status(404).json({ error: 'Application not found.' });
      }

      return res.json({ deletedId: data.id });
    } catch {
      return res.status(500).json({ error: 'Failed to delete application.' });
    }
  });

  // Record application launch
  app.post('/api/apps/:id/launch', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const idResult = uuidParamSchema.safeParse(req.params.id);
    if (!idResult.success) {
      return res.status(400).json({ error: 'Invalid application identifier.' });
    }

    if (req.isPocSession) {
      const launched = launchPocApp(idResult.data);
      if (!launched) {
        return res.status(404).json({ error: 'Application not found.' });
      }
      return res.json({ app: launched });
    }

    try {
      const supabase = createSupabaseUserClient(req.accessToken!);
      const { data: existing, error: fetchError } = await supabase
        .from('applications')
        .select('id, launch_count')
        .eq('id', idResult.data)
        .eq('user_id', req.authUser!.id)
        .maybeSingle();

      if (fetchError) {
        return handleDatabaseError(res, fetchError);
      }

      if (!existing) {
        return res.status(404).json({ error: 'Application not found.' });
      }

      const nextCount = (typeof existing.launch_count === 'number' ? existing.launch_count : 0) + 1;
      const { data: updated, error: updateError } = await supabase
        .from('applications')
        .update({
          launch_count: nextCount,
          last_launched_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', idResult.data)
        .eq('user_id', req.authUser!.id)
        .select('*')
        .single();

      if (updateError || !updated) {
        return handleDatabaseError(res, updateError);
      }

      return res.json({ app: mapAppRow(updated as ApplicationRow) });
    } catch {
      return res.status(500).json({ error: 'Failed to record launch.' });
    }
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';

    if (hmrDisabled) {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !hmrDisabled,
        ws: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`CrowBar server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
