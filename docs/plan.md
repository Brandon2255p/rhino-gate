# Product plan (short version)

The full plan, with diagrams, is the "Rhino Gate — GitHub App & Review Pipeline Plan" doc. What the code implements:

## Risk tiers

| Tier | Typical changes | Built from |
|---|---|---|
| T0 Trivial | docs, styling, images, tests | path rules |
| T1 Low | ordinary app code | default |
| T2 Medium | API endpoints, queries, dependencies, config, CI-adjacent config | path rules, OSV (low/moderate), Opengrep |
| T3 High | auth, sessions, roles, payments, webhooks, uploads, migrations, Supabase schema, IaC, CI workflows | path rules, patterns, OSV (high), AI |
| T4 Critical | committed secret or key, RLS disabled, service-role key in browser code, open Firebase rules, public bucket, destructive migration, removed signature check | patterns, Gitleaks |

The tier is the highest floor any check sets. `.rhinogate.yml` can raise tiers and quieten plain code; it can't lower
anything the built-in rules call risky. The AI can raise a pull request to T3 (held for a human), never to T4.

## Behaviour per plan

| Tier | Scan | Guard | Partner |
|---|---|---|---|
| T0–T1 | neutral, notes | success | success |
| T2 | neutral, ranked | success, post-merge review task | same |
| T3 | neutral, fix prompts | **held** until a staff decision; review task due in the business's window | same (shorter window) |
| T4 | neutral, critical task to email the founder | **failure**, critical task | same |

Drafts are never held. A repository not yet in a business is advisory. An approval carries over new commits that
don't touch the high-risk files. When a hold passes its window, `release_with_warning` (default) passes the check and
keeps the review task; `keep_holding` waits.

## Next steps (not in the MVP)

1. Run customers' tests and measure coverage of changed lines in a locked-down container per job.
2. A review console instead of the board for high volume; credits and billing (Paystack/PayFast).
3. Monthly reports and the investor-ready security report for Partner.
4. GitHub Marketplace listing, then GitLab.
