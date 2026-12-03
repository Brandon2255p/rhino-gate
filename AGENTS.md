## Linting

**Never edit `eslint.config.mjs` or any lint rules without the user's explicit authorization.** The lint rules
enforce the MVVM boundaries below (same rules as Together and inboxforge-ui).

---

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## What this is

Rhino Gate: senior human review of AI-written code. Three parts in one repo:

```
app/, components/, lib/   the portal (Next.js 16): customers manage accounts, businesses, knowledge and repos;
                          staff work the task board and decide reviews
supabase/                 the database (declarative schema, generated migrations, PGlite tests)
worker/                   the review worker (Python, uv): GitHub App, scanners, risk tiers, check runs, SLA sweep
```

The web app never holds the GitHub App's private key; the worker never serves HTTP. They meet in Postgres: the webhook
route queues deliveries (`v1_record_github_delivery`), the worker claims jobs from `private.jobs`.

## Architecture: MVVM (same style as Together)

```
lib/models/            Domain types. No logic, no IO.
lib/format.ts          Labels, tones and dates for the UI. Tested.
lib/github/            Webhook signatures, signed install state, OAuth install check. Server only. Tested.
lib/backend/
├── interfaces/        ServerBackendService: the contract between screens and data
├── services/stub/     In-memory stub with seed data (USE_STUB_DATABASE=true)
├── services/real/     Supabase implementation (row-level security decides what each person sees)
├── server.ts          serverBackend: picks stub or real
└── webhooks.ts        recordGithubDelivery (secret key, webhook route only)
lib/actions/           Server actions ("use server"). The only way client code reaches serverBackend.

app/<route>/
├── page.tsx           Server Component: loads the screen's data through serverBackend, renders the View
├── view.tsx           Client Component: wires the view-model to a screen component
└── view-model.ts      Client hook: state + ALL IO (server actions, routing, refresh)

components/
├── ui/                The design system (tokens in app/globals.css)
├── brand/             The rhino mark (traced from public/brand) and the Ndebele band
└── <feature>/         Screens: pure UI. Props in, callbacks out.
```

Unlike Together, pages load their data on the server: the portal is a work tool used online, not a local-first app.

### Where IO happens

**Only in view-models (`app/**/view-model.ts`), server pages (`app/**/page.tsx`) and route handlers
(`app/api/**`).** Components never import `lib/actions`, `lib/backend`, `lib/supabase` or `next/navigation`.

### Stub backend

With `USE_STUB_DATABASE=true` / `NEXT_PUBLIC_USE_STUB_DATABASE=true` (the default in `.env.example`) the app runs on
seed data in `lib/backend/services/stub/seed.ts`: Brandon's own businesses (InboxForge with two repos, Together with
one) and a sample customer with a held pull request. The stub user is customer and staff, so every screen is reachable.
Any 6-digit code signs in; `000000` fails. Every stub call logs `[stub] …`.

## Database: declarative schema

The schema lives in `supabase/schemas` (`types/`, `tables/`, `internal/`, `private/`, `functions_vN/`, `triggers/`).
Its load order is set by `schema_paths` in `supabase/config.toml`.

- **Never create or edit files in `supabase/migrations` by hand.** Change the schema files; the "Build migrations"
  workflow commits the generated migration on every branch push, or run `just create-migration <name>` locally.
- **App-facing functions are versioned**: `functions_v1/v1_<name>.sql` defines `public.v1_<name>`. To change a
  signature or behaviour, add `functions_v2/v2_<name>.sql` and keep v1 until no client uses it.
- **Staff functions** start with `perform public.assert_admin();` (any staff), `assert_lead()` (leads), or
  `assert_staff_for(account)` / `assert_staff_for_pr(pr)` (staff assigned to that customer; leads always). Customer
  data is scoped by `account_id in (select public.my_account_ids())`; staff by
  `account_id in (select public.staff_account_ids())` (leads: every account; reviewers: their assigned customers).
- **The worker's queue** lives in the `private` schema, which the API doesn't expose.
- After any schema change, run `pnpm test:db` and add checks to `supabase/tests/schema.test.mjs`; worker queries are
  covered by `worker/tests/test_worker_integration.py` on a real Postgres.

Details: `docs/database.md`.

## Worker

Python 3.13 with uv, in `worker/`. Pure decisions (`analysis/rules.py`, `decide.py`, `report.py`) are unit tested;
`jobs.py` is tested end to end against Postgres with a fake GitHub. Rules can only raise a pull request's tier; the AI
can raise it to T3 (held for a human) but never to T4 (blocked) and never approves anything. Keep it that way.

Scanner licences: Gitleaks (MIT), OSV-Scanner (Apache-2.0), Opengrep (LGPL-2.1) with Rhino Gate's own rules in
`worker/rules`. Don't add Semgrep registry rules (not licensed for use as a service) or CodeQL (needs GitHub Advanced
Security for private code).
