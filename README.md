# CrowBar

CrowBar is a web application and internal tool launcher with account registration, login, and personal workspace organization backed by **AWS RDS (PostgreSQL)**.

## Features

- **Account Registration & Login**: Email/password registration and login stored in AWS RDS PostgreSQL (`public.users`) with salted `scrypt` password hashes and HMAC-signed session tokens, plus an optional PoC testing account for quick trials.
- **Application Directory**: Create, edit, remove, and launch custom HTTP/HTTPS application cards with custom icons, categories, and notes.
- **Instant Discovery**: Filter by category in the sidebar, sort by recently added, most launched, recently launched, or name, and search with the `/` keyboard shortcut.
- **Launch Tracking**: Opens target applications safely in a new browser tab while recording launch counts and timestamps in PostgreSQL.
- **Flexible Deployment**: Run full-stack with the Express server (`server.ts`) connected to AWS RDS, or host the static frontend on GitHub Pages pointing to your deployed CrowBar API via `VITE_API_BASE_URL`.

---

## Prerequisites

- **Node.js 22+** (or **Bun**)
- An **AWS RDS for PostgreSQL** instance (optional if testing only with PoC mode)

---

## AWS RDS Setup

1. Ensure the PostgreSQL instance in **AWS RDS** allows your server's IP/security group to reach port `5432`.
2. Apply the schema in [`rds/schema.sql`](rds/schema.sql):
   ```bash
   psql "host=<RDS_HOST> port=5432 dbname=<RDS_DATABASE> user=<RDS_USER> sslmode=require" -f rds/schema.sql
   ```
   *(You can also copy the SQL directly from the **SQL Schema** button inside the app.)*
3. Configure your server environment variables (see `.env.example`):

   **Option A — AWS RDS IAM Database Authentication (pre-configured default):**
   CrowBar defaults to your RDS PostgreSQL instance (`eu-north-1`, `crowbar-instance-1.ch8m6ay60680.eu-north-1.rds.amazonaws.com`, port `5432`, database `postgres`, user `crowbar_db`, SSL enabled with `rejectUnauthorized: false`) and allows overriding any value via environment variables:
   ```env
   RDS_AUTH_MODE="iam"
   RDS_REGION="eu-north-1"
   RDS_HOST="crowbar-instance-1.ch8m6ay60680.eu-north-1.rds.amazonaws.com"
   RDS_PORT="5432"
   RDS_DATABASE="postgres"
   RDS_USER="crowbar_db"
   RDS_SSL="true"
   # Required when running outside an AWS IAM role (ECS/EC2/App Runner):
   AWS_REGION="eu-north-1"
   AWS_ACCESS_KEY_ID="your-access-key-id"
   AWS_SECRET_ACCESS_KEY="your-secret-access-key"
   SESSION_SECRET="a-long-random-secret"
   ```
   CrowBar uses `@aws-sdk/rds-signer` with a per-connection async password provider on `pg.Pool`, automatically generating a fresh 15-minute IAM auth token for every new database connection. Test connectivity anytime with `bun run db:check`.

   **Option B — Standard PostgreSQL Password Authentication:**
   ```env
   RDS_AUTH_MODE="password"
   RDS_HOST="your-instance.region.rds.amazonaws.com"
   RDS_PORT="5432"
   RDS_DATABASE="postgres"
   RDS_USER="postgres"
   RDS_PASSWORD="your-rds-password"
   RDS_SSL="true"
   ```
   *(Optional for either mode: set `RDS_CA_CERT` and `RDS_SSL_REJECT_UNAUTHORIZED="true"` to pin the AWS RDS CA bundle.)*

---

## Migrating Existing Data from Supabase to AWS RDS

See [`rds/migrate-from-supabase.sql`](rds/migrate-from-supabase.sql) for the complete step-by-step migration guide:

1. Apply `rds/schema.sql` on your AWS RDS PostgreSQL database.
2. Export `public.applications` and `auth.users` metadata from Supabase using `psql \copy`.
3. Load the CSVs into the staging tables in AWS RDS (`public.supabase_users_staging` and `public.supabase_applications_staging`).
4. Because Supabase GoTrue uses internal `bcrypt` hashes in `auth.users`, migrated users register fresh `scrypt` passwords in CrowBar; running the transfer `INSERT ... SELECT` in `rds/migrate-from-supabase.sql` automatically re-links their historical application cards by email address.

---

## Local Development

1. Install dependencies:
   ```bash
   bun install
   ```
2. Create a `.env` file from `.env.example` with your AWS RDS credentials (or set `POC_ADMIN_USERNAME` and `POC_ADMIN_PASSWORD` for PoC testing).
3. Start the Express + Vite development server on port `3000`:
   ```bash
   bun run dev
   ```
4. Open `http://localhost:3000`.

---

## Deploying Frontend to GitHub Pages

CrowBar includes a GitHub Actions workflow at [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) that builds static assets with relative paths (`./`), `.nojekyll`, and a `404.html` SPA fallback.

Because browsers cannot connect directly to AWS RDS over PostgreSQL TCP sockets, deploy the Express server (`server.ts`) to a Node host (AWS App Runner, ECS, EC2, or Cloud Run) with your `RDS_*` secrets and `CORS_ORIGIN="https://<your-username>.github.io"`, then:

1. In GitHub **Settings -> Pages**, set **Source** to **GitHub Actions**.
2. In GitHub **Settings -> Secrets and variables -> Actions -> Variables**, add `VITE_API_BASE_URL` pointing to your deployed CrowBar Express API URL.
3. Push to `main` (or trigger the workflow manually). If `VITE_API_BASE_URL` is omitted, the GitHub Pages site runs in browser-local PoC mode.

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `bun run dev` | Runs the Express + Vite development server on port `3000` |
| `bun run build` | Builds the static production bundle into `dist/` |
| `bun run start` | Starts the Express production server (`node server.ts`) |
| `bun run preview` | Previews the built `dist/` bundle locally |
| `bun run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `bun run clean` | Removes `dist/` and generated server artifacts |

---

## Security Notes

- All `RDS_*`, `SESSION_SECRET`, and `POC_ADMIN_*` credentials remain strictly on the server in environment variables and are never bundled into client code.
- Passwords are salted and hashed on the server with `crypto.scryptSync` and verified using `crypto.timingSafeEqual`.
- All PostgreSQL queries use parameterized placeholders (`$1, $2, ...`) and enforce `user_id` ownership checks on every read and mutation.
- Session tokens are stored strictly in React memory (never `localStorage`), and cross-origin access requires an explicit `CORS_ORIGIN` allowlist (never `*`).
