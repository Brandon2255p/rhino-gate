# Deploying Rhino Gate

Three parts: a Supabase project (database + sign-in), the portal on Vercel, and the worker as a container (Coolify).

## 1. Supabase

1. Create a project (region close to the worker; Together uses Frankfurt).
2. In GitHub → this repo → Settings → Secrets and variables → Actions: variable `SUPABASE_PROJECT_REF`, secret
   `SUPABASE_ACCESS_TOKEN` (and optionally `SUPABASE_DB_PASSWORD`). Every push to `main` applies new migrations
   (`.github/workflows/migrate.yml`).
3. Auth → Providers → Email: on, with **email OTP** (the portal signs in with a 6-digit code). Set the site URL to
   `https://rhino-gate.com`. Use a real SMTP sender (e.g. Resend) before inviting customers.
4. After you sign in to the portal once, make yourself the first lead (SQL editor). Everyone after that you add in
   the portal: **Staff** → Add someone to the staff.
   ```sql
   insert into public.admins (profile_id, role) select id, 'lead' from auth.users where email = 'brandon@…';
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
- Alert emails (optional): `RG_RESEND_API_KEY`, `RG_EMAIL_FROM=Rhino Gate <alerts@rhino-gate.com>`,
  `RG_STAFF_EMAILS=brandon@rhino-gate.com` (only used when no staff member has an address for an alert; see below)

One container is enough to start; run more and they share the queue safely (`for update skip locked`). Check it with
`docker exec <container> rhino-gate-worker check`.

The worker runs customer code's tooling only, never the code itself, as an unprivileged user. Running customers'
tests and coverage (next step in `docs/plan.md`) needs a sandbox per job with no network after install.

### Alert emails (Resend)

1. In Resend, **Domains → Add domain** `rhino-gate.com` and add the DNS records it shows (SPF, DKIM, and the MX for
   bounces) at your DNS provider. Wait for **Verified**.
2. **API Keys → Create**, permission **Sending access**, domain `rhino-gate.com`. Put it in Coolify as
   `RG_RESEND_API_KEY` and restart the worker; its first log line says where alerts go.

| Email | To | When |
|---|---|---|
| Held for your review (once per hold, with the deadline) | the task's assignee and the customer's reviewers; leads if none | a pull request is held |
| Critical | those staff, every lead, and everyone in the customer's account | T4: blocked, or critical on Scan / an unassigned repo |
| Due within the hour | the customer's reviewers (leads if none) | a hold is an hour from its review window |
| Released after the window / merged while held | the customer's reviewers (leads if none) | the SLA sweep releases a hold, or it's merged anyway |
| You're on the Rhino Gate staff | the person a lead added | a lead adds someone on the Staff page |
| Your change was approved / sent back | everyone in the customer's account | a staff decision is published |

Emails are written to `private.email_outbox` in the same step as the event and sent by the worker's loop: a failure
retries with backoff, and the outbox key doubles as Resend's idempotency key, so nothing is sent twice. They carry
titles, finding names and links, never code. The same Resend domain can send Supabase's sign-in emails: Supabase →
Authentication → Emails → SMTP, host `smtp.resend.com`, port 465, user `resend`, password a Resend API key.

## 5. Try it on your own businesses

1. Sign in, create an account (e.g. "Brandon's businesses"), accept the NDA.
2. Add businesses: **InboxForge** and **Together** (the workflow asks what each is for and how it's built).
3. **GitHub & repos** → Install the GitHub App → pick `inboxforge`, `inboxforge-ui`, `together`.
4. Group the repos: both InboxForge repos into InboxForge, `together` into Together.
5. In **Customers** (staff), set each business's plan (Guard to try holds).
6. Make **Rhino Gate** a required check on `main` in each repo, then open a pull request that touches auth.
