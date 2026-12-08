import crypto from 'crypto';
import {
  APP_ICON_KEYS,
  type AppIconKey,
  type AppInputPayload,
  type AuthUser,
  type LauncherApp,
} from '../shared/types.ts';
import { getRdsPool } from './rds.ts';

interface RdsTokenPayload {
  sub: string;
  email: string;
  fullName: string;
  jti: string;
  exp: number;
}

interface UserRow {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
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
  last_launched_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const signingKey: Buffer = (() => {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return crypto.randomBytes(32);
})();

const revokedRdsJtis = new Set<string>();

function safeEqualText(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) {
    return false;
  }
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const candidate = crypto.scryptSync(password, salt, expected.length);
    if (candidate.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

export function signRdsSessionToken(user: AuthUser): string {
  const payload: RdsTokenPayload = {
    sub: user.id,
    email: user.email,
    fullName: user.fullName,
    jti: crypto.randomUUID(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', signingKey)
    .update(encodedPayload)
    .digest('base64url');
  return `rds.${encodedPayload}.${signature}`;
}

export function verifyRdsSessionToken(token: string): AuthUser | null {
  if (!token.startsWith('rds.')) {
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
    ) as RdsTokenPayload;
    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.fullName !== 'string' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp || revokedRdsJtis.has(parsed.jti)) {
      return null;
    }
    return {
      id: parsed.sub,
      email: parsed.email,
      fullName: parsed.fullName,
    };
  } catch {
    return null;
  }
}

export function revokeRdsSessionToken(token: string): void {
  if (!token.startsWith('rds.')) return;
  const parts = token.split('.');
  if (parts.length !== 3) return;
  try {
    const parsed = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8')
    ) as Partial<RdsTokenPayload>;
    if (typeof parsed.jti === 'string') {
      revokedRdsJtis.add(parsed.jti);
    }
  } catch {
    // Ignore malformed tokens on logout
  }
}

function toIsoString(value: Date | string | null): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  return value;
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
    launchCount: typeof row.launch_count === 'number' ? row.launch_count : 0,
    lastLaunchedAt: toIsoString(row.last_launched_at),
    createdAt: toIsoString(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIsoString(row.updated_at) ?? new Date().toISOString(),
  };
}

export async function registerRdsUser(
  fullName: string,
  email: string,
  password: string
): Promise<{ user: AuthUser; accessToken: string }> {
  const pool = getRdsPool();
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = hashPassword(password);

  const result = await pool.query<UserRow>(
    `INSERT INTO public.users (email, full_name, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, email, full_name, password_hash`,
    [normalizedEmail, fullName.trim(), passwordHash]
  );

  const row = result.rows[0];
  const user: AuthUser = {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
  };
  return {
    user,
    accessToken: signRdsSessionToken(user),
  };
}

export async function loginRdsUser(
  email: string,
  password: string
): Promise<{ user: AuthUser; accessToken: string } | null> {
  const pool = getRdsPool();
  const normalizedEmail = email.trim().toLowerCase();

  const result = await pool.query<UserRow>(
    `SELECT id, email, full_name, password_hash
     FROM public.users
     WHERE lower(email) = $1
     LIMIT 1`,
    [normalizedEmail]
  );

  const row = result.rows[0];
  if (!row || !verifyPassword(password, row.password_hash)) {
    return null;
  }

  const user: AuthUser = {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
  };

  return {
    user,
    accessToken: signRdsSessionToken(user),
  };
}

export async function listRdsApps(userId: string): Promise<LauncherApp[]> {
  const pool = getRdsPool();
  const result = await pool.query<ApplicationRow>(
    `SELECT id, user_id, name, url, category, description, icon_key,
            launch_count, last_launched_at, created_at, updated_at
     FROM public.applications
     WHERE user_id = $1
     ORDER BY created_at DESC`,
    [userId]
  );
  return result.rows.map(mapAppRow);
}

export async function createRdsApp(
  userId: string,
  input: AppInputPayload
): Promise<LauncherApp> {
  const pool = getRdsPool();
  const result = await pool.query<ApplicationRow>(
    `INSERT INTO public.applications (user_id, name, url, category, description, icon_key)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, user_id, name, url, category, description, icon_key,
               launch_count, last_launched_at, created_at, updated_at`,
    [userId, input.name, input.url, input.category, input.description, input.iconKey]
  );
  return mapAppRow(result.rows[0]);
}

export async function updateRdsApp(
  userId: string,
  appId: string,
  updates: Partial<AppInputPayload>
): Promise<LauncherApp | null> {
  const pool = getRdsPool();
  const setClauses: string[] = [];
  const values: unknown[] = [];

  if (updates.name !== undefined) {
    values.push(updates.name);
    setClauses.push(`name = $${values.length}`);
  }
  if (updates.url !== undefined) {
    values.push(updates.url);
    setClauses.push(`url = $${values.length}`);
  }
  if (updates.category !== undefined) {
    values.push(updates.category);
    setClauses.push(`category = $${values.length}`);
  }
  if (updates.description !== undefined) {
    values.push(updates.description);
    setClauses.push(`description = $${values.length}`);
  }
  if (updates.iconKey !== undefined) {
    values.push(updates.iconKey);
    setClauses.push(`icon_key = $${values.length}`);
  }

  setClauses.push(`updated_at = now()`);
  values.push(appId);
  const idParam = `$${values.length}`;
  values.push(userId);
  const userParam = `$${values.length}`;

  const result = await pool.query<ApplicationRow>(
    `UPDATE public.applications
     SET ${setClauses.join(', ')}
     WHERE id = ${idParam} AND user_id = ${userParam}
     RETURNING id, user_id, name, url, category, description, icon_key,
               launch_count, last_launched_at, created_at, updated_at`,
    values
  );

  return result.rows[0] ? mapAppRow(result.rows[0]) : null;
}

export async function deleteRdsApp(userId: string, appId: string): Promise<string | null> {
  const pool = getRdsPool();
  const result = await pool.query<{ id: string }>(
    `DELETE FROM public.applications
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
    [appId, userId]
  );
  return result.rows[0]?.id ?? null;
}

export async function launchRdsApp(userId: string, appId: string): Promise<LauncherApp | null> {
  const pool = getRdsPool();
  const result = await pool.query<ApplicationRow>(
    `UPDATE public.applications
     SET launch_count = launch_count + 1,
         last_launched_at = now(),
         updated_at = now()
     WHERE id = $1 AND user_id = $2
     RETURNING id, user_id, name, url, category, description, icon_key,
               launch_count, last_launched_at, created_at, updated_at`,
    [appId, userId]
  );
  return result.rows[0] ? mapAppRow(result.rows[0]) : null;
}
