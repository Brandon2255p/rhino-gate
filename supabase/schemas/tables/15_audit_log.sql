-- Everything that touched a customer's code or decisions: installs, links, analyses, decisions, overrides, releases.
-- Customers can read their own account's log; that openness is part of the NDA promise.

create table public.audit_log (
  id bigint generated always as identity primary key,
  account_id uuid references public.accounts (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  -- e.g. installation.linked, analysis.completed, review.decided, pr.overridden, pr.released
  action text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index audit_log_account_idx on public.audit_log (account_id, created_at desc);

alter table public.audit_log enable row level security;

create policy audit_log_select on public.audit_log
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));
