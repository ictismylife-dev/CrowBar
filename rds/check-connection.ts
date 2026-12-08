import 'dotenv/config';
import { getRdsEnvConfig, getRdsPool } from '../src/server/rds.ts';

async function main(): Promise<void> {
  const cfg = getRdsEnvConfig();
  if (!cfg) {
    throw new Error('AWS RDS configuration is incomplete.');
  }

  console.log(
    `Connecting to ${cfg.host}:${cfg.port}/${cfg.database} as ${cfg.user} (${cfg.authMode.toUpperCase()} auth)...`
  );

  const pool = getRdsPool();
  try {
    const res = await pool.query<{ version: string }>('SELECT version()');
    console.log(res.rows[0]?.version);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Database connection check failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
