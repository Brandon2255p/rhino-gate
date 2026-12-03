-- One automated analysis of a pull request at one commit: the tier, why, what ran, and the AI's draft review.
-- Written by the worker. The newest one for a pull request is what the reviewer works from.

create table public.analyses (
  id uuid primary key default gen_random_uuid(),
  pull_request_id uuid not null references public.pull_requests (id) on delete cascade,
  account_id uuid references public.accounts (id) on delete cascade,
  head_sha text not null,
  risk_tier public.risk_tier not null,
  -- [{source, tier, reason, path?}] in the order the rules found them
  tier_reasons jsonb not null default '[]',
  -- {tool: {ok, findings, seconds, error?}}
  tools jsonb not null default '{}',
  -- {framework, test_files, changed_risky_files_without_tests: [...]}
  tests jsonb not null default '{}',
  files_changed integer not null default 0,
  lines_changed integer not null default 0,
  effort_minutes integer not null default 0,
  ai_model text,
  ai_draft text,
  created_at timestamptz not null default now()
);

create index analyses_pull_request_idx on public.analyses (pull_request_id, created_at desc);

alter table public.analyses enable row level security;

create policy analyses_select on public.analyses
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));
