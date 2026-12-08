import { Signer } from '@aws-sdk/rds-signer';
import { Pool, type PoolConfig } from 'pg';

export type RdsAuthMode = 'iam' | 'password';

export const DEFAULT_RDS_REGION = 'eu-north-1';
export const DEFAULT_RDS_HOST = 'crowbar-instance-1.ch8m6ay60680.eu-north-1.rds.amazonaws.com';
export const DEFAULT_RDS_PORT = 5432;
export const DEFAULT_RDS_DATABASE = 'postgres';
export const DEFAULT_RDS_USER = 'crowbar_db';

export interface RdsEnvConfig {
  authMode: RdsAuthMode;
  region?: string;
  host: string;
  port: number;
  database: string;
  user: string;
  password?: string;
  ssl: PoolConfig['ssl'];
}

declare global {
  var _crowbarRdsPool: Pool | undefined;
}

export function getRdsEnvConfig(): RdsEnvConfig | null {
  const host = process.env.RDS_HOST?.trim() || DEFAULT_RDS_HOST;
  const user = process.env.RDS_USER?.trim() || DEFAULT_RDS_USER;
  const database = process.env.RDS_DATABASE?.trim() || DEFAULT_RDS_DATABASE;
  const password = process.env.RDS_PASSWORD;
  const region =
    process.env.RDS_REGION?.trim() || process.env.AWS_REGION?.trim() || DEFAULT_RDS_REGION;
  const explicitMode = process.env.RDS_AUTH_MODE?.trim().toLowerCase();

  let authMode: RdsAuthMode;
  if (explicitMode === 'password') {
    if (!password) {
      return null;
    }
    authMode = 'password';
  } else if (explicitMode === 'iam') {
    authMode = 'iam';
  } else if (password) {
    authMode = 'password';
  } else {
    authMode = 'iam';
  }

  const parsedPort = Number(process.env.RDS_PORT || String(DEFAULT_RDS_PORT));
  const port =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
      ? parsedPort
      : DEFAULT_RDS_PORT;

  const sslSetting = (process.env.RDS_SSL ?? 'true').trim().toLowerCase();
  const forceSsl = authMode === 'iam';
  let ssl: PoolConfig['ssl'] = false;

  if (forceSsl || (sslSetting !== 'false' && sslSetting !== '0' && sslSetting !== 'disable')) {
    const caCert = process.env.RDS_CA_CERT?.replace(/\\n/g, '\n').trim();
    const rejectUnauthorized =
      (process.env.RDS_SSL_REJECT_UNAUTHORIZED ?? (caCert ? 'true' : 'false'))
        .trim()
        .toLowerCase() === 'true';

    ssl = caCert ? { ca: caCert, rejectUnauthorized } : { rejectUnauthorized };
  }

  return {
    authMode,
    region,
    host,
    port,
    database,
    user,
    password: authMode === 'password' ? password : undefined,
    ssl,
  };
}

export function isRdsConfigured(): boolean {
  return getRdsEnvConfig() !== null;
}

export function getRdsPool(): Pool {
  const cfg = getRdsEnvConfig();
  if (!cfg) {
    throw new Error('RDS_NOT_CONFIGURED');
  }

  if (!global._crowbarRdsPool) {
    let passwordProvider: string | (() => Promise<string>);

    if (cfg.authMode === 'iam') {
      const signer = new Signer({
        region: cfg.region!,
        hostname: cfg.host,
        port: cfg.port,
        username: cfg.user,
      });
      // pg.Pool invokes this async provider per new physical connection so 15-minute IAM tokens stay fresh
      passwordProvider = () => signer.getAuthToken();
    } else {
      passwordProvider = cfg.password!;
    }

    global._crowbarRdsPool = new Pool({
      host: cfg.host,
      port: cfg.port,
      database: cfg.database,
      user: cfg.user,
      password: passwordProvider,
      ssl: cfg.ssl,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });

    global._crowbarRdsPool.on('error', (err) => {
      console.error('Unexpected error on idle AWS RDS pool client:', err.message);
    });
  }

  return global._crowbarRdsPool;
}

export function isPgSchemaMissingError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  return code === '42P01';
}

export function isPgUniqueViolationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  return code === '23505';
}

export function isAwsCredentialsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name ?? '';
  const message = (err as { message?: string }).message ?? '';
  return (
    name === 'CredentialsProviderError' ||
    message.includes('Could not load credentials from any providers')
  );
}
