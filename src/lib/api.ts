import type { AppInputPayload, AuthUser, LauncherApp } from '../shared/types.ts';
import {
  getStaticConfigStatus,
  staticClaimPocAdmin,
  staticCreateApp,
  staticDeleteApp,
  staticFetchApps,
  staticLoginAccount,
  staticLogoutAccount,
  staticRecordAppLaunch,
  staticRegisterAccount,
  staticUpdateApp,
} from './static-client.ts';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface AuthResponse {
  user: AuthUser;
  accessToken: string | null;
  refreshToken: string | null;
  requiresEmailConfirmation?: boolean;
  message?: string;
}

export interface ConfigStatusResponse {
  configured: boolean;
  provider?: 'aws-rds';
  pocClaimable: boolean;
  pocReady: boolean;
}

type BackendMode = 'server' | 'static';
let resolvedBackendMode: BackendMode | null = null;
let modeDetectionPromise: Promise<BackendMode> | null = null;

function getApiBasePrefix(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (!configured) {
    return '.';
  }
  try {
    const parsed = new URL(configured);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return configured.replace(/\/+$/, '');
    }
  } catch {
    // Ignore invalid VITE_API_BASE_URL and use relative origin
  }
  return '.';
}

function buildApiUrl(route: string): string {
  const base = getApiBasePrefix();
  const normalizedRoute = route.startsWith('/') ? route : `/${route}`;
  return `${base}${normalizedRoute}`;
}

async function ensureBackendMode(): Promise<BackendMode> {
  if (resolvedBackendMode) {
    return resolvedBackendMode;
  }
  if (!modeDetectionPromise) {
    modeDetectionPromise = (async () => {
      try {
        const res = await fetch(buildApiUrl('/api/config/status'), {
          headers: { Accept: 'application/json' },
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          resolvedBackendMode = 'server';
          return 'server';
        }
      } catch {
        // Static host or offline
      }
      resolvedBackendMode = 'static';
      return 'static';
    })();
  }
  return modeDetectionPromise;
}

async function requestJson<T>(
  route: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(buildApiUrl(route), {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      typeof payload.error === 'string' ? payload.error : 'Request failed',
      response.status,
      typeof payload.code === 'string' ? payload.code : undefined
    );
  }

  return payload as T;
}

function wrapStaticError(err: unknown): never {
  if (err instanceof ApiError) throw err;
  const typed = err as Error & { code?: string };
  throw new ApiError(typed.message || 'Request failed', 400, typed.code);
}

export async function getConfigStatus(): Promise<ConfigStatusResponse> {
  const mode = await ensureBackendMode();
  if (mode === 'static') {
    return getStaticConfigStatus();
  }
  return requestJson<ConfigStatusResponse>('/api/config/status');
}

export async function claimPocAdminAccount(data: {
  username: string;
  password: string;
}): Promise<AuthResponse> {
  const mode = await ensureBackendMode();
  if (mode === 'static') {
    try {
      return await staticClaimPocAdmin(data.username, data.password);
    } catch (err) {
      wrapStaticError(err);
    }
  }
  return requestJson<AuthResponse>('/api/auth/poc-setup', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function registerAccount(data: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const mode = await ensureBackendMode();
  if (mode === 'static') {
    try {
      return await staticRegisterAccount();
    } catch (err) {
      wrapStaticError(err);
    }
  }
  return requestJson<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function loginAccount(data: {
  identifier: string;
  password: string;
}): Promise<AuthResponse> {
  const mode = await ensureBackendMode();
  if (mode === 'static') {
    try {
      return await staticLoginAccount(data);
    } catch (err) {
      wrapStaticError(err);
    }
  }
  return requestJson<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function logoutAccount(token: string | null): Promise<{ ok: boolean }> {
  const mode = await ensureBackendMode();
  if (mode === 'static') {
    return staticLogoutAccount(token);
  }
  return requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token);
}

export async function fetchApps(token: string): Promise<{ apps: LauncherApp[] }> {
  const mode = await ensureBackendMode();
  if (mode === 'static') {
    try {
      return await staticFetchApps(token);
    } catch (err) {
      wrapStaticError(err);
    }
  }
  return requestJson<{ apps: LauncherApp[] }>('/api/apps', {}, token);
}

export async function createApp(
  token: string,
  payload: AppInputPayload
): Promise<{ app: LauncherApp }> {
  const mode = await ensureBackendMode();
  if (mode === 'static') {
    try {
      return await staticCreateApp(token, payload);
    } catch (err) {
      wrapStaticError(err);
    }
  }
  return requestJson<{ app: LauncherApp }>(
    '/api/apps',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function updateApp(
  token: string,
  id: string,
  payload: Partial<AppInputPayload>
): Promise<{ app: LauncherApp }> {
  const mode = await ensureBackendMode();
  if (mode === 'static') {
    try {
      return await staticUpdateApp(token, id, payload);
    } catch (err) {
      wrapStaticError(err);
    }
  }
  return requestJson<{ app: LauncherApp }>(
    `/api/apps/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function deleteApp(token: string, id: string): Promise<{ deletedId: string }> {
  const mode = await ensureBackendMode();
  if (mode === 'static') {
    try {
      return await staticDeleteApp(token, id);
    } catch (err) {
      wrapStaticError(err);
    }
  }
  return requestJson<{ deletedId: string }>(
    `/api/apps/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  );
}

export async function recordAppLaunch(
  token: string,
  id: string
): Promise<{ app: LauncherApp }> {
  const mode = await ensureBackendMode();
  if (mode === 'static') {
    try {
      return await staticRecordAppLaunch(token, id);
    } catch (err) {
      wrapStaticError(err);
    }
  }
  return requestJson<{ app: LauncherApp }>(
    `/api/apps/${encodeURIComponent(id)}/launch`,
    { method: 'POST' },
    token
  );
}
