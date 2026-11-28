import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

async function setup() {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE authenticated;
    CREATE ROLE anonymous;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql
      AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '') $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id text PRIMARY KEY);
    INSERT INTO neon_auth."user" VALUES ('owner'), ('other'), ('editor'), ('viewer'), ('support');
  `);
  for (const migration of ['0001_crowbar_core.sql', '0002_installation_setup.sql', '0003_platform_maintenance.sql', '0005_workspace_invitations.sql']) {
    await db.exec(await readFile(`db/migrations/${migration}`, 'utf8'));
  }
  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = 'owner'`);
  const workspaceId = (await db.query(`SELECT public.create_workspace('Private workspace') AS id`)).rows[0].id;
  await db.query(`INSERT INTO public.projects(workspace_id, name) VALUES ($1, 'Private project')`, [workspaceId]);
  return { db, workspaceId };
}

test('owner invitations require acceptance and enforce editor/viewer permissions', async () => {
  const { db, workspaceId } = await setup();
  const query = (sql, params = []) => db.query(sql, params);
  const denied = (sql, params, message) => assert.rejects(() => query(sql, params), message);
  try {
    await denied('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'missing', 'viewer'], /account not found/);
    await denied('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'editor', 'owner'], /editor or viewer/);
    await query('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'editor', 'editor']);
    await query('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'viewer', 'viewer']);
    await denied('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'editor', 'viewer'], /already pending/);
    const invites = (await query('SELECT * FROM public.list_workspace_invitations($1)', [workspaceId])).rows;
    assert.equal(invites.length, 2);
    const remaining = new Date(invites[0].expires_at).getTime() - Date.now();
    assert.ok(remaining > 7 * 86400000 - 10000 && remaining <= 7 * 86400000);
    const editorInvite = invites.find((row) => row.user_id === 'editor').invitation_id;
    const viewerInvite = invites.find((row) => row.user_id === 'viewer').invitation_id;

    await db.exec(`SET request.jwt.claim.sub = 'other'`);
    assert.deepEqual((await query('SELECT * FROM public.list_my_workspace_invitations()')).rows, []);
    await denied('SELECT public.accept_workspace_invitation($1)', [editorInvite], /not found or expired/);
    await denied('SELECT public.decline_workspace_invitation($1)', [editorInvite], /not found or expired/);
    await denied('SELECT public.cancel_workspace_invitation($1, $2)', [workspaceId, editorInvite], /owner authorization/);
    await denied('SELECT * FROM public.list_workspace_members($1)', [workspaceId], /owner authorization/);
    await denied('SELECT * FROM public.list_workspace_invitations($1)', [workspaceId], /owner authorization/);
    await denied('SELECT * FROM public.workspace_invitations', [], /permission denied/);

    await db.exec(`SET request.jwt.claim.sub = 'editor'`);
    assert.equal((await query('SELECT * FROM public.list_my_workspace_invitations()')).rows.length, 1);
    assert.deepEqual((await query('SELECT * FROM public.workspaces')).rows, []);
    assert.equal((await query('SELECT public.accept_workspace_invitation($1) AS id', [editorInvite])).rows[0].id, workspaceId);
    await denied('SELECT public.accept_workspace_invitation($1)', [editorInvite], /not found or expired/);
    assert.equal((await query('SELECT * FROM public.projects')).rows.length, 1);
    await query('INSERT INTO public.projects(workspace_id, name) VALUES ($1, $2)', [workspaceId, 'Editor project']);
    await denied('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'other', 'viewer'], /owner authorization/);

    await db.exec(`SET request.jwt.claim.sub = 'viewer'`);
    await query('SELECT public.accept_workspace_invitation($1)', [viewerInvite]);
    assert.equal((await query('SELECT * FROM public.projects')).rows.length, 2);
    await denied('INSERT INTO public.projects(workspace_id, name) VALUES ($1, $2)', [workspaceId, 'Denied'], /row-level security/);

    await db.exec(`SET request.jwt.claim.sub = 'owner'`);
    await query('SELECT public.set_workspace_member_role($1, $2, $3)', [workspaceId, 'editor', 'viewer']);
    await query('SELECT public.set_workspace_member_role($1, $2, $3)', [workspaceId, 'viewer', 'editor']);
    await denied('SELECT public.set_workspace_member_role($1, $2, $3)', [workspaceId, 'owner', 'viewer'], /not found/);
    await denied('SELECT public.remove_workspace_member($1, $2)', [workspaceId, 'owner'], /not found/);
    await db.exec(`SET request.jwt.claim.sub = 'viewer'`);
    await query('INSERT INTO public.projects(workspace_id, name) VALUES ($1, $2)', [workspaceId, 'Promoted project']);
    await db.exec(`SET request.jwt.claim.sub = 'owner'`);
    await query('SELECT public.remove_workspace_member($1, $2)', [workspaceId, 'viewer']);
    await db.exec(`SET request.jwt.claim.sub = 'editor'`);
    await denied('INSERT INTO public.projects(workspace_id, name) VALUES ($1, $2)', [workspaceId, 'Denied'], /row-level security/);
    await db.exec(`SET request.jwt.claim.sub = 'viewer'`);
    assert.deepEqual((await query('SELECT * FROM public.projects')).rows, []);
  } finally {
    await db.close();
  }
});

test('users can own multiple workspaces and join another with a separate role', async () => {
  const { db, workspaceId } = await setup();
  const query = (sql, params = []) => db.query(sql, params);
  try {
    const secondOwned = (await query(`SELECT public.create_workspace('Second owned') AS id`)).rows[0].id;
    await query(`INSERT INTO public.projects(workspace_id, name) VALUES ($1, 'Second project')`, [secondOwned]);
    await db.exec(`SET request.jwt.claim.sub = 'other'`);
    const shared = (await query(`SELECT public.create_workspace('Shared') AS id`)).rows[0].id;
    await query(`INSERT INTO public.projects(workspace_id, name) VALUES ($1, 'Shared project')`, [shared]);
    await query(`SELECT public.invite_workspace_user($1, 'owner', 'viewer')`, [shared]);
    await db.exec(`SET request.jwt.claim.sub = 'owner'`);
    const invitation = (await query(`SELECT * FROM public.list_my_workspace_invitations()`)).rows[0];
    assert.equal(invitation.workspace_id, shared);
    await query(`SELECT public.accept_workspace_invitation($1)`, [invitation.invitation_id]);
    assert.deepEqual((await query(`SELECT workspace_id, role FROM public.workspace_members ORDER BY role, workspace_id`)).rows
      .map((row) => [row.workspace_id, row.role]).sort(), [[workspaceId, 'owner'], [secondOwned, 'owner'], [shared, 'viewer']].sort());
    assert.equal((await query(`SELECT id FROM public.workspaces`)).rows.length, 3);
    assert.equal((await query(`SELECT name FROM public.projects WHERE workspace_id = $1`, [workspaceId])).rows[0].name, 'Private project');
    assert.equal((await query(`SELECT name FROM public.projects WHERE workspace_id = $1`, [secondOwned])).rows[0].name, 'Second project');
    assert.equal((await query(`SELECT name FROM public.projects WHERE workspace_id = $1`, [shared])).rows[0].name, 'Shared project');
    await assert.rejects(() => query(`INSERT INTO public.projects(workspace_id, name) VALUES ($1, 'Denied')`, [shared]), /row-level security/);
    await db.exec(`SET request.jwt.claim.sub = 'editor'`);
    assert.deepEqual((await query(`SELECT * FROM public.workspaces`)).rows, []);
    assert.deepEqual((await query(`SELECT * FROM public.projects`)).rows, []);
  } finally {
    await db.close();
  }
});

test('expiration, cancellation, decline, and platform-admin separation are enforced', async () => {
  const { db, workspaceId } = await setup();
  const query = (sql, params = []) => db.query(sql, params);
  try {
    await query('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'other', 'viewer']);
    const expiredId = (await query('SELECT * FROM public.list_workspace_invitations($1)', [workspaceId])).rows[0].invitation_id;
    await db.exec(`RESET ROLE; UPDATE public.workspace_invitations SET expires_at = now() - interval '1 second'; SET ROLE authenticated; SET request.jwt.claim.sub = 'other'`);
    assert.deepEqual((await query('SELECT * FROM public.list_my_workspace_invitations()')).rows, []);
    await assert.rejects(() => query('SELECT public.accept_workspace_invitation($1)', [expiredId]), /expired/);
    await db.exec(`SET request.jwt.claim.sub = 'owner'`);
    await query('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'other', 'editor']);
    const renewedId = (await query('SELECT * FROM public.list_workspace_invitations($1)', [workspaceId])).rows[0].invitation_id;
    assert.notEqual(renewedId, expiredId);
    await db.exec(`SET request.jwt.claim.sub = 'other'`);
    await query('SELECT public.decline_workspace_invitation($1)', [renewedId]);
    await db.exec(`SET request.jwt.claim.sub = 'owner'`);
    await query('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'other', 'viewer']);
    const cancelledId = (await query('SELECT * FROM public.list_workspace_invitations($1)', [workspaceId])).rows[0].invitation_id;
    await query('SELECT public.cancel_workspace_invitation($1, $2)', [workspaceId, cancelledId]);
    await db.exec(`SET request.jwt.claim.sub = 'other'`);
    await assert.rejects(() => query('SELECT public.accept_workspace_invitation($1)', [cancelledId]), /not found/);
    await db.exec(`SET request.jwt.claim.sub = 'owner'`);
    await query('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'support', 'viewer']);
    const supportId = (await query('SELECT * FROM public.list_workspace_invitations($1)', [workspaceId])).rows[0].invitation_id;
    await db.exec(`RESET ROLE; INSERT INTO public.platform_maintenance_admins(user_id) VALUES ('support'); SET ROLE authenticated; SET request.jwt.claim.sub = 'support'`);
    await assert.rejects(() => query('SELECT public.accept_workspace_invitation($1)', [supportId]), /cannot join/);
    await assert.rejects(() => query('SELECT * FROM public.list_my_workspace_invitations()'), /authorization/);
    await db.exec(`SET request.jwt.claim.sub = 'owner'`);
    await assert.rejects(() => query('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'support', 'editor']), /administrators cannot/);
    await db.exec('RESET ROLE; SET ROLE anonymous');
    await assert.rejects(() => query('SELECT * FROM public.list_my_workspace_invitations()'), /permission denied/);
  } finally {
    await db.close();
  }
});

test('only workspace owners can rename a workspace', async () => {
  const { db, workspaceId } = await setup();
  const query = (sql, params = []) => db.query(sql, params);
  const update = (name) => query('UPDATE public.workspaces SET name = $1 WHERE id = $2 RETURNING id, name', [name, workspaceId]);
  try {
    await query('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'editor', 'editor']);
    await query('SELECT public.invite_workspace_user($1, $2, $3)', [workspaceId, 'viewer', 'viewer']);
    const invitations = (await query('SELECT * FROM public.list_workspace_invitations($1)', [workspaceId])).rows;
    for (const user of ['editor', 'viewer']) {
      await db.exec(`SET request.jwt.claim.sub = '${user}'`);
      await query('SELECT public.accept_workspace_invitation($1)', [invitations.find((invitation) => invitation.user_id === user).invitation_id]);
      assert.deepEqual((await update('Not allowed')).rows, []);
    }
    await db.exec(`SET request.jwt.claim.sub = 'other'`);
    assert.deepEqual((await update('Not allowed')).rows, []);
    await db.exec(`RESET ROLE; INSERT INTO public.platform_maintenance_admins(user_id) VALUES ('support'); SET ROLE authenticated; SET request.jwt.claim.sub = 'support'`);
    assert.deepEqual((await update('Not allowed')).rows, []);
    await db.exec(`SET request.jwt.claim.sub = 'owner'`);
    assert.deepEqual((await update('Renamed workspace')).rows, [{ id: workspaceId, name: 'Renamed workspace' }]);
    assert.equal((await update('x'.repeat(80))).rows[0].name, 'x'.repeat(80));
    await assert.rejects(() => update('   '), /check constraint/);
    await assert.rejects(() => update('x'.repeat(81)), /check constraint/);
  } finally {
    await db.close();
  }
});
