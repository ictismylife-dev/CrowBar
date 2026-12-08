import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
  APP_ICON_KEYS,
  type AppIconKey,
  type AppInputPayload,
  type AuthUser,
  type LauncherApp,
} from '../shared/types.ts';
import type { AuthResponse, ConfigStatusResponse } from './api.ts';

interface StaticPocCredential {
  username: string;
  salt: Uint8Array;
  hashHex: string;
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

let staticPocCred: StaticPocCredential | null = null;
let staticPocSessionToken: string | null = null;
const staticPocApps = new Map<string, LauncherApp>();

function getStaticSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return { url, anonKey };
  } catch {
    return null;
  }
}

function createStaticAuthClient(): SupabaseClient {
  const cfg = getStaticSupabaseConfig();
  if (!cfg) {
    throw new Error('Supabase credentials are not configured for this static build.');
  }
  return createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

function createStaticUserClient(accessToken: string): SupabaseClient {
  const cfg = getStaticSupabaseConfig();
  if (!cfg) {
    throw new Error('Supabase credentials are not configured for this static build.');
  }
  return createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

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

function mapSupabaseUser(user: User): AuthUser {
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

function assertSafeHttpUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL must begin with https:// or http://');
  }
  return trimmed;
}

export function getStaticConfigStatus(): ConfigStatusResponse {
  return {
    configured: getStaticSupabaseConfig() !== null,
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

export async function staticRegisterAccount(data: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const supabase = createStaticAuthClient();
  const { data: result, error } = await supabase.auth.signUp({
    email: data.email.trim(),
    password: data.password,
    options: {
      data: {
        full_name: data.fullName.trim(),
      },
    },
  });
  if (error || !result.user) {
    throw new Error(error?.message || 'Unable to create account.');
  }
  if (!result.session) {
    return {
      user: mapSupabaseUser(result.user),
      accessToken: null,
      refreshToken: null,
      requiresEmailConfirmation: true,
      message: 'Account created. Check your inbox to confirm your address before signing in.',
    };
  }
  return {
    user: mapSupabaseUser(result.user),
    accessToken: result.session.access_token,
    refreshToken: result.session.refresh_token,
    requiresEmailConfirmation: false,
  };
}

export async function staticLoginAccount(data: {
  identifier: string;
  password: string;
}): Promise<AuthResponse> {
  const trimmed = data.identifier.trim();
  if (staticPocCred && (trimmed === staticPocCred.username || trimmed === `${staticPocCred.username}@poc.local`)) {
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

  if (!getStaticSupabaseConfig()) {
    throw new Error(
      staticPocCred === null
        ? 'Set up a PoC testing account below or configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
        : 'Invalid username or password.'
    );
  }

  if (!trimmed.includes('@')) {
    throw new Error('Invalid username or password.');
  }

  const supabase = createStaticAuthClient();
  const { data: result, error } = await supabase.auth.signInWithPassword({
    email: trimmed,
    password: data.password,
  });

  if (error || !result.session || !result.user) {
    throw new Error(error?.message || 'Invalid email or password.');
  }

  return {
    user: mapSupabaseUser(result.user),
    accessToken: result.session.access_token,
    refreshToken: result.session.refresh_token,
  };
}

export async function staticRefreshAuthSession(refreshToken: string): Promise<AuthResponse> {
  const supabase = createStaticAuthClient();
  const { data: result, error } = await supabase.auth.refreshSession({
    refresh_token: refreshToken,
  });
  if (error || !result.session || !result.user) {
    throw new Error('Unable to refresh session.');
  }
  return {
    user: mapSupabaseUser(result.user),
    accessToken: result.session.access_token,
    refreshToken: result.session.refresh_token,
  };
}

export async function staticLogoutAccount(token: string | null): Promise<{ ok: boolean }> {
  if (token && token === staticPocSessionToken) {
    staticPocSessionToken = null;
    return { ok: true };
  }
  if (token && getStaticSupabaseConfig()) {
    try {
      const supabase = createStaticUserClient(token);
      await supabase.auth.signOut();
    } catch {
      // Ignore signOut transport errors
    }
  }
  return { ok: true };
}

function isStaticPocToken(token: string): boolean {
  return Boolean(staticPocSessionToken && token === staticPocSessionToken);
}

export async function staticFetchApps(token: string): Promise<{ apps: LauncherApp[] }> {
  if (isStaticPocToken(token)) {
    return {
      apps: Array.from(staticPocApps.values()).sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
      ),
    };
  }
  const supabase = createStaticUserClient(token);
  const { data: userRes, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userRes.user) {
    throw new Error('Session expired or invalid.');
  }
  const { data, error } = await supabase
    .from('applications')
    .select('*')
    .eq('user_id', userRes.user.id)
    .order('created_at', { ascending: false });

  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') {
      const schemaErr = new Error(
        'The applications table was not found in your Supabase project. Run supabase/schema.sql in your Supabase SQL Editor.'
      ) as Error & { code?: string };
      schemaErr.code = 'SCHEMA_MISSING';
      throw schemaErr;
    }
    throw new Error('Failed to load applications.');
  }

  return { apps: ((data ?? []) as ApplicationRow[]).map(mapAppRow) };
}

export async function staticCreateApp(
  token: string,
  payload: AppInputPayload
): Promise<{ app: LauncherApp }> {
  const safeUrl = assertSafeHttpUrl(payload.url);
  if (isStaticPocToken(token)) {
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

  const supabase = createStaticUserClient(token);
  const { data: userRes, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userRes.user) {
    throw new Error('Session expired or invalid.');
  }

  const { data, error } = await supabase
    .from('applications')
    .insert({
      user_id: userRes.user.id,
      name: payload.name.trim(),
      url: safeUrl,
      category: payload.category.trim(),
      description: payload.description.trim(),
      icon_key: payload.iconKey,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error('Failed to create application.');
  }
  return { app: mapAppRow(data as ApplicationRow) };
}

export async function staticUpdateApp(
  token: string,
  id: string,
  payload: Partial<AppInputPayload>
): Promise<{ app: LauncherApp }> {
  const safeUrl = payload.url !== undefined ? assertSafeHttpUrl(payload.url) : undefined;
  if (isStaticPocToken(token)) {
    const existing = staticPocApps.get(id);
    if (!existing) throw new Error('Application not found.');
    const updated: LauncherApp = {
      ...existing,
      ...payload,
      url: safeUrl ?? existing.url,
      updatedAt: new Date().toISOString(),
    };
    staticPocApps.set(id, updated);
    return { app: updated };
  }

  const supabase = createStaticUserClient(token);
  const { data: userRes, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userRes.user) {
    throw new Error('Session expired or invalid.');
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (payload.name !== undefined) updates.name = payload.name.trim();
  if (safeUrl !== undefined) updates.url = safeUrl;
  if (payload.category !== undefined) updates.category = payload.category.trim();
  if (payload.description !== undefined) updates.description = payload.description.trim();
  if (payload.iconKey !== undefined) updates.icon_key = payload.iconKey;

  const { data, error } = await supabase
    .from('applications')
    .update(updates)
    .eq('id', id)
    .eq('user_id', userRes.user.id)
    .select('*')
    .maybeSingle();

  if (error || !data) {
    throw new Error('Failed to update application.');
  }
  return { app: mapAppRow(data as ApplicationRow) };
}

export async function staticDeleteApp(
  token: string,
  id: string
): Promise<{ deletedId: string }> {
  if (isStaticPocToken(token)) {
    if (!staticPocApps.delete(id)) throw new Error('Application not found.');
    return { deletedId: id };
  }

  const supabase = createStaticUserClient(token);
  const { data: userRes, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userRes.user) {
    throw new Error('Session expired or invalid.');
  }

  const { data, error } = await supabase
    .from('applications')
    .delete()
    .eq('id', id)
    .eq('user_id', userRes.user.id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    throw new Error('Application not found.');
  }
  return { deletedId: data.id };
}

export async function staticRecordAppLaunch(
  token: string,
  id: string
): Promise<{ app: LauncherApp }> {
  if (isStaticPocToken(token)) {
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

  const supabase = createStaticUserClient(token);
  const { data: userRes, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userRes.user) {
    throw new Error('Session expired or invalid.');
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('applications')
    .select('id, launch_count')
    .eq('id', id)
    .eq('user_id', userRes.user.id)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new Error('Application not found.');
  }

  const nextCount = (typeof existing.launch_count === 'number' ? existing.launch_count : 0) + 1;
  const { data: updated, error: updateErr } = await supabase
    .from('applications')
    .update({
      launch_count: nextCount,
      last_launched_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('user_id', userRes.user.id)
    .select('*')
    .single();

  if (updateErr || !updated) {
    throw new Error('Failed to record launch.');
  }
  return { app: mapAppRow(updated as ApplicationRow) };
}
