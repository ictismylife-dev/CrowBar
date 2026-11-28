import { createClient } from '@neon/neon-js';

export type ConnectionConfig = { authUrl: string; dataApiUrl: string };

const configKey = 'crowbar:connection';

export function validateConnection(config: ConnectionConfig): string | null {
  for (const [label, value] of [['Neon Auth', config.authUrl], ['Data API', config.dataApiUrl]]) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.search || url.hash) {
        return `${label} must be an HTTPS service URL without credentials, query parameters, or a fragment.`;
      }
    } catch {
      return `Enter a valid HTTPS ${label} service URL.`;
    }
  }
  return null;
}

function readDeploymentConnection(): { config: ConnectionConfig | null; error: string } {
  const authUrl = import.meta.env.VITE_NEON_AUTH_URL?.trim();
  const dataApiUrl = import.meta.env.VITE_NEON_DATA_API_URL?.trim();
  if (!authUrl && !dataApiUrl) return { config: null, error: '' };
  if (!authUrl || !dataApiUrl) return { config: null, error: 'Both deployment service URLs must be configured.' };
  const config = { authUrl, dataApiUrl };
  const error = validateConnection(config);
  return { config: error ? null : config, error: error ?? '' };
}

function readConnection(): { config: ConnectionConfig | null; error: string; hasBrowserConnection: boolean } {
  let hasBrowserConnection = false;
  try {
    const saved = localStorage.getItem(configKey);
    if (saved !== null) {
      hasBrowserConnection = true;
      const parsed: unknown = JSON.parse(saved);
      if (typeof parsed !== 'object' || parsed === null || !('authUrl' in parsed) ||
          typeof parsed.authUrl !== 'string' || !('dataApiUrl' in parsed) || typeof parsed.dataApiUrl !== 'string') {
        throw new Error('The saved connection is invalid. Enter the service URLs again.');
      }
      const config = { authUrl: parsed.authUrl, dataApiUrl: parsed.dataApiUrl };
      const error = validateConnection(config);
      if (error) return { config: null, error, hasBrowserConnection };
      return { config, error: '', hasBrowserConnection };
    }
  } catch (cause) {
    return { config: null, error: `Unable to read the saved connection: ${cause instanceof Error ? cause.message : 'Browser storage is unavailable.'}`, hasBrowserConnection };
  }

  return { ...readDeploymentConnection(), hasBrowserConnection };
}

export function saveConnection(config: ConnectionConfig): void {
  const error = validateConnection(config);
  if (error) throw new Error(error);
  localStorage.setItem(configKey, JSON.stringify(config));
}

export function resetBrowserConnection(): void {
  localStorage.removeItem(configKey);
}

export function useDeploymentConnection(): void {
  const deployment = readDeploymentConnection();
  if (!deployment.config) throw new Error(deployment.error || 'The deployment does not contain Neon service URLs yet.');
  resetBrowserConnection();
}

const connection = readConnection();
export const connectionConfig = connection.config;
export const connectionError = connection.error;
export const hasBrowserConnection = connection.hasBrowserConnection;
export const neon = connectionConfig
  ? createClient({
      auth: { url: connectionConfig.authUrl },
      dataApi: { url: connectionConfig.dataApiUrl }
    })
  : null;
