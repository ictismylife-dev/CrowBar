import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('workspace apps are owner-managed, isolated, and preserve module data', async () => {
  const db = new PGlite();
  const query = (sql, params = []) => db.query(sql, params);
  try {
    await db.exec(`
      CREATE ROLE authenticated;
      CREATE ROLE anonymous;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql
        AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '') $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE SCHEMA neon_auth;
      CREATE TABLE neon_auth."user" (id text PRIMARY KEY);
    `);
    for (const migration of ['0001_crowbar_core.sql', '0002_installation_setup.sql', '0003_platform_maintenance.sql', '0005_workspace_invitations.sql', '0006_workspace_apps.sql']) {
      await db.exec(await readFile(`db/migrations/${migration}`, 'utf8'));
    }
    await db.exec(`
      INSERT INTO public.app_catalog VALUES ('example');
      CREATE TABLE public.example_data (
        workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
        content text NOT NULL
      );
      ALTER TABLE public.example_data ENABLE ROW LEVEL SECURITY;
      CREATE POLICY example_read ON public.example_data FOR SELECT TO authenticated
        USING (public.is_workspace_app_enabled(workspace_id, 'example'));
      CREATE POLICY example_write ON public.example_data FOR INSERT TO authenticated
        WITH CHECK (
          public.is_workspace_app_enabled(workspace_id, 'example')
          AND EXISTS (SELECT 1 FROM public.workspace_members m
            WHERE m.workspace_id = example_data.workspace_id AND m.user_id = auth.user_id()
              AND m.role IN ('owner', 'editor'))
        );
      GRANT SELECT, INSERT ON public.example_data TO authenticated;
      SET ROLE authenticated; SET request.jwt.claim.sub = 'owner';
    `);
    const first = (await query(`SELECT public.create_workspace('First') AS id`)).rows[0].id;
    await db.exec(`SET request.jwt.claim.sub = 'other-owner'`);
    const second = (await query(`SELECT public.create_workspace('Second') AS id`)).rows[0].id;
    await db.exec(`RESET ROLE`);
    await query(`INSERT INTO public.workspace_members(workspace_id, user_id, role) VALUES ($1, 'editor', 'editor'), ($1, 'viewer', 'viewer')`, [first]);
    await db.exec(`INSERT INTO public.platform_maintenance_admins(user_id) VALUES ('admin'); SET ROLE authenticated; SET request.jwt.claim.sub = 'owner'`);

    await assert.rejects(() => query(`SELECT public.set_workspace_app_enabled($1, 'allocat', true)`, [first]), /not available/);
    await assert.rejects(() => query(`SELECT public.set_workspace_app_enabled($1, 'example', NULL)`, [first]), /state is required/);
    await assert.rejects(() => query(`INSERT INTO public.workspace_apps(workspace_id, app_id) VALUES ($1, 'example')`, [first]), /permission denied/);
    await assert.rejects(() => query(`INSERT INTO public.app_catalog VALUES ('untrusted')`), /permission denied/);
    await query(`SELECT public.set_workspace_app_enabled($1, 'example', true)`, [first]);
    await query(`SELECT public.set_workspace_app_enabled($1, 'example', true)`, [first]);
    assert.deepEqual((await query(`SELECT * FROM public.list_workspace_apps($1)`, [first])).rows, [{ app_id: 'example' }]);
    await query(`INSERT INTO public.example_data VALUES ($1, 'First secret')`, [first]);
    await assert.rejects(() => query(`INSERT INTO public.example_data VALUES ($1, 'Denied')`, [second]), /row-level security/);
    await assert.rejects(() => query(`SELECT * FROM public.list_workspace_apps($1)`, [second]), /membership is required/);

    await db.exec(`SET request.jwt.claim.sub = 'editor'`);
    assert.deepEqual((await query(`SELECT content FROM public.example_data`)).rows, [{ content: 'First secret' }]);
    await query(`INSERT INTO public.example_data VALUES ($1, 'Editor data')`, [first]);
    await assert.rejects(() => query(`SELECT public.set_workspace_app_enabled($1, 'example', false)`, [first]), /owner authorization/);
    await db.exec(`SET request.jwt.claim.sub = 'viewer'`);
    assert.equal((await query(`SELECT content FROM public.example_data`)).rows.length, 2);
    await assert.rejects(() => query(`INSERT INTO public.example_data VALUES ($1, 'Denied')`, [first]), /row-level security/);
    await assert.rejects(() => query(`SELECT public.set_workspace_app_enabled($1, 'example', false)`, [first]), /owner authorization/);

    await db.exec(`SET request.jwt.claim.sub = 'other-owner'`);
    await query(`SELECT public.set_workspace_app_enabled($1, 'example', true)`, [second]);
    await query(`INSERT INTO public.example_data VALUES ($1, 'Second secret')`, [second]);
    assert.deepEqual((await query(`SELECT content FROM public.example_data`)).rows, [{ content: 'Second secret' }]);
    await db.exec(`RESET ROLE`);
    await query(`INSERT INTO public.workspace_members(workspace_id, user_id, role) VALUES ($1, 'owner', 'viewer')`, [second]);
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'owner'`);
    assert.deepEqual((await query(`SELECT content FROM public.example_data WHERE workspace_id = $1`, [first])).rows.map((row) => row.content).sort(), ['Editor data', 'First secret']);
    assert.deepEqual((await query(`SELECT content FROM public.example_data WHERE workspace_id = $1`, [second])).rows, [{ content: 'Second secret' }]);
    await query(`SELECT public.set_workspace_app_enabled($1, 'example', false)`, [first]);
    assert.deepEqual((await query(`SELECT * FROM public.list_workspace_apps($1)`, [first])).rows, []);
    assert.deepEqual((await query(`SELECT * FROM public.example_data WHERE workspace_id = $1`, [first])).rows, []);
    await assert.rejects(() => query(`INSERT INTO public.example_data VALUES ($1, 'Denied')`, [first]), /row-level security/);
    await query(`SELECT public.set_workspace_app_enabled($1, 'example', true)`, [first]);
    assert.equal((await query(`SELECT content FROM public.example_data WHERE workspace_id = $1`, [first])).rows.length, 2);
    await db.exec(`SET request.jwt.claim.sub = 'other-owner'`);
    assert.deepEqual((await query(`SELECT content FROM public.example_data`)).rows, [{ content: 'Second secret' }]);

    await db.exec(`SET request.jwt.claim.sub = 'admin'`);
    assert.equal((await query(`SELECT public.is_workspace_app_enabled($1, 'example') AS enabled`, [first])).rows[0].enabled, false);
    await assert.rejects(() => query(`SELECT * FROM public.list_workspace_apps($1)`, [first]), /membership is required/);
    await assert.rejects(() => query(`SELECT public.set_workspace_app_enabled($1, 'example', false)`, [first]), /owner authorization/);
    await db.exec(`RESET ROLE; SET ROLE anonymous`);
    await assert.rejects(() => query(`SELECT * FROM public.list_workspace_apps($1)`, [first]), /permission denied/);
    await assert.rejects(() => query(`SELECT public.is_workspace_app_enabled($1, 'example')`, [first]), /permission denied/);
  } finally {
    await db.close();
  }
});
