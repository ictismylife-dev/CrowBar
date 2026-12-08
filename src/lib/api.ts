import type { AppInputPayload, AuthUser, LauncherApp } from '../shared/types.ts';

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

async function requestJson<T>(
  url: string,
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

  const response = await fetch(url, {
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

export interface ConfigStatusResponse {
  configured: boolean;
  pocClaimable: boolean;
  pocReady: boolean;
}

export function getConfigStatus() {
  return requestJson<ConfigStatusResponse>('/api/config/status');
}

export function claimPocAdminAccount(data: { username: string; password: string }) {
  return requestJson<AuthResponse>('/api/auth/poc-setup', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function registerAccount(data: { fullName: string; email: string; password: string }) {
  return requestJson<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function loginAccount(data: { identifier: string; password: string }) {
  return requestJson<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function refreshAuthSession(refreshToken: string) {
  return requestJson<AuthResponse>('/api/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });
}

export function logoutAccount(token: string | null) {
  return requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token);
}

export function fetchApps(token: string) {
  return requestJson<{ apps: LauncherApp[] }>('/api/apps', {}, token);
}

export function createApp(token: string, payload: AppInputPayload) {
  return requestJson<{ app: LauncherApp }>(
    '/api/apps',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function updateApp(token: string, id: string, payload: Partial<AppInputPayload>) {
  return requestJson<{ app: LauncherApp }>(
    `/api/apps/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function deleteApp(token: string, id: string) {
  return requestJson<{ deletedId: string }>(
    `/api/apps/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  );
}

export function recordAppLaunch(token: string, id: string) {
  return requestJson<{ app: LauncherApp }>(
    `/api/apps/${encodeURIComponent(id)}/launch`,
    { method: 'POST' },
    token
  );
}
