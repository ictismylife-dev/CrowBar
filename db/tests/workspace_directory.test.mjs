import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('workspace directories isolate records, enforce roles, and preserve archived data', async () => {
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
    for (const migration of ['0001_crowbar_core.sql', '0002_installation_setup.sql', '0003_platform_maintenance.sql', '0004_platform_directory.sql', '0005_workspace_invitations.sql', '0006_workspace_apps.sql']) {
      await db.exec(await readFile(`db/migrations/${migration}`, 'utf8'));
    }
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'owner'`);
    const first = (await query(`SELECT public.create_workspace('First') AS id`)).rows[0].id;
    const oldProject = (await query(`INSERT INTO public.projects(workspace_id, name) VALUES ($1, 'Existing') RETURNING id`, [first])).rows[0].id;
    await db.exec(`SET request.jwt.claim.sub = 'other-owner'`);
    const second = (await query(`SELECT public.create_workspace('Second') AS id`)).rows[0].id;
    await db.exec(`RESET ROLE`);
    await query(`INSERT INTO public.workspace_members(workspace_id, user_id, role) VALUES ($1, 'editor', 'editor'), ($1, 'viewer', 'viewer'), ($2, 'owner', 'editor')`, [first, second]);
    await db.exec(`INSERT INTO public.platform_maintenance_admins(user_id) VALUES ('admin')`);
    await db.exec(await readFile('db/migrations/0007_workspace_directory.sql', 'utf8'));

    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'owner'`);
    const existing = (await query(`SELECT name, status, client_id, archived_at FROM public.projects WHERE id = $1`, [oldProject])).rows[0];
    assert.deepEqual(existing, { name: 'Existing', status: 'planned', client_id: null, archived_at: null });
    const client = (await query(`INSERT INTO public.clients(workspace_id, name) VALUES ($1, 'First client') RETURNING id`, [first])).rows[0].id;
    const person = (await query(`INSERT INTO public.people(workspace_id, first_name, last_name, role) VALUES ($1, 'Ada', 'Example', 'Engineer') RETURNING id`, [first])).rows[0].id;
    await query(`UPDATE public.projects SET client_id = $1 WHERE id = $2`, [client, oldProject]);
    await assert.rejects(() => query(`INSERT INTO public.projects(workspace_id, name, client_id) VALUES ($1, 'Invalid', $2)`, [second, client]), /foreign key/);
    for (const table of ['clients', 'people', 'projects']) {
      const id = table === 'clients' ? client : table === 'people' ? person : oldProject;
      await assert.rejects(() => query(`UPDATE public.${table} SET workspace_id = $1 WHERE id = $2`, [second, id]), /permission denied/);
      await assert.rejects(() => query(`DELETE FROM public.${table} WHERE id = $1`, [id]), /permission denied/);
    }

    await db.exec(`SET request.jwt.claim.sub = 'editor'`);
    await query(`UPDATE public.clients SET industry = 'Engineering', archived_at = now() WHERE id = $1`, [client]);
    await query(`UPDATE public.people SET is_active = false, archived_at = now() WHERE id = $1`, [person]);
    await query(`UPDATE public.projects SET archived_at = now() WHERE id = $1`, [oldProject]);
    assert.equal((await query(`SELECT client_id FROM public.projects WHERE id = $1`, [oldProject])).rows[0].client_id, client);
    await query(`UPDATE public.clients SET archived_at = NULL WHERE id = $1`, [client]);
    await query(`UPDATE public.people SET archived_at = NULL WHERE id = $1`, [person]);
    await query(`UPDATE public.projects SET archived_at = NULL WHERE id = $1`, [oldProject]);
    await assert.rejects(() => query(`INSERT INTO public.people(workspace_id, first_name, last_name, role) VALUES ($1, 'No', 'Access', 'Engineer')`, [second]), /row-level security/);

    await db.exec(`SET request.jwt.claim.sub = 'viewer'`);
    assert.equal((await query(`SELECT * FROM public.clients`)).rows.length, 1);
    assert.equal((await query(`SELECT * FROM public.people`)).rows.length, 1);
    assert.equal((await query(`SELECT * FROM public.projects`)).rows.length, 1);
    for (const table of ['clients', 'people', 'projects']) {
      assert.deepEqual((await query(`UPDATE public.${table} SET archived_at = now() RETURNING id`)).rows, []);
    }
    await assert.rejects(() => query(`INSERT INTO public.clients(workspace_id, name) VALUES ($1, 'Denied')`, [first]), /row-level security/);

    await db.exec(`SET request.jwt.claim.sub = 'other-owner'`);
    assert.deepEqual((await query(`SELECT * FROM public.clients`)).rows, []);
    assert.deepEqual((await query(`SELECT * FROM public.people`)).rows, []);
    assert.deepEqual((await query(`SELECT * FROM public.projects`)).rows, []);
    await db.exec(`
      RESET ROLE;
      ALTER TABLE public.workspace_members DISABLE TRIGGER workspace_member_separation;
      INSERT INTO public.workspace_members(workspace_id, user_id, role) VALUES ('${first}', 'admin', 'owner');
      ALTER TABLE public.workspace_members ENABLE TRIGGER workspace_member_separation;
      SET ROLE authenticated; SET request.jwt.claim.sub = 'admin'
    `);
    assert.deepEqual((await query(`SELECT * FROM public.clients`)).rows, []);
    assert.deepEqual((await query(`SELECT * FROM public.people`)).rows, []);
    assert.deepEqual((await query(`SELECT * FROM public.projects`)).rows, []);
    await assert.rejects(() => query(`INSERT INTO public.clients(workspace_id, name) VALUES ($1, 'Denied')`, [first]), /row-level security/);
    await db.exec(`RESET ROLE; SET ROLE anonymous`);
    await assert.rejects(() => query(`SELECT * FROM public.people`), /permission denied/);
  } finally {
    await db.close();
  }
});
