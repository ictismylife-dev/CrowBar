# CrowBar

CrowBar is a web application and internal tool launcher with account registration, login, and personal workspace organization backed by Supabase.

## Features

- **Account Registration & Login**: Email/password sign-up and sign-in via Supabase Auth, plus an optional first-run PoC admin setup for quick testing before connecting Supabase.
- **Application Directory**: Create, edit, remove, and launch custom HTTP/HTTPS application cards with custom icons, categories, and notes.
- **Instant Discovery**: Filter by category in the sidebar, sort by recently added, most launched, recently launched, or name, and search with the `/` keyboard shortcut.
- **Launch Tracking**: Opens target applications safely in a new browser tab while tracking launch counts and timestamps.
- **Dual Hosting Support**: Runs with an Express backend (`server.ts`) or as a pure static site on GitHub Pages (`./dist`).

---

## Prerequisites

- **Node.js 22+**
- A **Supabase** project (optional if testing only with PoC mode)

---

## Supabase Setup

1. Open your Supabase project and navigate to **SQL Editor**.
2. Run the contents of [`supabase/schema.sql`](supabase/schema.sql) to create the `public.applications` table and Row-Level Security (RLS) policies.
   *(You can also copy this SQL directly from the **SQL Schema** button inside the app.)*
3. Copy your **Project URL** and **Anon Key** from **Project Settings -> API**.

---

## Local Development (Full-Stack Server)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create a `.env` file based on `.env.example` and configure your credentials:
   ```env
   SUPABASE_URL="https://your-project.supabase.co"
   SUPABASE_ANON_KEY="your-supabase-anon-key"

   # Optional: pre-configure PoC testing credentials
   POC_ADMIN_USERNAME="admin"
   POC_ADMIN_PASSWORD="your-test-password"
   ```
3. Start the development server on port `3000`:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000`.

---

## Deploying to GitHub Pages

CrowBar includes a pre-configured workflow at [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) and builds with relative asset paths (`./`), `.nojekyll`, and a `404.html` SPA fallback.

1. Push the repository to GitHub with `main` as your default branch.
2. In your GitHub repository, open **Settings -> Pages** and set **Source** to **GitHub Actions**.
3. *(Optional for live Supabase persistence)* Configure your Supabase project credentials in **Settings -> Secrets and variables -> Actions**:
   - **Variable**: `VITE_SUPABASE_URL`
   - **Secret**: `VITE_SUPABASE_ANON_KEY`
4. Push to `main` (or run the **Deploy CrowBar to GitHub Pages** workflow manually from the **Actions** tab).

When hosted statically on GitHub Pages without the Express server, CrowBar automatically detects static mode and communicates directly with your Supabase project (or uses the browser Web Crypto PoC setup if `VITE_SUPABASE_*` variables are omitted).

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Runs the Express + Vite development server on port `3000` |
| `npm run build` | Builds the static production bundle into `dist/` |
| `npm run start` | Starts the Express production server (`node server.ts`) |
| `npm run preview` | Previews the built `dist/` bundle locally |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm run clean` | Removes `dist/` and generated server artifacts |

---

## Security Notes

- In server mode (`server.ts`), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `POC_ADMIN_*` stay strictly on the server and are never bundled into client code.
- Auth session tokens are held in React memory rather than `localStorage`.
- All Supabase queries enforce Row-Level Security (`auth.uid() = user_id`), and application launch URLs are validated to allow only `http:` and `https:` protocols.
