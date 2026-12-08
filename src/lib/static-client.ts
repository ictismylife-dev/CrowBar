import type { AppInputPayload, LauncherApp } from '../shared/types.ts';
import type { AuthResponse, ConfigStatusResponse } from './api.ts';

interface StaticPocCredential {
  username: string;
  salt: Uint8Array;
  hashHex: string;
}

let staticPocCred: StaticPocCredential | null = null;
let staticPocSessionToken: string | null = null;
const staticPocApps = new Map<string, LauncherApp>();

async function derivePasswordHex(password: string, salt: Uint8Array): Promise<string> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltCopy = new Uint8Array(salt);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function assertSafeHttpUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL must begin with https:// or http://');
  }
  return trimmed;
}

function isStaticPocToken(token: string): boolean {
  return Boolean(staticPocSessionToken && token === staticPocSessionToken);
}

export function getStaticConfigStatus(): ConfigStatusResponse {
  return {
    configured: false,
    provider: 'aws-rds',
    pocClaimable: staticPocCred === null,
    pocReady: staticPocCred !== null,
  };
}

export async function staticClaimPocAdmin(
  username: string,
  password: string
): Promise<AuthResponse> {
  if (staticPocCred !== null) {
    throw new Error('PoC admin credentials are already configured.');
  }
  const normalized = username.trim();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hashHex = await derivePasswordHex(password, salt);
  staticPocCred = { username: normalized, salt, hashHex };
  staticPocSessionToken = `static-poc.${crypto.randomUUID()}`;
  return {
    user: {
      id: 'poc-admin',
      email: `${normalized}@poc.local`,
      fullName: normalized === 'admin' ? 'PoC Admin' : normalized,
    },
    accessToken: staticPocSessionToken,
    refreshToken: null,
  };
}

export async function staticRegisterAccount(): Promise<AuthResponse> {
  throw new Error(
    'Account registration requires a connected CrowBar server backed by AWS RDS PostgreSQL. Configure VITE_API_BASE_URL or use the PoC testing account.'
  );
}

export async function staticLoginAccount(data: {
  identifier: string;
  password: string;
}): Promise<AuthResponse> {
  const trimmed = data.identifier.trim();
  if (
    staticPocCred &&
    (trimmed === staticPocCred.username || trimmed === `${staticPocCred.username}@poc.local`)
  ) {
    const candidateHex = await derivePasswordHex(data.password, staticPocCred.salt);
    if (candidateHex === staticPocCred.hashHex) {
      staticPocSessionToken = `static-poc.${crypto.randomUUID()}`;
      return {
        user: {
          id: 'poc-admin',
          email: `${staticPocCred.username}@poc.local`,
          fullName: staticPocCred.username === 'admin' ? 'PoC Admin' : staticPocCred.username,
        },
        accessToken: staticPocSessionToken,
        refreshToken: null,
      };
    }
    throw new Error('Invalid username or password.');
  }

  throw new Error(
    staticPocCred === null
      ? 'No CrowBar API server detected. Set up a PoC testing account below or point VITE_API_BASE_URL to your AWS RDS backend.'
      : 'Invalid username or password.'
  );
}

export async function staticLogoutAccount(token: string | null): Promise<{ ok: boolean }> {
  if (token && token === staticPocSessionToken) {
    staticPocSessionToken = null;
  }
  return { ok: true };
}

export async function staticFetchApps(token: string): Promise<{ apps: LauncherApp[] }> {
  if (!isStaticPocToken(token)) {
    throw new Error('Session expired or invalid.');
  }
  return {
    apps: Array.from(staticPocApps.values()).sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    ),
  };
}

export async function staticCreateApp(
  token: string,
  payload: AppInputPayload
): Promise<{ app: LauncherApp }> {
  if (!isStaticPocToken(token)) {
    throw new Error('Session expired or invalid.');
  }
  const safeUrl = assertSafeHttpUrl(payload.url);
  const now = new Date().toISOString();
  const app: LauncherApp = {
    id: crypto.randomUUID(),
    userId: 'poc-admin',
    name: payload.name.trim(),
    url: safeUrl,
    category: payload.category.trim(),
    description: payload.description.trim(),
    iconKey: payload.iconKey,
    launchCount: 0,
    lastLaunchedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  staticPocApps.set(app.id, app);
  return { app };
}

export async function staticUpdateApp(
  token: string,
  id: string,
  payload: Partial<AppInputPayload>
): Promise<{ app: LauncherApp }> {
  if (!isStaticPocToken(token)) {
    throw new Error('Session expired or invalid.');
  }
  const existing = staticPocApps.get(id);
  if (!existing) throw new Error('Application not found.');
  const safeUrl = payload.url !== undefined ? assertSafeHttpUrl(payload.url) : undefined;
  const updated: LauncherApp = {
    ...existing,
    ...payload,
    url: safeUrl ?? existing.url,
    updatedAt: new Date().toISOString(),
  };
  staticPocApps.set(id, updated);
  return { app: updated };
}

export async function staticDeleteApp(
  token: string,
  id: string
): Promise<{ deletedId: string }> {
  if (!isStaticPocToken(token)) {
    throw new Error('Session expired or invalid.');
  }
  if (!staticPocApps.delete(id)) throw new Error('Application not found.');
  return { deletedId: id };
}

export async function staticRecordAppLaunch(
  token: string,
  id: string
): Promise<{ app: LauncherApp }> {
  if (!isStaticPocToken(token)) {
    throw new Error('Session expired or invalid.');
  }
  const existing = staticPocApps.get(id);
  if (!existing) throw new Error('Application not found.');
  const now = new Date().toISOString();
  const updated: LauncherApp = {
    ...existing,
    launchCount: existing.launchCount + 1,
    lastLaunchedAt: now,
    updatedAt: now,
  };
  staticPocApps.set(id, updated);
  return { app: updated };
}
