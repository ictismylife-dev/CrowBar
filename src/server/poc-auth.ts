import crypto from 'crypto';
import type { AppInputPayload, AuthUser, LauncherApp } from '../shared/types.ts';

interface ClaimedPocAdmin {
  username: string;
  salt: string;
  hash: Buffer;
}

interface PocTokenPayload {
  sub: string;
  username: string;
  jti: string;
  exp: number;
}

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const signingKey: Buffer = (() => {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return crypto.randomBytes(32);
})();

let claimedPocAdmin: ClaimedPocAdmin | null = null;
const revokedJtis = new Set<string>();
const pocAppsStore = new Map<string, LauncherApp>();

function safeEqualText(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function getPocEnvCredentials(): { username: string; password: string } | null {
  const password = process.env.POC_ADMIN_PASSWORD?.trim();
  if (!password) {
    return null;
  }
  const username = process.env.POC_ADMIN_USERNAME?.trim() || 'admin';
  return { username, password };
}

export function hasClaimedPocAdmin(): boolean {
  return claimedPocAdmin !== null;
}

export function isPocAdminClaimable(): boolean {
  return getPocEnvCredentials() === null && claimedPocAdmin === null;
}

function buildPocUser(username: string): AuthUser {
  return {
    id: 'poc-admin',
    email: `${username}@poc.local`,
    fullName: username === 'admin' ? 'PoC Admin' : username,
  };
}

function signPocToken(username: string): string {
  const payload: PocTokenPayload = {
    sub: 'poc-admin',
    username,
    jti: crypto.randomUUID(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', signingKey)
    .update(encodedPayload)
    .digest('base64url');
  return `poc.${encodedPayload}.${signature}`;
}

export function claimPocAdmin(
  username: string,
  password: string
): { user: AuthUser; accessToken: string } {
  if (!isPocAdminClaimable()) {
    throw new Error('POC_ADMIN_ALREADY_CLAIMED');
  }

  const normalizedUser = username.trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64);

  claimedPocAdmin = {
    username: normalizedUser,
    salt,
    hash,
  };

  return {
    user: buildPocUser(normalizedUser),
    accessToken: signPocToken(normalizedUser),
  };
}

export function verifyPocLogin(
  identifier: string,
  password: string
): { user: AuthUser; accessToken: string } | null {
  const trimmedIdentifier = identifier.trim();
  const envCreds = getPocEnvCredentials();

  // Configured environment credentials always override claimed fallback credentials
  if (envCreds) {
    const userMatches =
      safeEqualText(trimmedIdentifier, envCreds.username) ||
      safeEqualText(trimmedIdentifier, `${envCreds.username}@poc.local`);
    const passMatches = safeEqualText(password, envCreds.password);
    if (userMatches && passMatches) {
      return {
        user: buildPocUser(envCreds.username),
        accessToken: signPocToken(envCreds.username),
      };
    }
    return null;
  }

  if (!claimedPocAdmin) {
    return null;
  }

  const userMatches =
    safeEqualText(trimmedIdentifier, claimedPocAdmin.username) ||
    safeEqualText(trimmedIdentifier, `${claimedPocAdmin.username}@poc.local`);
  if (!userMatches) {
    return null;
  }

  const candidateHash = crypto.scryptSync(password, claimedPocAdmin.salt, 64);
  if (!crypto.timingSafeEqual(candidateHash, claimedPocAdmin.hash)) {
    return null;
  }

  return {
    user: buildPocUser(claimedPocAdmin.username),
    accessToken: signPocToken(claimedPocAdmin.username),
  };
}

export function verifyPocToken(token: string): AuthUser | null {
  if (!token.startsWith('poc.')) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [, encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) {
    return null;
  }

  const expectedSig = crypto
    .createHmac('sha256', signingKey)
    .update(encodedPayload)
    .digest('base64url');

  if (!safeEqualText(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as PocTokenPayload;
    if (
      parsed.sub !== 'poc-admin' ||
      typeof parsed.username !== 'string' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp || revokedJtis.has(parsed.jti)) {
      return null;
    }
    return buildPocUser(parsed.username);
  } catch {
    return null;
  }
}

export function revokePocToken(token: string): void {
  if (!token.startsWith('poc.')) return;
  const parts = token.split('.');
  if (parts.length !== 3) return;
  try {
    const parsed = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8')
    ) as Partial<PocTokenPayload>;
    if (typeof parsed.jti === 'string') {
      revokedJtis.add(parsed.jti);
    }
  } catch {
    // Ignore malformed tokens on logout
  }
}

export function listPocApps(): LauncherApp[] {
  return Array.from(pocAppsStore.values()).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
}

export function createPocApp(input: AppInputPayload): LauncherApp {
  const now = new Date().toISOString();
  const app: LauncherApp = {
    id: crypto.randomUUID(),
    userId: 'poc-admin',
    name: input.name,
    url: input.url,
    category: input.category,
    description: input.description,
    iconKey: input.iconKey,
    launchCount: 0,
    lastLaunchedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  pocAppsStore.set(app.id, app);
  return app;
}

export function updatePocApp(
  id: string,
  updates: Partial<AppInputPayload>
): LauncherApp | null {
  const existing = pocAppsStore.get(id);
  if (!existing) {
    return null;
  }
  const updated: LauncherApp = {
    ...existing,
    ...updates,
    updatedAt: new Date().toISOString(),
  };
  pocAppsStore.set(id, updated);
  return updated;
}

export function deletePocApp(id: string): boolean {
  return pocAppsStore.delete(id);
}

export function launchPocApp(id: string): LauncherApp | null {
  const existing = pocAppsStore.get(id);
  if (!existing) {
    return null;
  }
  const now = new Date().toISOString();
  const updated: LauncherApp = {
    ...existing,
    launchCount: existing.launchCount + 1,
    lastLaunchedAt: now,
    updatedAt: now,
  };
  pocAppsStore.set(id, updated);
  return updated;
}
