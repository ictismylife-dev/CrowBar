# CrowBar

CrowBar is a desktop-first project-management hub that brings focused tools into one shared workspace. The initial release is intentionally a small hub, not a full project-management suite.

## Current version

- Sign up or sign in with Neon Auth, then create or select a workspace.
- Follow the connection wizard to configure Neon in this browser, then complete setup with an operator-authorized platform administrator. A separate user can create the first workspace.
- Choose workspace-user or platform-admin sign-in. The platform console shows read-only user details and workspace names/IDs, checks the connection, and manages platform administrators without access to workspace contents.
- View projects and their statuses on the dashboard; workspace owners and editors can create projects.
- Workspace owners can rename their workspace and manage invitations and editor/read-only access from Settings. Invitees accept or decline in CrowBar.
- Manage workspace-scoped clients, projects and staffing people in Settings. Owners and editors can add, edit, archive and restore records; viewers have read-only access.
- Export workspace records as JSON, CSV or SQL, and import CrowBar exports without overwriting existing records.
- Add AlloCat per workspace and plan monthly people-to-project allocations. WhyVern and CentIpede are future modules.
- Use the Fluent 2 interface with CrowBar's orange-and-graphite theme. Dark mode is the default; the light/dark choice is saved in the current browser.
- Use the desktop PWA shell. Dashboard data requires an online connection.
- Deploy the static frontend to GitHub Pages; Neon provides authentication and data services.

CrowBar is an early version. Shared platform settings are not implemented, and Neon authentication, setup, and row-level security still need live integration testing before production use.

## Getting started

| Goal | Start here |
| --- | --- |
| Run locally | [Local development](#local-development) |
| Set up the first administrator and workspace | [First-time setup](#first-time-setup) |
| Publish to GitHub Pages | [GitHub Pages deployment](#github-pages-deployment) |
| Understand shared data and future modules | [Proposed shared data ownership matrix](#proposed-shared-data-ownership-matrix) |

## Initial product scope

The first release focuses on:

- **App launcher:** a place for CrowBar modules and future candidates; no modules are integrated yet.
- **Project dashboard:** an at-a-glance view of workspace projects, showing each project's name and status.
- **Shared foundation:** workspace membership, identity, authorization, and stable workspace/project IDs that modules use through explicit contracts.
- **Initial setup:** an operator configures Neon and authorizes a platform administrator. A separate user creates an owner workspace after setup.

The first release does not attempt to provide task management, chat, billing, or a full reporting suite. Those are potential future modules, not implied commitments.

## Product architecture

CrowBar starts as a modular monolith with a desktop PWA shell. The hub owns cross-cutting identity, workspace membership, project identity, and navigation. App files live in [`src/apps`](./src/apps/README.md) and ship with the CrowBar build; they are not independently installed or sandboxed. The hub passes the selected workspace to an enabled app, while database authorization must independently enforce workspace membership, app enablement, and role permissions. Each product area remains a bounded module and uses shared IDs/contracts rather than reaching into another module's internal state or storage. The entity ownership matrix below is the boundary for future modules.

AlloCat's CrowBar module implements monthly allocations, leave, availability and bench using CrowBar's shared records and authorization. Other AlloCat functionality and data migration are not yet implemented.

## Proposed shared data ownership matrix

| Entity | System of record | Shared with modules | Ownership notes |
| --- | --- | --- | --- |
| Login identity and credentials | Neon Managed Better Auth | Identity reference only | CrowBar and modules use the authenticated user ID; never copy passwords or treat business/resource records as login accounts. |
| User profile | CrowBar core | Yes | Store only common account display fields here. Module-specific preferences stay with the module. |
| Workspace and membership | CrowBar core | Yes | Workspace IDs scope shared and module-owned rows. Owner/Editor/Viewer authorization is enforced by RLS. |
| Project | CrowBar core | Yes | Canonical project ID, name/status, optional client and common details. Module-specific fields belong in module-owned extension records. |
| App/module catalog | CrowBar core | Yes | CrowBar owns navigation and module availability; a listed/planned module does not imply its data is integrated. |
| Client/account | CrowBar core | Yes | Workspace-scoped client records can be referenced by projects and future modules. |
| Resource people | CrowBar core | Yes | Staffing records are not CrowBar user profiles or workspace memberships. Link to a login only if a future workflow requires it. |
| Departments, leave types, planning years | AlloCat module initially | Not yet | Revisit ownership only if other apps need the same governed entities. |
| Allocations, leave, capacity calculations | AlloCat module | References shared project/workspace IDs | Preserve domain rules and monthly details inside the resource-planning bounded context. |
| Reports and derived metrics | Owning module | Consume through explicit read contracts | Do not make a report or cached metric a competing source of truth. |

This is a proposed baseline, not a complete enterprise schema. Before integrating another app, confirm each entity's owner, lifecycle, shared fields, access rules, and stable ID contract. A module may extend a shared entity through a keyed extension table, but should not duplicate its identity or write another module's tables directly.

## Further AlloCat integration considerations

AlloCat currently runs as a React/TypeScript/Vite application. It stores a local SQLite database through `sql.js` and browser storage, with optional Supabase collaboration. Its documented local account roles only control the UI, and its documented Supabase migration allows public workspace reads and writes. These are not an acceptable shared authorization boundary for CrowBar.

For future integration work:

1. Establish database-enforced workspace and module authorization through tested RLS policies.
2. Link AlloCat planning records to stable CrowBar workspace and project IDs.
3. Keep planning-specific records (allocations, leave, departments, planning years) distinct from shared identity and project ownership.
4. Inventory browser-local and Supabase-backed workspaces before selecting migration paths.
5. Make migration explicit and recoverable: validate source data, preserve a backup, show the target mapping, report conflicts, and do not silently merge or delete source data.
6. Preserve AlloCat's core capacity calculations and resource-planning workflows while adapting its UI for desktop use.

### Preliminary data mapping

AlloCat's local SQLite schema is normalized across `people`, `clients`, `projects`, `allocations`, `leaves`, `departments`, `planning_years`, `leave_types`, and `workspace_meta`. Allocations contain twelve monthly percentages and twelve monthly commitment statuses. Its current Supabase sync instead uses a fixed workspace ID (`default`) and stores several entity payloads as JSONB in `workspace_*` tables; any future data migration must account for both source formats.

- CrowBar's `workspaces`, `clients`, `projects` and `people` are the canonical shared core. AlloCat's `planned`, `active`, and `completed` project statuses can map to CrowBar statuses; common client, code, billable, color, and notes fields are held in CrowBar.
- Map AlloCat clients to workspace-scoped CrowBar clients and retain their relationship to the linked CrowBar projects.
- Map AlloCat staffing `people` to workspace-scoped CrowBar people, separate from login users and workspace members. Resource records describe people being planned; they are not identities.
- Keep departments, planning years, leave types, allocations, and leave in the AlloCat module, scoped to a CrowBar workspace. Allocation rows should reference the canonical CrowBar project and resource person.
- Preserve source IDs or maintain an import crosswalk. Stage a dry-run, validate references and monthly values, require confirmation, then commit the import transactionally with a backup and recovery path.
- Do not migrate AlloCat local account passwords or Supabase anonymous identities. Users authenticate with CrowBar; collaboration membership is a separate, explicit step.

The CrowBar module requires an online connection and does not replace the standalone AlloCat application's offline capabilities. Offline editing is out of scope for this integration.

## Platform direction

- **Frontend:** React + TypeScript + Vite, delivered as a desktop PWA. This matches AlloCat's current UI stack and supports extracting its planning module without a full framework rewrite.
- **Database:** Neon-hosted PostgreSQL with strict row-level security (RLS).
- **Authentication and ordinary app queries:** Neon Managed Better Auth with the Neon Data API and `@neon/neon-js`.
- **Offline:** cache the PWA shell only; workspace data requires a connection.
- **Dashboard:** show project name and status only. Do not infer completion percentages or health scores without agreed source data.
- **Workspace roles:** Owner, Editor, and Viewer, enforced in PostgreSQL RLS. Owners manage invitations and non-owner membership through authorized database functions.

The browser may use the Neon Data API, but must never receive a database connection string or privileged database credentials. The Data API relies on PostgreSQL grants and RLS policies for access control; every exposed table must have reviewed, tested policies before it is reachable. CrowBar will keep workspace membership and any product-specific roles in explicit database tables and use those relationships in RLS policies.

Neon's Managed Better Auth Organization plugin is currently beta. CrowBar's workspace authorization and invitations do not depend on it. Authenticated identity is not proof of workspace membership.

## Local development

Requirements: Node.js 22.12 or newer and a Neon branch with Managed Better Auth and the Data API enabled.

1. Create a Neon project/branch, enable Managed Better Auth and the Data API, and configure Neon Auth as the Data API JWT provider. Leave the Data API's broad **Grant public schema access** option unchecked; CrowBar's migrations manage its grants.
2. Apply the migrations in order: [`0001_crowbar_core.sql`](./db/migrations/0001_crowbar_core.sql), [`0002_installation_setup.sql`](./db/migrations/0002_installation_setup.sql), [`0003_platform_maintenance.sql`](./db/migrations/0003_platform_maintenance.sql), [`0004_platform_directory.sql`](./db/migrations/0004_platform_directory.sql), [`0005_workspace_invitations.sql`](./db/migrations/0005_workspace_invitations.sql), [`0006_workspace_apps.sql`](./db/migrations/0006_workspace_apps.sql), [`0007_workspace_directory.sql`](./db/migrations/0007_workspace_directory.sql), [`0008_workspace_transfer.sql`](./db/migrations/0008_workspace_transfer.sql), [`0009_allocat_allocations.sql`](./db/migrations/0009_allocat_allocations.sql), and [`0010_allocat_leave.sql`](./db/migrations/0010_allocat_leave.sql). The operator applying the directory and invitation migrations must have read access to `neon_auth."user"` and the functions' owner must retain that access. The migrations enable RLS and grant only the operations needed by the UI. Do not rerun migrations already applied to the database. Refresh the Data API schema cache after applying them.
3. Optionally copy `.env.example` to `.env.local` and set `VITE_NEON_AUTH_URL` and `VITE_NEON_DATA_API_URL` to the public endpoint URLs shown for the branch. Without them, the connection wizard asks for these URLs in the browser. These are service URLs, not a PostgreSQL connection string; never put database credentials or privileged keys in a `VITE_*` variable.
4. Install dependencies and start the development server:

   ```sh
   npm install
   npm run dev
   ```

   Open the URL printed by Vite. Without both Neon URLs, CrowBar guides you through connection setup.
5. In another terminal, run the checks:

   ```sh
   npm run lint
   npm test
   npm run build
   ```

   The setup authorization test uses an isolated PostgreSQL-compatible PGlite database with a simulated identity; it does not replace testing against Neon Auth and the Data API.

### First-time setup

1. If no deployment URLs are configured, follow the connection wizard to enable Neon Auth and the Data API, configure the site's origin as a trusted domain, apply the downloadable migrations, and choose whether to save the two public HTTPS service URLs in this browser or configure them at build time. Migrations must be run manually in the Neon SQL editor or using a trusted operator connection. The wizard cannot apply or verify them before sign-in.
2. Sign up or sign in with the intended platform administrator account, which must not be a workspace member. If Neon requires email verification, verify the email before signing in. The wizard shows the authenticated user ID and the SQL for the next step.
3. Through a **trusted database operator connection**, verify that the displayed ID belongs to the intended account and insert it into the administrator table. Replace the placeholder with that exact ID as a safely quoted SQL string:

   ```sql
   INSERT INTO public.platform_maintenance_admins (user_id) VALUES ('USER_ID_FROM_WIZARD');
   ```

   Never enter a database connection string or privileged credential in the browser or a `VITE_*` variable. An ordinary user cannot self-assign this role through the Data API.
4. Select **Check authorization**, then **Finish setup**. Sign out and sign in as a different user to create the first workspace. Platform administrators cannot own or join workspaces.

The browser option saves URLs in the current browser's local storage; it does not configure other browsers or publish a shared deployment. Browser-saved URLs override deployment URLs in that browser. Use **Change connection** on the sign-in or setup-error screen to correct them, or choose **Configuration file or deployment** and **Use deployment configuration** to remove the override after valid deployment URLs are available. Clearing browser site data also removes it. Selecting URLs does not test the services: sign-in and setup report connection or migration errors. Only enter trusted service URLs, as your sign-in credentials are sent to the configured Auth endpoint.

To start over with browser configuration, choose **Change connection** and **Reset browser connection**, then confirm. This removes only the browser-saved URLs and restarts the connection wizard; it does not delete database data, accounts, sessions, cached dashboards, or deployment settings. If the page reloads before you finish, deployment URLs are used when configured.

The new Platform Administrator is a trusted maintenance role, not a workspace superuser. Choose **Platform admin** on the sign-in screen; both login choices use the same Neon Auth accounts, and an ordinary user cannot enter the console. Its separate console shows a read-only directory of account names, emails and IDs, plus workspace names and IDs, but not project or membership data. These metadata views are enforced by administrator-only database functions; apply the fourth migration and refresh the Data API schema cache on existing installations. The console also shows connection/setup status and allows administrators to grant or revoke the role by verified user ID. A user can find their ID under **Account details** after signing in. The initial grant requires a trusted database operator; administrators cannot remove their own role through the console. Workspace members cannot be granted the role, and administrators cannot create or join workspaces. RLS denies them direct access to workspace, membership, and project rows, including workspaces they previously created.

### Workspace invitations and access

Workspace users can create additional workspaces using **New workspace** in the sidebar. The new workspace opens automatically and the creator becomes its owner. Use the workspace selector to switch between owned and joined workspaces; projects, apps and other records remain separate. Creating a workspace is available regardless of the user's role in another workspace.

CrowBar is designed for desktop browsers at 1366 × 768 and larger. Settings are organized into workspace records, general settings, access, and import/export sections; available sections depend on the workspace role.

The recipient creates a CrowBar account, signs in as a workspace user, and shares the ID shown under **Account details** with the workspace owner. The owner selects the workspace, opens **Settings**, and enters that ID under **Manage workspace access**, choosing Editor or Read only. The recipient can refresh **Workspace invitations** on the dashboard and accept or decline, even without an existing workspace. No email or invitation link is sent. Invitations expire seven days after creation; an owner can cancel one or invite the user again after expiration.

Owners can list members, change editor/read-only roles, and remove non-owner members. Owners cannot transfer or remove ownership through this interface. A platform administrator cannot be invited or accept an invitation while holding that role. On an existing installation, apply the fifth migration and refresh the Data API schema cache before using these features. Test migrations on an isolated Neon branch before applying them to production.

### Workspace apps

An owner can add available apps to each workspace from **AppShop**; editors and viewers can open enabled apps according to their workspace role. The dashboard lists the selected workspace's added apps as shortcuts to open them. Removing an app disables it for that workspace but preserves its module-owned data for later re-enablement. AlloCat's initial allocation view is available; WhyVern and CentIpede remain non-installable previews. The app-management database functions require the sixth migration and a Data API schema cache refresh.

Future apps must implement their own workspace-scoped storage, server-side authorization and role checks as described in the [app integration guide](./src/apps/README.md). The module registry and browser workspace selection do not themselves isolate app data. An app's disabled state must also be enforced in its own database policies and functions; no future app is automatically secured by the backbone.

### Workspace records

Open **Settings** to view clients, projects and people for the selected workspace. Owners and editors can add and edit records, or archive and restore them; viewers can only view them. Archiving preserves data and relationships, and archived projects are hidden from the dashboard. Existing projects can remain without a client. People describe staffing resources and do not grant anyone login access. AlloCat data is not imported or synchronized.

On an existing installation, test and apply the seventh migration, then refresh the Data API schema cache. The migration preserves existing projects and enforces workspace isolation, same-workspace project/client links, role permissions, and archive-only removal. Test the policies on an isolated Neon branch before production use.

### AlloCat monthly allocations

After applying the ninth migration, an owner can add AlloCat in **AppShop**. Open it, select a planning year, and assign an active workspace person to a workspace project for a month. Set the percentage and commitment status (unknown, planned, or confirmed). Owners and editors can open the assignment dialog from the button, a matrix cell, a project assignment action, or a bench cell; viewers can only read. Assigning 0% clears its percentage but keeps the month and status. Per-project percentages can be 0–100 for a person and 0–1,000,000 for a placeholder, matching the standalone allocation editor. The sum across projects is not capped.

AlloCat's planning year and view controls appear in its tool-specific bar below the CrowBar header. The default **By client and project** view groups projects and their staff, displays monthly totals and FTE, and supports searching and filtering projects, expanding projects, changing client sort order and choosing visible months. Projects without clients appear under **No client**, and unassigned active projects remain visible. Average FTE always covers the full year, even when months are hidden. **By person** shows monthly bookings against available capacity, highlights over-allocation, and supports searching and filtering by department and employment type. Project notes are shown read-only and can be edited in workspace Settings.

Owners and editors can use **Assign multiple months** to apply a percentage and status to an inclusive month range. Existing allocations in the range are replaced after confirmation; the database saves the entire range atomically. This requires the eleventh migration and a Data API schema cache refresh.

The **Availability** view shows monthly capacity and allows owners and editors to schedule, edit and remove leave; viewers have read-only access. Overlapping leave impacts add up to at most 100%, and available capacity is the person's maximum capacity minus leave, floored at zero. **Bench** shows available capacity minus allocations, also floored at zero. Placeholders use 1,000,000% capacity and ignore leave in these calculations.

**Reports** provides department utilization, billable/internal effort, client/project effort, and person-level overtime, bench and leave totals. Reports include active people in the selected workspace and year, can be filtered by department and employment type, and can be exported as a CSV for the current report or a JSON report pack. Report exports contain workspace information and should be kept private.

Existing assignments for archived projects and inactive or archived people remain visible. Removing AlloCat preserves allocations and leave; re-adding it restores access. Each workspace's planning data is separate and does not copy standalone AlloCat data. Offline editing, automatic overtime capping, custom leave-type management, allocation comments, and AlloCat data migration are not implemented. CrowBar workspace exports currently exclude all app-specific data, including allocations and leave.

Test [`0009_allocat_allocations.sql`](./db/migrations/0009_allocat_allocations.sql), [`0010_allocat_leave.sql`](./db/migrations/0010_allocat_leave.sql), and [`0011_allocat_batch.sql`](./db/migrations/0011_allocat_batch.sql) on an isolated Neon branch before applying any that are not already installed, and refresh the Data API schema cache. Live Neon integration remains unverified.

### Workspace import and export

Select a workspace and open **Settings → Import and export**. Any member can export; only owners and editors can import. Exports contain clients, projects and people, including archived records and project/client links. They do not contain accounts, workspace memberships, invitations, apps or app-specific data. Files contain workspace data: store and share them securely.

Choose JSON, CSV or SQL when exporting. Import accepts only CrowBar workspace exports, not AlloCat files. Choose a file to preview its source and record counts, then confirm the import into the currently selected workspace. Existing records are skipped, never updated; repeated imports are idempotent and relationships are remapped to the destination workspace. The destination workspace name and access are unchanged. Import runs as one transaction, so an error rolls back all new records.

CSV uses `record_type` and `record_json` columns, with one JSON-encoded record per row. SQL exports contain an encoded JSON payload and a call to the authorized import function. To run one manually, replace `TARGET_WORKSPACE_ID` with the destination UUID and use a session authenticated as its owner or editor; the app itself only parses CrowBar-generated SQL exports as data and never executes uploaded SQL.

On an existing installation, test and apply the eighth migration on an isolated Neon branch first, then refresh the Data API schema cache. Live Neon integration has not yet been verified.

The console currently changes connection settings only for the current browser and does not provide shared platform configuration or continuous service monitoring. Deployment settings remain managed in the deployment environment. Setup is a UI onboarding gate, not a replacement for database authorization. An administrator with separate direct database or Neon Auth privileges may bypass CrowBar's restrictions; those privileges must be controlled independently. Future workspace-scoped tables and privileged functions must enforce and test the same separation.

On an existing deployment, the third migration does not convert or remove existing setup administrators or memberships. The older `platform_admins` table remains a setup-only role; existing setup administrators may retain workspace access. Grant the new role separately to a non-member account as above. If setup is incomplete, either an existing setup administrator or a new platform administrator may complete it.

The app no longer saves or displays offline dashboard snapshots. Previously saved snapshots may remain in browser storage until site data is cleared, and data already copied or displayed cannot be recalled. The service worker caches the app shell; it does not cache authenticated API responses.

## GitHub Pages deployment

The workflow in [`.github/workflows/pages.yml`](./.github/workflows/pages.yml) builds and deploys the static app on pushes to `main`. It can also be run manually with **Actions > Deploy to GitHub Pages > Run workflow**. Deployments use the `github-pages` environment and do not apply database migrations.

1. In GitHub repository **Settings > Pages**, choose **GitHub Actions** as the build and deployment source.
2. Optionally, in **Settings > Secrets and variables > Actions > Variables**, set `VITE_NEON_AUTH_URL` and `VITE_NEON_DATA_API_URL` to the public URLs for the intended Neon branch. These values are embedded in the publicly downloadable app; never put passwords, connection strings, or privileged keys in them. If unset, each browser is guided through entering its own URLs.
3. Configure Neon Auth's trusted domains to include `https://ictismylife-dev.github.io`, and complete the database and first-time setup above. Configure production email and verify RLS before exposing real data.
4. Merge the changes into `main` or run the workflow manually on the intended branch. Once deployed, the expected site URL is <https://ictismylife-dev.github.io/CrowBar/>. Changing a variable requires another workflow run to rebuild the site.

The workflow derives the Pages base path from the repository name. Local development continues to use `/`; to check the Pages build locally, run `npm run build -- --base=/CrowBar/`, `node --test tests/pages-build.test.mjs`, then `npm run preview -- --base=/CrowBar/` and open `/CrowBar/`.

## Next decisions and work

- Configure production email/OAuth, trusted domains, and Neon branch/Data API settings before launch.
- Validate the shared entity ownership matrix with future app requirements before adding shared tables or contracts.
- Validate the project's status vocabulary and the RLS policies against separate workspaces and all three roles.
- Live-test administrator bootstrap, setup RPC authorization, and workspace isolation against the configured Neon branch before launch.
- Live-test workspace invitations, role changes, removal, expiration, and administrator separation against Neon Auth and the Data API before launch.
- Continue the staged AlloCat planning integration; decide on any opt-in data migration separately.

CrowBar must not inherit standalone AlloCat's current public-access policies or UI-only account model.

## License

CrowBar is licensed under the [Apache License 2.0](./LICENSE).
