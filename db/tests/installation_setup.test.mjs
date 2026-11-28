import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('installation setup requires an authorized administrator and an owned workspace', async () => {
  const db = new PGlite();
  const exec = (sql) => db.exec(sql);
  const rows = async (sql) => (await db.query(sql)).rows;
  const denied = (sql, message) => assert.rejects(() => db.query(sql), message);

  try {
    await exec(`
      CREATE ROLE authenticated;
      CREATE ROLE anonymous;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql
        AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '') $$;
      GRANT USAGE ON SCHEMA auth TO authenticated, anonymous;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated, anonymous;
    `);
    await exec(await readFile('db/migrations/0001_crowbar_core.sql', 'utf8'));
    await exec(await readFile('db/migrations/0002_installation_setup.sql', 'utf8'));
    await exec(`INSERT INTO public.platform_admins(user_id) VALUES ('admin')`);

    await exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'member'`);
    assert.deepEqual(await rows('SELECT * FROM public.get_installation_status()'), [
      { setup_complete: false, is_platform_admin: false }
    ]);
    await denied(`INSERT INTO public.platform_admins(user_id) VALUES ('member')`, /permission denied/);
    await denied(`SELECT public.complete_installation_setup('00000000-0000-0000-0000-000000000000')`, /administrator/);
    const otherId = (await rows(`SELECT public.create_workspace('Other workspace') AS id`))[0].id;

    await exec(`SET request.jwt.claim.sub = 'admin'`);
    assert.deepEqual(await rows('SELECT * FROM public.get_installation_status()'), [
      { setup_complete: false, is_platform_admin: true }
    ]);
    assert.equal((await rows(`SELECT * FROM public.workspaces WHERE id = '${otherId}'`)).length, 0);
    await denied(`SELECT public.complete_installation_setup('${otherId}')`, /must own/);
    await exec(`RESET ROLE; INSERT INTO public.workspace_members(workspace_id, user_id, role) VALUES ('${otherId}', 'admin', 'editor'); SET ROLE authenticated`);
    await denied(`SELECT public.complete_installation_setup('${otherId}')`, /must own/);
    const ownerId = (await rows(`SELECT public.create_workspace('Owner workspace') AS id`))[0].id;
    await rows(`SELECT public.complete_installation_setup('${ownerId}')`);
    await denied(`SELECT public.complete_installation_setup('${ownerId}')`, /already been completed/);

    await exec(`SET request.jwt.claim.sub = 'member'`);
    assert.deepEqual(await rows('SELECT * FROM public.get_installation_status()'), [
      { setup_complete: true, is_platform_admin: false }
    ]);
    assert.equal((await rows(`SELECT * FROM public.workspaces WHERE id = '${ownerId}'`)).length, 0);
    await denied('SELECT * FROM public.platform_admins', /permission denied/);
    await exec(`SET request.jwt.claim.sub = ''`);
    await denied('SELECT * FROM public.get_installation_status()', /Authentication is required/);
    await exec('RESET ROLE; SET ROLE anonymous');
    await denied('SELECT * FROM public.get_installation_status()', /permission denied/);
    await denied('SELECT * FROM public.installation_setup', /permission denied/);
  } finally {
    await db.close();
  }
});
