# CrowBar

CrowBar is a mobile-first project-management hub that brings focused tools into one shared workspace. The initial release is intentionally a small hub, not a full project-management suite.

## Initial product scope

The first release focuses on:

- **App launcher:** a consistent place to open available CrowBar modules and distinguish them from future candidates; AlloCat is not yet integrated.
- **Project dashboard:** an at-a-glance view of workspace projects, showing each project's name and status with clear navigation into its available modules.
- **Shared foundation:** workspace membership, identity, authorization, and stable workspace/project IDs that modules use through explicit contracts.

The first release does not attempt to provide task management, chat, billing, or a full reporting suite. Those are potential future modules, not implied commitments.

## Product architecture

CrowBar will start as a modular monolith with a responsive PWA shell. The hub owns cross-cutting identity, workspace membership, project identity, and navigation. Each product area remains a bounded module and uses shared IDs/contracts rather than reaching into another module's internal state or storage. The entity ownership matrix below is the boundary for future modules.

AlloCat is a candidate future module, not part of the current implementation. Do not migrate its code or data until shared entity ownership, project relationships, and storage responsibilities have been agreed.

## Proposed shared data ownership matrix

| Entity | System of record | Shared with modules | Ownership notes |
| --- | --- | --- | --- |
| Login identity and credentials | Neon Managed Better Auth | Identity reference only | CrowBar and modules use the authenticated user ID; never copy passwords or treat business/resource records as login accounts. |
| User profile | CrowBar core | Yes | Store only common account display fields here. Module-specific preferences stay with the module. |
| Workspace and membership | CrowBar core | Yes | Workspace IDs scope shared and module-owned rows. Owner/Editor/Viewer authorization is enforced by RLS. |
| Project | CrowBar core | Yes | Canonical project ID and agreed common name/status. Module-specific project fields belong in module-owned extension records. |
| App/module catalog | CrowBar core | Yes | CrowBar owns navigation and module availability; a listed/planned module does not imply its data is integrated. |
| Client/account | AlloCat module initially | Not yet | Keep AlloCat's client records module-owned until another module has a concrete need for a shared client/account entity. |
| Resource people | AlloCat module | No by default | AlloCat staffing records are not CrowBar user profiles or workspace memberships. Link to a login only if a future workflow requires it. |
| Departments, leave types, planning years | AlloCat module initially | Not yet | Revisit ownership only if other apps need the same governed entities. |
| Allocations, leave, capacity calculations | AlloCat module | References shared project/workspace IDs | Preserve domain rules and monthly details inside the resource-planning bounded context. |
| Reports and derived metrics | Owning module | Consume through explicit read contracts | Do not make a report or cached metric a competing source of truth. |

This is a proposed baseline, not a complete enterprise schema. Before integrating another app, confirm each entity's owner, lifecycle, shared fields, access rules, and stable ID contract. A module may extend a shared entity through a keyed extension table, but should not duplicate its identity or write another module's tables directly.

## Future AlloCat integration considerations

AlloCat currently runs as a React/TypeScript/Vite application. It stores a local SQLite database through `sql.js` and browser storage, with optional Supabase collaboration. Its documented local account roles only control the UI, and its documented Supabase migration allows public workspace reads and writes. These are not an acceptable shared authorization boundary for CrowBar.

When integration is approved:

1. Establish database-enforced workspace and module authorization through tested RLS policies.
2. Link AlloCat planning records to stable CrowBar workspace and project IDs.
3. Keep planning-specific records (people, allocations, leave, departments, planning years) distinct from shared identity and project ownership.
4. Inventory browser-local and Supabase-backed workspaces before selecting migration paths.
5. Make migration explicit and recoverable: validate source data, preserve a backup, show the target mapping, report conflicts, and do not silently merge or delete source data.
6. Preserve AlloCat's core capacity calculations and resource-planning workflows while adapting its UI for mobile use.

### Preliminary data mapping

AlloCat's local SQLite schema is normalized across `people`, `clients`, `projects`, `allocations`, `leaves`, `departments`, `planning_years`, `leave_types`, and `workspace_meta`. Allocations contain twelve monthly percentages and twelve monthly commitment statuses. Its current Supabase sync instead uses a fixed workspace ID (`default`) and stores several entity payloads as JSONB in `workspace_*` tables; the migration must support both source formats.

- CrowBar's `workspaces` and `projects` are the current proposed canonical core. AlloCat's `planned`, `active`, and `completed` project statuses can map to CrowBar statuses; preserve the AlloCat-specific project fields (`client`, code, billable, color, and notes) in a module-owned extension keyed by the CrowBar project ID.
- Keep AlloCat clients as module-owned records and retain their relationship to the linked CrowBar projects.
- Keep AlloCat staffing `people` separate from CrowBar login users and workspace members. Resource records describe people being planned; they are not identities.
- Keep departments, planning years, leave types, allocations, and leave in the AlloCat module, scoped to a CrowBar workspace. Allocation rows should reference the canonical CrowBar project and the AlloCat resource person.
- Preserve source IDs or maintain an import crosswalk. Stage a dry-run, validate references and monthly values, require confirmation, then commit the import transactionally with a backup and recovery path.
- Do not migrate AlloCat local account passwords or Supabase anonymous identities. Users authenticate with CrowBar; collaboration membership is a separate, explicit step.

AlloCat's offline-editing behavior is intentionally undecided until integration is back in scope. It currently supports local editing through SQLite; do not silently remove that capability.

## Platform direction

- **Frontend:** React + TypeScript + Vite, delivered as a responsive PWA. This matches AlloCat's current UI stack and supports extracting its planning module without a full framework rewrite.
- **Database:** Neon-hosted PostgreSQL with strict row-level security (RLS).
- **Authentication and ordinary app queries:** Neon Managed Better Auth with the Neon Data API and `@neon/neon-js`.
- **Offline:** cache the PWA shell and recently viewed dashboard for read-only access; require connectivity for edits in the first release.
- **Dashboard:** show project name and status only. Do not infer completion percentages or health scores without agreed source data.
- **Workspace roles:** Owner, Editor, and Viewer, enforced in PostgreSQL RLS. Defer invitations; the MVP can begin with an owner-created workspace.

The browser may use the Neon Data API, but must never receive a database connection string or privileged database credentials. The Data API relies on PostgreSQL grants and RLS policies for access control; every exposed table must have reviewed, tested policies before it is reachable. CrowBar will keep workspace membership and any product-specific roles in explicit database tables and use those relationships in RLS policies.

Neon's Managed Better Auth Organization plugin is currently beta. Do not make CrowBar's core workspace authorization depend on it; evaluate it separately for future invitations and organization UX. Authenticated identity is not proof of workspace membership.

## Local development

Requirements: Node.js 22.12 or newer and a Neon branch with Managed Better Auth and the Data API enabled.

1. Create a Neon project/branch, enable Managed Better Auth and the Data API, and configure Neon Auth as the Data API JWT provider.
2. Apply [`db/migrations/0001_crowbar_core.sql`](./db/migrations/0001_crowbar_core.sql) to that database. The migration enables RLS policies and grants only the table operations needed by the first-release UI.
3. Copy `.env.example` to `.env.local` and set `VITE_NEON_AUTH_URL` and `VITE_NEON_DATA_API_URL` to the public endpoint URLs shown for the branch. These are service URLs, not a PostgreSQL connection string; never put database credentials or privileged keys in a `VITE_*` variable.
4. Run `npm install`, `npm run dev`, `npm run lint`, and `npm run build`.

The browser stores the last successfully loaded dashboard snapshot locally for read-only offline use and clears it on sign-out. Do not use this on a shared device unless its local data is protected. The service worker caches the app shell; it does not cache authenticated API responses.

## Next decisions and work

- Configure production email/OAuth, trusted domains, and Neon branch/Data API settings before launch.
- Validate the shared entity ownership matrix with future app requirements before adding shared tables or contracts.
- Validate the project's status vocabulary and the RLS policies against separate workspaces and all three roles.
- Add member invitations after the initial workspace and authorization model is validated.
- Defer the full AlloCat audit, offline-behavior decision, and opt-in migration specification until integration is explicitly resumed.

The first CrowBar data model stays small: a workspace, its members, and projects with name/status. AlloCat is only represented as a planned module in this first slice; its code, data, and workflows have not been migrated. CrowBar must not inherit AlloCat's current public-access policies or UI-only account model.
