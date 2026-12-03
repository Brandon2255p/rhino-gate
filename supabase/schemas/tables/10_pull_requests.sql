-- Pull requests Rhino Gate has seen, with where each is in the review flow. Written by the worker; staff decisions go
-- through v1_admin_decide. Customers read their own.

create table public.pull_requests (
  id uuid primary key default gen_random_uuid(),
  repository_id uuid not null references public.repositories (id) on delete cascade,
  account_id uuid references public.accounts (id) on delete cascade,
  business_id uuid references public.businesses (id) on delete set null,
  number integer not null,
  title text not null default '',
  author_login text not null default '',
  html_url text not null default '',
  head_sha text not null,
  base_ref text not null default '',
  is_draft boolean not null default false,
  -- open, closed or merged, as GitHub says
  state text not null default 'open' check (state in ('open', 'closed', 'merged')),
  risk_tier public.risk_tier,
  status public.pr_status not null default 'queued',
  -- the "Rhino Gate" check run on head_sha, and the summary comment the worker keeps up to date
  check_run_id bigint,
  summary_comment_id bigint,
  held_at timestamptz,
  sla_due_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (repository_id, number)
);

create index pull_requests_account_idx on public.pull_requests (account_id, updated_at desc);
create index pull_requests_held_idx on public.pull_requests (sla_due_at) where status = 'held';

alter table public.pull_requests enable row level security;

create policy pull_requests_select on public.pull_requests
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));
