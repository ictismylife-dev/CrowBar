import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('platform administrators manage the platform without workspace access', async () => {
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
    for (const migration of ['0001_crowbar_core.sql', '0002_installation_setup.sql', '0003_platform_maintenance.sql']) {
      await exec(await readFile(`db/migrations/${migration}`, 'utf8'));
    }

    await exec(`INSERT INTO public.platform_admins(user_id) VALUES ('owner')`);
    await exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'owner'`);
    const workspaceId = (await rows(`SELECT public.create_workspace('Private workspace') AS id`))[0].id;
    await rows(`INSERT INTO public.projects(workspace_id, name) VALUES ('${workspaceId}', 'Private project')`);
    await denied(`SELECT public.list_maintenance_admins()`, /authorization/);
    await denied(`SELECT public.add_maintenance_admin('owner')`, /authorization/);

    await exec(`RESET ROLE`);
    await denied(`INSERT INTO public.platform_maintenance_admins(user_id) VALUES ('owner')`, /workspace member/);
    await exec(`INSERT INTO public.platform_maintenance_admins(user_id) VALUES ('support')`);
    await exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'support'`);
    assert.deepEqual(await rows(`SELECT * FROM public.get_installation_status()`), [
      { setup_complete: false, is_platform_admin: false, is_maintenance_admin: true }
    ]);
    await rows(`SELECT public.complete_platform_setup()`);
    await denied(`SELECT public.complete_platform_setup()`, /already been completed/);
    assert.deepEqual(await rows(`SELECT * FROM public.workspaces`), []);
    assert.deepEqual(await rows(`SELECT * FROM public.workspace_members`), []);
    assert.deepEqual(await rows(`SELECT * FROM public.projects`), []);
    await denied(`INSERT INTO public.projects(workspace_id, name) VALUES ('${workspaceId}', 'Unauthorized')`, /row-level security/);
    assert.deepEqual(await rows(`UPDATE public.projects SET name = 'Unauthorized' RETURNING id`), []);
    assert.deepEqual(await rows(`DELETE FROM public.workspaces RETURNING id`), []);
    await denied(`SELECT public.create_workspace('Unauthorized')`, /cannot create workspace/);
    await denied(`SELECT * FROM public.platform_maintenance_admins`, /permission denied/);
    await denied(`SELECT public.add_maintenance_admin('owner')`, /workspace member/);
    await rows(`SELECT public.add_maintenance_admin('support2')`);
    assert.deepEqual((await rows(`SELECT user_id FROM public.list_maintenance_admins() ORDER BY user_id`)).map((row) => row.user_id), ['support', 'support2']);
    await denied(`SELECT public.remove_maintenance_admin('support')`, /own platform administrator/);
    await rows(`SELECT public.remove_maintenance_admin('support2')`);
    await denied(`SELECT public.remove_maintenance_admin('support2')`, /not found/);

    await exec(`RESET ROLE`);
    await denied(`INSERT INTO public.workspace_members(workspace_id, user_id, role) VALUES ('${workspaceId}', 'support', 'owner')`, /cannot be a workspace member/);
    await exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'owner'`);
    assert.equal((await rows(`SELECT * FROM public.workspaces`)).length, 1);
    assert.equal((await rows(`SELECT * FROM public.projects`)).length, 1);
    assert.deepEqual(await rows(`SELECT * FROM public.get_installation_status()`), [
      { setup_complete: true, is_platform_admin: true, is_maintenance_admin: false }
    ]);
    await denied(`SELECT public.add_maintenance_admin('someone')`, /authorization/);
    await exec(`RESET ROLE; SET ROLE anonymous`);
    await denied(`SELECT public.list_maintenance_admins()`, /permission denied/);
    await denied(`SELECT public.complete_platform_setup()`, /permission denied/);
  } finally {
    await db.close();
  }
});

test('upgrading preserves legacy setup administrators and memberships', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE authenticated;
      CREATE ROLE anonymous;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql
        AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '') $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
    `);
    for (const migration of ['0001_crowbar_core.sql', '0002_installation_setup.sql']) {
      await db.exec(await readFile(`db/migrations/${migration}`, 'utf8'));
    }
    await db.exec(`INSERT INTO public.platform_admins(user_id) VALUES ('legacy')`);
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'legacy'`);
    await db.query(`SELECT public.create_workspace('Existing workspace')`);
    await db.exec(`RESET ROLE`);
    await db.exec(await readFile('db/migrations/0003_platform_maintenance.sql', 'utf8'));
    await db.exec(`SET ROLE authenticated`);
    assert.deepEqual((await db.query(`SELECT role FROM public.workspace_members`)).rows, [{ role: 'owner' }]);
    assert.deepEqual((await db.query(`SELECT * FROM public.get_installation_status()`)).rows, [
      { setup_complete: false, is_platform_admin: true, is_maintenance_admin: false }
    ]);
    await db.query(`SELECT public.complete_platform_setup()`);
    assert.equal((await db.query(`SELECT * FROM public.workspaces`)).rows.length, 1);
  } finally {
    await db.close();
  }
});

test('creator access is denied after a former member becomes a platform administrator', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE authenticated;
      CREATE ROLE anonymous;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql
        AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '') $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
    `);
    for (const migration of ['0001_crowbar_core.sql', '0002_installation_setup.sql', '0003_platform_maintenance.sql']) {
      await db.exec(await readFile(`db/migrations/${migration}`, 'utf8'));
    }
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'former-owner'`);
    const workspaceId = (await db.query(`SELECT public.create_workspace('Former workspace') AS id`)).rows[0].id;
    await db.exec(`RESET ROLE; DELETE FROM public.workspace_members WHERE user_id = 'former-owner'`);
    await db.exec(`INSERT INTO public.platform_maintenance_admins(user_id) VALUES ('former-owner')`);
    await db.exec(`SET ROLE authenticated`);
    assert.deepEqual((await db.query(`SELECT * FROM public.workspaces WHERE id = '${workspaceId}'`)).rows, []);
  } finally {
    await db.close();
  }
});

test('only platform administrators can view limited user and workspace directories', async () => {
  const db = new PGlite();
  const rows = async (sql) => (await db.query(sql)).rows;
  const denied = (sql, message) => assert.rejects(() => db.query(sql), message);
  try {
    await db.exec(`
      CREATE ROLE authenticated;
      CREATE ROLE anonymous;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql
        AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '') $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE SCHEMA neon_auth;
      CREATE TABLE neon_auth."user" (id text PRIMARY KEY, name text NOT NULL, email text NOT NULL);
      INSERT INTO neon_auth."user" VALUES
        ('support', 'Support', 'support@example.invalid'),
        ('owner', 'Owner', 'owner@example.invalid');
    `);
    for (const migration of ['0001_crowbar_core.sql', '0002_installation_setup.sql', '0003_platform_maintenance.sql', '0004_platform_directory.sql']) {
      await db.exec(await readFile(`db/migrations/${migration}`, 'utf8'));
    }
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'owner'`);
    const workspaceId = (await rows(`SELECT public.create_workspace('Private workspace') AS id`))[0].id;
    await rows(`INSERT INTO public.projects(workspace_id, name) VALUES ('${workspaceId}', 'Private project')`);
    await denied('SELECT * FROM public.list_platform_users()', /authorization/);
    await denied('SELECT * FROM public.list_platform_workspaces()', /authorization/);
    await db.exec(`RESET ROLE; INSERT INTO public.platform_maintenance_admins(user_id) VALUES ('support'); SET ROLE authenticated; SET request.jwt.claim.sub = 'support'`);
    assert.deepEqual(await rows('SELECT * FROM public.list_platform_users()'), [
      { user_id: 'owner', name: 'Owner', email: 'owner@example.invalid' },
      { user_id: 'support', name: 'Support', email: 'support@example.invalid' }
    ]);
    assert.deepEqual(await rows('SELECT * FROM public.list_platform_workspaces()'), [
      { workspace_id: workspaceId, name: 'Private workspace' }
    ]);
    assert.deepEqual(await rows('SELECT * FROM public.workspaces'), []);
    assert.deepEqual(await rows('SELECT * FROM public.workspace_members'), []);
    assert.deepEqual(await rows('SELECT * FROM public.projects'), []);
    await denied('SELECT * FROM neon_auth."user"', /permission denied/);
    await db.exec('RESET ROLE; SET ROLE anonymous');
    await denied('SELECT * FROM public.list_platform_users()', /permission denied/);
    await denied('SELECT * FROM public.list_platform_workspaces()', /permission denied/);
  } finally {
    await db.close();
  }
});
