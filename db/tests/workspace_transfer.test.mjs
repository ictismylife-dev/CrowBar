import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('workspace transfers are isolated, authorized, atomic, and add-only', async () => {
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
    for (const migration of ['0001_crowbar_core.sql', '0002_installation_setup.sql', '0003_platform_maintenance.sql', '0004_platform_directory.sql', '0005_workspace_invitations.sql', '0006_workspace_apps.sql', '0007_workspace_directory.sql', '0008_workspace_transfer.sql']) {
      await db.exec(await readFile(`db/migrations/${migration}`, 'utf8'));
    }
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'owner'`);
    const source = (await query(`SELECT public.create_workspace('Source') AS id`)).rows[0].id;
    const destination = (await query(`SELECT public.create_workspace('Destination') AS id`)).rows[0].id;
    const client = (await query(`INSERT INTO public.clients(workspace_id, name, archived_at) VALUES ($1, 'Client', now()) RETURNING id`, [source])).rows[0].id;
    await query(`INSERT INTO public.projects(workspace_id, name, client_id) VALUES ($1, 'Project', $2)`, [source, client]);
    await query(`INSERT INTO public.people(workspace_id, first_name, last_name, role) VALUES ($1, 'Ada', 'Example', 'Engineer')`, [source]);
    const exported = (await query(`SELECT public.export_workspace_records($1) AS data`, [source])).rows[0].data;
    assert.equal(exported.clients.length, 1);
    assert.ok(exported.clients[0].archived_at);
    assert.equal(exported.projects[0].client_id, client);
    assert.ok(!('workspace_id' in exported.clients[0]));
    const importData = async (data, target = destination) => (await query(`SELECT public.import_workspace_records($1, $2::jsonb) AS result`, [target, JSON.stringify(data)])).rows[0].result;
    const first = await importData(exported);
    assert.deepEqual(first.added, { clients: 1, projects: 1, people: 1 });
    const copied = (await query(`SELECT public.export_workspace_records($1) AS data`, [destination])).rows[0].data;
    assert.notEqual(copied.clients[0].id, client);
    assert.equal(copied.projects[0].client_id, copied.clients[0].id);
    assert.ok(copied.clients[0].archived_at);
    await query(`UPDATE public.clients SET name = 'Edited' WHERE id = $1`, [copied.clients[0].id]);
    assert.deepEqual((await importData(exported)).skipped, { clients: 1, projects: 1, people: 1 });
    assert.equal((await query(`SELECT name FROM public.clients WHERE id = $1`, [copied.clients[0].id])).rows[0].name, 'Edited');
    assert.deepEqual((await importData(exported, source)).skipped, { clients: 1, projects: 1, people: 1 });

    const bad = structuredClone(exported);
    bad.clients[0].id = '01234567-1234-1234-1234-012345678901';
    await assert.rejects(() => importData(bad), /client missing/);
    assert.equal((await query(`SELECT count(*)::int AS n FROM public.clients WHERE workspace_id = $1`, [destination])).rows[0].n, 1);
    const duplicate = structuredClone(exported);
    duplicate.clients.push(duplicate.clients[0]);
    await assert.rejects(() => importData(duplicate), /duplicate client ID/);
    await db.exec(`RESET ROLE`);
    await query(`INSERT INTO public.workspace_members(workspace_id, user_id, role) VALUES ($1, 'viewer', 'viewer'), ($1, 'editor', 'editor')`, [destination]);
    await db.exec(`INSERT INTO public.platform_maintenance_admins(user_id) VALUES ('admin');
      ALTER TABLE public.workspace_members DISABLE TRIGGER workspace_member_separation;`);
    await query(`INSERT INTO public.workspace_members(workspace_id, user_id, role) VALUES ($1, 'admin', 'owner')`, [destination]);
    await db.exec(`ALTER TABLE public.workspace_members ENABLE TRIGGER workspace_member_separation; SET ROLE authenticated; SET request.jwt.claim.sub = 'viewer'`);
    assert.equal((await query(`SELECT public.export_workspace_records($1) AS data`, [destination])).rows[0].data.clients.length, 1);
    await assert.rejects(() => importData(exported), /owner or editor/);
    await assert.rejects(() => query(`SELECT public.export_workspace_records($1)`, [source]), /membership/);
    await assert.rejects(() => query(`SELECT * FROM public.workspace_import_ids`), /permission denied/);
    await db.exec(`SET request.jwt.claim.sub = 'editor'`);
    assert.equal((await importData(exported)).skipped.projects, 1);
    await db.exec(`SET request.jwt.claim.sub = 'admin'`);
    await assert.rejects(() => query(`SELECT public.export_workspace_records($1)`, [destination]), /membership/);
    await assert.rejects(() => importData(exported), /owner or editor/);
    await db.exec(`RESET ROLE; SET ROLE anonymous`);
    await assert.rejects(() => query(`SELECT public.export_workspace_records($1)`, [destination]), /permission denied/);
  } finally {
    await db.close();
  }
});
