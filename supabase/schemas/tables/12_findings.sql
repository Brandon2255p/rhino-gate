-- What an analysis found: one row per issue, from a scanner, a rule or the AI. Secret values are never stored, only
-- where and what kind. fix_prompt is written for the founder's AI tool.

create table public.findings (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references public.analyses (id) on delete cascade,
  pull_request_id uuid not null references public.pull_requests (id) on delete cascade,
  account_id uuid references public.accounts (id) on delete cascade,
  -- gitleaks, osv-scanner, opengrep, rules, tests, ai
  tool text not null,
  rule_id text not null default '',
  severity public.finding_severity not null,
  tier public.risk_tier not null,
  path text not null default '',
  line integer,
  title text not null,
  detail text not null default '',
  fix_prompt text not null default '',
  -- a reviewer can dismiss a false positive
  dismissed_at timestamptz,
  created_at timestamptz not null default now()
);

create index findings_analysis_idx on public.findings (analysis_id);
create index findings_pull_request_idx on public.findings (pull_request_id);

alter table public.findings enable row level security;

create policy findings_select on public.findings
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));

create policy findings_update_admin on public.findings
  for update to authenticated
  using (account_id in (select public.staff_account_ids()))
  with check (account_id in (select public.staff_account_ids()));

revoke update on public.findings from authenticated;
grant update (dismissed_at) on public.findings to authenticated;
