# Rhino Gate review worker

Claims jobs from Postgres (`private.jobs`), talks to GitHub as the Rhino Gate app, and decides what happens to each
pull request.

```
src/rhino_gate_worker/
├── app.py              CLI: run (the loop), once, check
├── jobs.py             handlers: webhooks, analyze, publish_decision, the SLA sweep
├── analysis/
│   ├── rules.py        path floors and content patterns (pure)
│   ├── scanners.py     Gitleaks, OSV-Scanner, Opengrep (on changed files only)
│   ├── tests_check.py  is there a test framework; do risky changes have tests
│   ├── ai.py           the AI first draft (fenced input, raise-only, capped at T3)
│   ├── effort.py       minutes a human review should take
│   └── engine.py       combines them into one tier
├── decide.py           plan × tier → status, check run, task (pure)
├── report.py           the PR summary comment and check output (pure)
├── alerts.py           the alert emails to staff and founders (pure)
├── snapshot.py         the code reviewers read: diffs, risky files, the file list (pure)
├── redact.py           masking secrets before code is saved (pure)
├── mailer.py           sending them through Resend
├── github.py           app JWT, installation tokens, REST calls
├── checkout.py         throwaway shallow checkout of one commit
└── db.py               every query
rules/rhino-gate.yml    Rhino Gate's own Opengrep rules
```

```sh
uv sync
uv run pytest                                   # unit tests
RG_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/postgres uv run pytest   # + end-to-end on Postgres
uv run rhino-gate-worker check                  # settings: database and GitHub App key
uv run rhino-gate-worker run                    # the loop
```

Settings come from `RG_*` environment variables or `worker/.env` (see `.env.example` at the repo root).
