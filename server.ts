import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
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
  isAwsCredentialsError,
  isPgSchemaMissingError,
  isPgUniqueViolationError,
  isRdsConfigured,
} from './src/server/rds.ts';
import {
  createRdsApp,
  deleteRdsApp,
  launchRdsApp,
  listRdsApps,
  loginRdsUser,
  registerRdsUser,
  revokeRdsSessionToken,
  updateRdsApp,
  verifyRdsSessionToken,
} from './src/server/rds-auth.ts';
import {
  appInputSchema,
  appUpdateSchema,
  loginSchema,
  pocSetupSchema,
  registerSchema,
  uuidParamSchema,
} from './src/server/validation.ts';
import type { AuthUser } from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  accessToken?: string;
  isPocSession?: boolean;
}

function getAllowedCorsOrigins(): Set<string> {
  const raw = process.env.CORS_ORIGIN?.trim() ?? '';
  const origins = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .filter((entry) => entry !== '*');
  return new Set(origins);
}

function handleRdsConfigGuard(res: Response): boolean {
  if (!isRdsConfigured()) {
    res.status(503).json({
      code: 'RDS_NOT_CONFIGURED',
      error:
        'AWS RDS environment variables (RDS_HOST, RDS_USER, and RDS_REGION for IAM auth or RDS_PASSWORD for password auth) are not configured on the server.',
    });
    return false;
  }
  return true;
}

function handleDatabaseError(res: Response, err: unknown) {
  if (isAwsCredentialsError(err)) {
    return res.status(503).json({
      code: 'AWS_CREDENTIALS_MISSING',
      error:
        'AWS credentials are required to sign the RDS IAM auth token. Configure AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in Secrets or attach an AWS IAM role with rds-db:connect.',
    });
  }
  if (isPgSchemaMissingError(err)) {
    return res.status(503).json({
      code: 'SCHEMA_MISSING',
      error:
        'Required tables were not found in your AWS RDS PostgreSQL database. Run rds/schema.sql first.',
    });
  }
  if (isPgUniqueViolationError(err)) {
    return res.status(409).json({
      error: 'An account with this email address already exists.',
    });
  }
  const pgCode =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : 'UNKNOWN';
  console.error('AWS RDS database operation failed:', pgCode);
  return res.status(500).json({
    error: 'Unable to complete the database request. Please try again.',
  });
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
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

  if (!handleRdsConfigGuard(res)) {
    return;
  }

  const rdsUser = verifyRdsSessionToken(token);
  if (!rdsUser) {
    return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }

  req.authUser = rdsUser;
  req.accessToken = token;
  req.isPocSession = false;
  return next();
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Explicit allowlisted CORS for external static frontends (never wildcard on authenticated APIs)
  const allowedOrigins = getAllowedCorsOrigins();
  if (allowedOrigins.size > 0) {
    app.use('/api', (req: Request, res: Response, next: NextFunction) => {
      const origin = req.headers.origin;
      if (origin && allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      }
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
      return next();
    });
  }

  // Configuration status check (never exposes secrets)
  app.get('/api/config/status', (_req: Request, res: Response) => {
    res.json({
      configured: isRdsConfigured(),
      provider: 'aws-rds',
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

  // Register account in AWS RDS PostgreSQL
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    if (!handleRdsConfigGuard(res)) {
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
      const result = await registerRdsUser(fullName, email, password);
      return res.status(201).json({
        user: result.user,
        accessToken: result.accessToken,
        refreshToken: null,
        requiresEmailConfirmation: false,
      });
    } catch (err) {
      return handleDatabaseError(res, err);
    }
  });

  // Login via PoC admin credentials or AWS RDS PostgreSQL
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

    if (!isRdsConfigured()) {
      return res.status(401).json({
        error: isPocAdminClaimable()
          ? 'Claim your PoC admin password first or configure AWS RDS environment variables.'
          : 'Invalid username or password.',
      });
    }

    if (!identifier.includes('@')) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    try {
      const session = await loginRdsUser(identifier, password);
      if (!session) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      return res.json({
        user: session.user,
        accessToken: session.accessToken,
        refreshToken: null,
      });
    } catch (err) {
      return handleDatabaseError(res, err);
    }
  });

  // Logout
  app.post('/api/auth/logout', (req: AuthenticatedRequest, res: Response) => {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      const token = header.slice('Bearer '.length).trim();
      if (token.startsWith('poc.')) {
        revokePocToken(token);
      } else if (token.startsWith('rds.')) {
        revokeRdsSessionToken(token);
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
      const apps = await listRdsApps(req.authUser!.id);
      return res.json({ apps });
    } catch (err) {
      return handleDatabaseError(res, err);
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
      const created = await createRdsApp(req.authUser!.id, {
        name,
        url,
        category,
        description,
        iconKey,
      });
      return res.status(201).json({ app: created });
    } catch (err) {
      return handleDatabaseError(res, err);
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

    try {
      const updated = await updateRdsApp(req.authUser!.id, idResult.data, parsed.data);
      if (!updated) {
        return res.status(404).json({ error: 'Application not found.' });
      }
      return res.json({ app: updated });
    } catch (err) {
      return handleDatabaseError(res, err);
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
      const deletedId = await deleteRdsApp(req.authUser!.id, idResult.data);
      if (!deletedId) {
        return res.status(404).json({ error: 'Application not found.' });
      }
      return res.json({ deletedId });
    } catch (err) {
      return handleDatabaseError(res, err);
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
      const launched = await launchRdsApp(req.authUser!.id, idResult.data);
      if (!launched) {
        return res.status(404).json({ error: 'Application not found.' });
      }
      return res.json({ app: launched });
    } catch (err) {
      return handleDatabaseError(res, err);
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
