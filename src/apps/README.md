# CrowBar apps

Each bundled app lives in its own directory here. Apps are trusted code included in the CrowBar build, not independently installed packages or a security sandbox. AlloCat has an initial monthly allocation component; WhyVern and CentIpede are planned catalog entries.

To add an app:

1. Give it a stable, unique ID matching `^[a-z][a-z0-9-]{0,62}$`. Add its component and an `available` entry conforming to `CrowBarApp` in `types.ts`, then register it in `index.ts`. The component receives the current workspace ID, name, and role; it must scope every data operation to that workspace and clear or cancel stale work when the workspace changes.
2. Add a migration that registers the same ID in `public.app_catalog`. Apply it before deploying the matching build and refresh the Data API schema cache. Only trusted database operators can register apps. Planned entries must not be registered as available.
3. Give every module-owned record a `workspace_id` with an appropriate foreign key to `public.workspaces`. Do not reference `workspace_apps` with cascading deletion: removing an app preserves its data.
4. Enforce access on the server for every module-owned table and privileged function. RLS policies must check `public.is_workspace_app_enabled(workspace_id, 'your-app-id')` for reads and writes, and also enforce the required workspace role for each operation. In particular, viewers must not be given editor writes. The helper checks membership, app enablement, and platform administrator separation; it does not check the member's role.
5. Test two workspaces, owners, editors, viewers, nonmembers and platform administrators, including disabled apps and re-enablement with preserved data. Include users belonging to multiple workspaces and verify that the app's queries use the selected workspace ID.

An available app also receives `toolbarSlot`, a nullable element immediately below the CrowBar header. Apps can render their own controls there with a React portal, falling back to inline controls when the slot is unavailable. Controls are removed automatically when the app closes or the workspace changes; the slot is not an authorization boundary.

The shared workspace and project tables are owned by CrowBar and keep their existing RLS; disabling a module does not remove access to shared core data. RLS protects workspace membership and module enablement, not the browser's selected-workspace state. A member of multiple workspaces can use their authorized data in each, so the component must still scope queries explicitly. Passing a workspace ID or hiding a button is never an authorization boundary.

Do not expose database credentials or trust a client-supplied user or role. Module-owned database functions need explicit authorization, restricted execution grants, and a fixed search path. A new module is not workspace-isolated merely because it is registered: its own data and functions must implement and test these rules.
