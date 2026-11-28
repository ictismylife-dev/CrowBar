import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('AlloCat leave enforces workspace, role and app boundaries', async () => {
  const db = new PGlite();
  const query = (sql, params = []) => db.query(sql, params);
  try {
    await db.exec(`
      CREATE ROLE authenticated; CREATE ROLE anonymous; CREATE SCHEMA auth;
      CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql
        AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '') $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);
    `);
    for (const migration of ['0001_crowbar_core.sql', '0002_installation_setup.sql', '0003_platform_maintenance.sql',
      '0004_platform_directory.sql', '0005_workspace_invitations.sql', '0006_workspace_apps.sql',
      '0007_workspace_directory.sql', '0008_workspace_transfer.sql', '0009_allocat_allocations.sql', '0010_allocat_leave.sql']) {
      await db.exec(await readFile(`db/migrations/${migration}`, 'utf8'));
    }
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'owner'`);
    const first = (await query(`SELECT public.create_workspace('First') AS id`)).rows[0].id;
    const second = (await query(`SELECT public.create_workspace('Second') AS id`)).rows[0].id;
    const person = (await query(`INSERT INTO public.people(workspace_id, first_name, last_name, role)
      VALUES ($1, 'Ada', 'Example', 'Engineer') RETURNING id`, [first])).rows[0].id;
    const add = (workspace, personId, start = 1, end = 2, impact = 50) =>
      query(`INSERT INTO public.allocat_leave(workspace_id, person_id, planning_year, category, title, start_month, end_month, impact_percent)
        VALUES ($1, $2, 2026, 'Vacation', 'Leave', $3, $4, $5) RETURNING id`, [workspace, personId, start, end, impact]);
    await assert.rejects(() => add(first, person), /row-level security/);
    await query(`SELECT public.set_workspace_app_enabled($1, 'allocat', true)`, [first]);
    await query(`SELECT public.set_workspace_app_enabled($1, 'allocat', true)`, [second]);
    const id = (await add(first, person)).rows[0].id;
    await assert.rejects(() => add(second, person), /foreign key/);
    await assert.rejects(() => add(first, person, 3, 2), /check constraint/);
    await assert.rejects(() => add(first, person, 1, 2, 101), /check constraint/);
    await assert.rejects(() => query(`UPDATE public.allocat_leave SET workspace_id = $1 WHERE id = $2`, [second, id]), /permission denied/);
    await db.exec(`RESET ROLE`);
    await query(`INSERT INTO public.workspace_members(workspace_id, user_id, role) VALUES ($1, 'editor', 'editor'), ($1, 'viewer', 'viewer')`, [first]);
    await db.exec(`INSERT INTO public.platform_maintenance_admins(user_id) VALUES ('admin'); SET ROLE authenticated; SET request.jwt.claim.sub = 'editor'`);
    await query(`UPDATE public.allocat_leave SET title = 'Updated' WHERE id = $1`, [id]);
    const otherId = (await add(first, person)).rows[0].id;
    await query(`DELETE FROM public.allocat_leave WHERE id = $1`, [otherId]);
    await db.exec(`SET request.jwt.claim.sub = 'viewer'`);
    assert.equal((await query(`SELECT * FROM public.allocat_leave`)).rows.length, 1);
    await assert.rejects(() => add(first, person), /row-level security/);
    assert.equal((await query(`UPDATE public.allocat_leave SET title = 'Blocked' WHERE id = $1 RETURNING id`, [id])).rows.length, 0);
    assert.equal((await query(`DELETE FROM public.allocat_leave WHERE id = $1 RETURNING id`, [id])).rows.length, 0);
    await db.exec(`SET request.jwt.claim.sub = 'outsider'`);
    assert.equal((await query(`SELECT * FROM public.allocat_leave`)).rows.length, 0);
    await db.exec(`SET request.jwt.claim.sub = 'owner'`);
    await query(`SELECT public.set_workspace_app_enabled($1, 'allocat', false)`, [first]);
    assert.equal((await query(`SELECT * FROM public.allocat_leave`)).rows.length, 0);
    await assert.rejects(() => add(first, person), /row-level security/);
    await query(`SELECT public.set_workspace_app_enabled($1, 'allocat', true)`, [first]);
    assert.equal((await query(`SELECT title FROM public.allocat_leave`)).rows[0].title, 'Updated');
    await db.exec(`SET request.jwt.claim.sub = 'admin'`);
    assert.equal((await query(`SELECT * FROM public.allocat_leave`)).rows.length, 0);
    await assert.rejects(() => add(first, person), /row-level security/);
    await db.exec(`RESET ROLE; SET ROLE anonymous`);
    await assert.rejects(() => query(`SELECT * FROM public.allocat_leave`), /permission denied/);
  } finally {
    await db.close();
  }
});
