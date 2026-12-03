# Database

Supabase Postgres with a **declarative** schema: `supabase/schemas` describes the database as it should be, and
migrations are generated from it. [`supabase/tests/schema.test.mjs`](../supabase/tests/schema.test.mjs) checks
row-level security and every function as different people on PGlite (`pnpm test:db`, no Docker).

## Layout

```
supabase/schemas/
├── types/enums.sql              enums shared by the tables
├── tables/NN_<table>.sql        one table each: columns, indexes, RLS and its policies, in dependency order
├── private/01_jobs.sql          the worker's queue (private schema, not exposed by the API)
├── functions_v1/v1_<name>.sql   the RPCs the app calls, one per file, named with their version
└── triggers/<name>.sql          trigger function + the trigger
```

## Shape

```mermaid
erDiagram
  auth_users ||--|| profiles : "trigger creates"
  profiles ||--o{ account_members : "is in"
  accounts ||--|{ account_members : "has"
  accounts ||--o{ nda_acceptances : "signed"
  accounts ||--o{ businesses : "runs"
  businesses ||--o{ business_knowledge : "knows"
  accounts ||--o{ github_installations : "linked"
  github_installations ||--o{ repositories : "sees"
  businesses ||--o{ repositories : "groups"
  repositories ||--o{ pull_requests : ""
  pull_requests ||--o{ analyses : "per commit"
  analyses ||--o{ findings : ""
  pull_requests ||--o{ reviews : "staff decisions"
  pull_requests ||--o{ tasks : "staff board"
  accounts ||--o{ audit_log : ""
```

| Table | Holds |
|---|---|
| `profiles`, `admins` | People; staff are rows in `admins` with a role: `lead` (every customer, manages staff) or `reviewer` (assigned customers only). Read only through the helpers |
| `staff_assignments` | Which customers each staff member works on. In the customer's audit log (`reviewer.assigned`) |
| `staff_invites` | A lead's invitation to the staff; used on the person's first sign-in (`handle_new_user`) or at once if they already sign in |
| `accounts`, `account_members` | The customer, and who's in it. A person can be in several accounts |
| `account_invites` | Invitations to an account by email; only that address can accept (signing in proves it), 7 days, emailed by the worker |
| `nda_acceptances` | Who accepted which NDA version, when. No code is linked before the current version is accepted |
| `businesses` | Each business: what it's for, how it's built, the data it holds, its plan and review window |
| `business_knowledge` | The information base reviewers read with every held change |
| `github_installations`, `repositories` | What the app can see; customers only set a repository's business |
| `pull_requests` | Where each pull request is in the flow (status, tier, check run, SLA) |
| `analyses`, `findings` | Each automated analysis per commit, and what it found (never secret values) |
| `reviews` | Staff decisions, published to GitHub by the worker |
| `tasks` | The staff task board. Customers never see it |
| `audit_log` | Everything that touched a customer's code or decisions; customers read their own |

## Decisions

**Accounts hold businesses; businesses run separately.** Plan, review window and SLA fallback live on each business,
so one customer can have a Guard business and a Scan business.

**Row-level security on every table.** Customer rule: `account_id in (select public.my_account_ids())`. Staff rule:
`account_id in (select public.staff_account_ids())`: every account for a lead, the assigned ones for a reviewer, none
for customers. The helpers are `security definer` so policies don't recurse, and wrapped in `(select …)` so they run
once per query. Staff functions check the same thing: `assert_admin()` (any staff), `assert_lead()`, and
`assert_staff_for(account)` / `assert_staff_for_pr(pr)` (staff working on that customer).

**Tasks have an assignee.** A new task goes to the customer's reviewer with the fewest open tasks
(`triggers/assign_task.sql`), or stays unassigned for a lead to hand out. Reviewers see their customers' tasks and
anything assigned to them; leads see every board. Staff alert emails follow the same routing (worker `staff_emails`).

**Integrity across accounts in the database itself.** Knowledge and repositories reference
`(business_id, account_id) → businesses (id, account_id)`, so a repository can't be put into another account's business,
whatever the app sends. Customers have column grants only for what they may change (a business's plan is staff-only;
a repository's only customer-writable column is `business_id`).

**Linking an installation needs three things** (`v1_link_installation`): membership of the account, the current NDA
accepted, and an installation that is unlinked and under 24 hours old. The setup route additionally proves the person
can see the installation on GitHub (OAuth during install) before calling it.

**Staff read customers' code through Rhino Gate, not GitHub.** Customers' repositories are private and staff
aren't added to them. When the worker analyses a pull request it saves what a review needs in
`private.review_snapshots` (each changed file's diff, the full text of medium-risk-and-up files, the repository's
file list); any other file a reviewer opens is fetched by the worker into `private.file_snapshots`. Secrets it
recognises are masked first (`worker/.../redact.py`), staff read them only through the `v1_admin_*` code
functions (each read goes in the customer's audit log), and they're deleted 30 days after the pull request closes.
The web app still never holds the GitHub App key.

**The worker's queue is private.** `private.jobs` is claimed with `for update skip locked` (same as inboxforge's mail
queue), so several workers can run. The web app reaches it only through `v1_record_github_delivery`, which is granted
to `service_role` alone.

| Function | Who | Does |
|---|---|---|
| `v1_create_account(name)` | signed in | Makes an account with you as owner |
| `v1_accept_nda(account, version, signer)` | members | Records the NDA acceptance (idempotent) |
| `v1_invite_member(account, email, role)` | owners | Invites (or re-invites) an address; the worker emails it |
| `v1_revoke_invite(invite)` | owners | Withdraws an open invite |
| `v1_my_invites()` · `v1_accept_invite(invite)` | the invited address | Lists and accepts invites for your signed-in email |
| `v1_set_member_role(account, person, role)` · `v1_remove_member(account, person)` | owners (anyone can leave) | Roles and removal; an account always keeps an owner |
| `v1_link_installation(account, installation, version)` | members | Ties an installation and its repos to the account (checks above) |
| `v1_record_github_delivery(id, event, payload)` | service role | Queues a webhook delivery for the worker; repeats are ignored |
| `v1_admin_decide(pr, decision, body, minutes)` | staff | Records a decision, closes its tasks, queues publishing to GitHub |
| `v1_admin_set_task_status`, `v1_admin_add_task` | staff | The task board (on their customers' tasks) |
| `v2_admin_add_task(..., assignee)` | staff | v1 plus who does it: leads pick anyone on the customer, reviewers add their own |
| `v1_admin_assign_task(task, profile)` | staff | Leads hand a task to anyone on the customer (or unassign); reviewers take one |
| `v1_admin_staff()` | staff | The staff list for the board (leads: everyone; reviewers: themselves) |
| `v1_admin_set_plan(business, plan)` | lead | Sets a business's plan (billing is outside the portal for now) |
| `v1_lead_staff()` | lead | Staff overview: roles, customers, workload, open invites |
| `v1_lead_add_staff(email, role)`, `v1_lead_revoke_staff_invite` | lead | Add someone to the staff (`added` or `invited`) |
| `v1_lead_set_staff_role`, `v1_lead_remove_staff` | lead | There is always at least one lead; open tasks are handed on |
| `v1_lead_assign_customer`, `v1_lead_unassign_customer` | lead | Who works on which customer; audited in the customer's log |
| `v2_admin_decide(pr, decision, body, minutes, line_comments)` | staff | v1 plus comments on lines of the diff, posted on GitHub as a review |
| `v1_admin_review_snapshot(pr)` | staff | The code captured at the analysed commit (diff, risky files in full, file list); audited |
| `v1_admin_request_file(pr, path)` | staff | Any file at that commit for context: queued for the worker, call again until ready; audited |
