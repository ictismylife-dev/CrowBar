import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('AlloCat allocations enforce workspace, role, app and person boundaries', async () => {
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
    for (const migration of ['0001_crowbar_core.sql', '0002_installation_setup.sql', '0003_platform_maintenance.sql',
      '0004_platform_directory.sql', '0005_workspace_invitations.sql', '0006_workspace_apps.sql',
      '0007_workspace_directory.sql', '0008_workspace_transfer.sql', '0009_allocat_allocations.sql', '0011_allocat_batch.sql']) {
      await db.exec(await readFile(`db/migrations/${migration}`, 'utf8'));
    }
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'owner'`);
    const first = (await query(`SELECT public.create_workspace('First') AS id`)).rows[0].id;
    const second = (await query(`SELECT public.create_workspace('Second') AS id`)).rows[0].id;
    const person = (await query(`INSERT INTO public.people(workspace_id, first_name, last_name, role)
      VALUES ($1, 'Ada', 'Example', 'Engineer') RETURNING id`, [first])).rows[0].id;
    const placeholder = (await query(`INSERT INTO public.people(workspace_id, first_name, last_name, role, is_placeholder)
      VALUES ($1, 'Open', 'Role', 'Engineer', true) RETURNING id`, [first])).rows[0].id;
    const project = (await query(`INSERT INTO public.projects(workspace_id, name) VALUES ($1, 'First project') RETURNING id`, [first])).rows[0].id;
    const otherProject = (await query(`INSERT INTO public.projects(workspace_id, name) VALUES ($1, 'Other project') RETURNING id`, [second])).rows[0].id;
    const save = (workspace, personId, projectId, year, month, percent, status) =>
      query(`SELECT public.save_allocat_month($1, $2, $3, $4, $5, $6, $7)`, [workspace, personId, projectId, year, month, percent, status]);
    await assert.rejects(() => save(first, person, project, 2026, 1, 50, 'planned'), /row-level security/);
    await query(`SELECT public.set_workspace_app_enabled($1, 'allocat', true)`, [first]);
    const saved = (await save(first, person, project, 2026, 1, 50, 'planned')).rows[0].save_allocat_month;
    assert.equal(saved.percentage, 50);
    assert.equal(saved.status, 'planned');
    await save(first, person, project, 2026, 2, 60, 'confirmed');
    await save(first, person, project, 2027, 1, 10, 'unknown');
    await save(first, person, project, 2026, 1, 55.5, 'confirmed');
    assert.deepEqual((await query(`SELECT month, percentage::float AS percentage, status FROM public.allocat_monthly_allocations
      WHERE workspace_id = $1 AND planning_year = 2026 ORDER BY month`, [first])).rows, [
      { month: 1, percentage: 55.5, status: 'confirmed' }, { month: 2, percentage: 60, status: 'confirmed' }
    ]);
    const saveRange = (workspace, personId, projectId, start, end, percentage) =>
      query(`SELECT public.save_allocat_range($1, $2, $3, 2028, $4, $5, $6, 'planned')`, [workspace, personId, projectId, start, end, percentage]);
    const range = (await saveRange(first, person, project, 2, 4, 45)).rows[0].save_allocat_range;
    assert.deepEqual(range.map((entry) => entry.month), [2, 3, 4]);
    await saveRange(first, person, project, 3, 5, 65);
    assert.deepEqual((await query(`SELECT month, percentage::float AS percentage FROM public.allocat_monthly_allocations WHERE workspace_id = $1 AND planning_year = 2028 ORDER BY month`, [first])).rows,
      [{ month: 2, percentage: 45 }, { month: 3, percentage: 65 }, { month: 4, percentage: 65 }, { month: 5, percentage: 65 }]);
    await assert.rejects(() => saveRange(first, person, project, 5, 4, 30), /Invalid allocation month range/);
    await assert.rejects(() => saveRange(first, person, project, 1, 3, 101), /more than 100%/);
    assert.equal((await query(`SELECT count(*)::int AS count FROM public.allocat_monthly_allocations WHERE workspace_id = $1 AND planning_year = 2028`, [first])).rows[0].count, 4);
    await assert.rejects(() => saveRange(first, person, otherProject, 1, 3, 30), /foreign key/);
    await assert.rejects(() => save(first, person, otherProject, 2026, 1, 20, 'planned'), /foreign key/);
    await query(`SELECT public.set_workspace_app_enabled($1, 'allocat', true)`, [second]);
    await assert.rejects(() => save(second, person, otherProject, 2026, 1, 20, 'planned'), /Person is not available/);
    await assert.rejects(() => save(first, person, project, 2026, 3, 101, 'planned'), /more than 100%/);
    await save(first, placeholder, project, 2026, 1, 150, 'planned');
    await assert.rejects(() => save(first, person, project, 2026, 13, 1, 'planned'), /check constraint/);
    await assert.rejects(() => save(first, person, project, 2026, 3, 1, 'unexpected'), /check constraint/);
    await assert.rejects(() => query(`DELETE FROM public.allocat_monthly_allocations`), /permission denied/);
    await assert.rejects(() => query(`UPDATE public.allocat_monthly_allocations SET workspace_id = $1`, [second]), /permission denied/);
    await db.exec(`RESET ROLE`);
    await query(`INSERT INTO public.workspace_members(workspace_id, user_id, role) VALUES ($1, 'editor', 'editor'), ($1, 'viewer', 'viewer')`, [first]);
    await db.exec(`INSERT INTO public.platform_maintenance_admins(user_id) VALUES ('admin'); SET ROLE authenticated; SET request.jwt.claim.sub = 'editor'`);
    await save(first, person, project, 2026, 2, 75, 'planned');
    await saveRange(first, person, project, 2, 3, 25);
    await db.exec(`SET request.jwt.claim.sub = 'viewer'`);
    assert.equal((await query(`SELECT * FROM public.allocat_monthly_allocations WHERE workspace_id = $1`, [first])).rows.length, 8);
    await assert.rejects(() => save(first, person, project, 2026, 2, 80, 'planned'), /row-level security/);
    await assert.rejects(() => save(first, person, project, 2026, 4, 80, 'planned'), /row-level security/);
    await assert.rejects(() => saveRange(first, person, project, 1, 3, 20), /row-level security/);
    await db.exec(`SET request.jwt.claim.sub = 'outsider'`);
    assert.deepEqual((await query(`SELECT * FROM public.allocat_monthly_allocations`)).rows, []);
    await assert.rejects(() => saveRange(first, person, project, 1, 3, 20), /Person is not available|row-level security/);
    await db.exec(`SET request.jwt.claim.sub = 'owner'`);
    await query(`SELECT public.set_workspace_app_enabled($1, 'allocat', false)`, [first]);
    assert.deepEqual((await query(`SELECT * FROM public.allocat_monthly_allocations`)).rows, []);
    await assert.rejects(() => save(first, person, project, 2026, 2, 10, 'planned'), /row-level security/);
    await assert.rejects(() => saveRange(first, person, project, 1, 3, 20), /row-level security/);
    await query(`SELECT public.set_workspace_app_enabled($1, 'allocat', true)`, [first]);
    assert.equal((await query(`SELECT * FROM public.allocat_monthly_allocations`)).rows.length, 8);
    await db.exec(`SET request.jwt.claim.sub = 'admin'`);
    assert.deepEqual((await query(`SELECT * FROM public.allocat_monthly_allocations`)).rows, []);
    await assert.rejects(() => save(first, person, project, 2026, 2, 10, 'planned'), /Person is not available|row-level security/);
    await assert.rejects(() => saveRange(first, person, project, 1, 3, 20), /Person is not available|row-level security/);
    await db.exec(`RESET ROLE; SET ROLE anonymous`);
    await assert.rejects(() => query(`SELECT * FROM public.allocat_monthly_allocations`), /permission denied/);
  } finally {
    await db.close();
  }
});
