<p align="center"><img src="public/brand/rhino-mark.svg" width="120" alt="Rhino Gate"></p>

# Rhino Gate

Senior human review of AI-written code, from Cape Town. Founders install a GitHub App and keep shipping; every pull
request is risk-scored, everyday changes pass, and changes to sign-in, payments, personal data, infrastructure or CI
wait for a senior review.

```mermaid
flowchart LR
  GH[GitHub] -- webhook --> W1[Portal /api/github/webhook<br/>checks signature]
  W1 -- v1_record_github_delivery --> Q[(Postgres<br/>private.jobs)]
  Q --> WK[Worker<br/>rules · Gitleaks · OSV · Opengrep · tests · AI draft]
  WK -- tier T0–T4 + plan --> GH
  WK -- held / critical --> T[(tasks)]
  T --> B[Staff task board]
  B -- v1_admin_decide --> Q
  C[Customer portal<br/>accounts · businesses · knowledge · repos · NDA] --> DB[(Supabase)]
```

| Part | Stack | Where |
|---|---|---|
| Portal (customers + staff) | Next.js 16, Tailwind 4, MVVM like Together | `app/`, `components/`, `lib/` → Vercel |
| Database + sign-in | Supabase Postgres, declarative schema, email OTP | `supabase/` |
| Review worker | Python 3.13, uv, psycopg, GitHub App | `worker/` → Docker on Coolify |

## Run it locally

```sh
just install
cp .env.example .env.local     # the stub backend: no database needed
just dev                       # http://localhost:3000, any 6-digit code signs in
```

The stub is seeded with your own setup: InboxForge (two repos), Together (one repo), and a sample customer with a held
PayFast pull request on the staff board.

## Checks

```sh
pnpm run ci                    # lint, typecheck, unit tests, database tests (PGlite)
cd worker && uv run pytest     # worker; add RG_TEST_DATABASE_URL for the end-to-end tests on Postgres
pnpm build && pnpm start & pnpm test:e2e   # browser walk-through on the stub
```

CI runs all of these, builds the worker image (proving the pinned scanners download), and checks the migrations apply.

## Docs

- [`docs/deploy.md`](docs/deploy.md): Supabase, Vercel, Coolify, and trying it on your own repos
- [`docs/github-app.md`](docs/github-app.md): creating the GitHub App, the install flow, holds and overrides
- [`docs/database.md`](docs/database.md): tables, row-level security, functions
- [`docs/plan.md`](docs/plan.md): risk tiers, behaviour per plan, roadmap
- [`AGENTS.md`](AGENTS.md): conventions for working in this repo

## Before real customers

- Have a lawyer review the NDA text in `lib/nda.ts` (bump `NDA_VERSION` when it changes) and your terms.
- Get your employer's written OK for the side business.
- Turn on Supabase SMTP, and set each business's plan once it's paid.
