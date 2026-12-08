# CrowBar

CrowBar is an authenticated application launcher backed by AWS RDS PostgreSQL.

## Requirements

- Node.js 22+ or Bun
- AWS RDS for PostgreSQL

## Database setup

1. Allow the CrowBar backend to connect to RDS on port `5432`.
2. Apply [rds/schema.sql](rds/schema.sql) to the database.
3. Copy `.env.example` to `.env` and configure the `RDS_*` values.
4. For IAM authentication, use an AWS IAM role where possible and set `RDS_AUTH_MODE=iam`. Outside AWS, configure AWS credentials server-side.
5. Generate a stable session signing key:
   ```bash
   openssl rand -hex 32
   ```
   Store the result as `SESSION_SECRET`.
6. Verify the connection:
   ```bash
   bun run db:check
   ```

Password authentication is also supported with `RDS_AUTH_MODE=password` and `RDS_PASSWORD`. Existing Supabase data can be migrated with [rds/migrate-from-supabase.sql](rds/migrate-from-supabase.sql).

## Local development

```bash
bun install
cp .env.example .env
bun run dev
```

Open `http://localhost:3000`.

## Deployment

GitHub Pages can host only the static frontend. Deploy `server.ts` separately to a Node.js host with network access to RDS.

On the backend, configure:

```env
RDS_AUTH_MODE=iam
RDS_HOST=your-rds-endpoint
RDS_PORT=5432
RDS_DATABASE=postgres
RDS_USER=crowbar_db
RDS_REGION=eu-north-1
SESSION_SECRET=your-generated-secret
CORS_ORIGIN=https://your-username.github.io
```

Then:

1. Set GitHub Pages **Source** to **GitHub Actions**.
2. Add `VITE_API_BASE_URL` as an Actions variable containing the public backend URL.
3. Push to `main`.

Never place AWS or database credentials in `VITE_*` variables; Vite embeds them into the public frontend bundle.

## Commands

| Command | Description |
| :--- | :--- |
| `bun run dev` | Start development mode |
| `bun run build` | Build the static frontend |
| `bun run start` | Start the production Express server |
| `bun run db:check` | Test the RDS connection |
| `bun run lint` | Run TypeScript checks |

## Security

- Keep AWS, RDS, and session credentials server-side.
- Prefer an AWS IAM role with limited `rds-db:connect` permission.
- Keep RDS private and restrict port `5432` to the backend security group.
- Never commit `.env` files or use `CORS_ORIGIN=*` for authenticated APIs.
