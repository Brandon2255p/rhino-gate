# Deploying Rhino Gate

Three parts: a Supabase project (database + sign-in), the portal on Vercel, and the worker as a container (Coolify).

## 1. Supabase

1. Create a project (region close to the worker; Together uses Frankfurt).
2. In GitHub → this repo → Settings → Secrets and variables → Actions: variable `SUPABASE_PROJECT_REF`, secret
   `SUPABASE_ACCESS_TOKEN` (and optionally `SUPABASE_DB_PASSWORD`). Every push to `main` applies new migrations
   (`.github/workflows/migrate.yml`).
3. Auth → Providers → Email: on, with **email OTP** (the portal signs in with a 6-digit code). Set the site URL to
   `https://rhino-gate.com`. Use a real SMTP sender (e.g. Resend) before inviting customers.
4. After you sign in to the portal once, make yourself staff (SQL editor):
   ```sql
   insert into public.admins (profile_id) select id from auth.users where email = 'brandon@…';
   ```

## 2. GitHub App

Follow [`docs/github-app.md`](github-app.md).

## 3. Portal (Vercel)

Import the repo. Environment variables (see `.env.example`):

- `USE_STUB_DATABASE=false`, `NEXT_PUBLIC_USE_STUB_DATABASE=false`
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
- `NEXT_PUBLIC_SITE_URL=https://rhino-gate.com`
- `GITHUB_APP_SLUG`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_STATE_SECRET`

Point `rhino-gate.com` (or `app.rhino-gate.com`, keeping the marketing site on the apex) at the project, and update
the GitHub App's URLs to match.

## 4. Worker (Coolify)

Create a Dockerfile application from this repo with **Dockerfile location** `worker/Dockerfile` and **build context**
the repo root. Environment:

- `RG_DATABASE_URL`: the Supabase **session pooler** connection string as `postgres` (the worker uses the private
  schema, which the API doesn't expose)
- `RG_GITHUB_APP_ID`, `RG_GITHUB_PRIVATE_KEY` (paste the PEM; `\n` for newlines is fine)
- `RG_ANTHROPIC_API_KEY` (optional), `RG_PORTAL_URL=https://app.rhino-gate.com`

One container is enough to start; run more and they share the queue safely (`for update skip locked`). Check it with
`docker exec <container> rhino-gate-worker check`.

The worker runs customer code's tooling only, never the code itself, as an unprivileged user. Running customers'
tests and coverage (next step in `docs/plan.md`) needs a sandbox per job with no network after install.

## 5. Try it on your own businesses

1. Sign in, create an account (e.g. "Brandon's businesses"), accept the NDA.
2. Add businesses: **InboxForge** and **Together** (the workflow asks what each is for and how it's built).
3. **GitHub & repos** → Install the GitHub App → pick `inboxforge`, `inboxforge-ui`, `together`.
4. Group the repos: both InboxForge repos into InboxForge, `together` into Together.
5. In **Customers** (staff), set each business's plan (Guard to try holds).
6. Make **Rhino Gate** a required check on `main` in each repo, then open a pull request that touches auth.
