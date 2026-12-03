-- A business inside an account: what it is for, how it is built, and how its reviews run. Each business has its own
-- repositories, plan and SLA, so businesses in one account run separately. The intent and stack fields are the
-- reviewer's context: they go into every review and the AI draft.

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  website text not null default '',
  -- what the business does and why: the single most useful thing a reviewer can know
  intent text not null default '',
  -- who uses it
  customers text not null default '',
  -- idea, building, live, scaling
  stage text not null default 'building' check (stage in ('idea', 'building', 'live', 'scaling')),
  -- how it is built
  framework text not null default '',
  hosting text not null default '',
  database text not null default '',
  auth_provider text not null default '',
  payments_provider text not null default '',
  ai_tools text[] not null default '{}',
  -- what it stores about people
  data_held text not null default '',
  data_sensitivity public.data_sensitivity not null default 'personal',
  -- review settings; plan is set by staff (v1_admin_set_plan), the rest by the customer
  plan public.plan_tier not null default 'scan',
  sla_hours integer not null default 8 check (sla_hours between 1 and 168),
  sla_fallback public.sla_fallback not null default 'release_with_warning',
  -- set when the onboarding workflow is finished
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- target of composite foreign keys, so children can't point at another account's business
  unique (id, account_id)
);

create index businesses_account_idx on public.businesses (account_id);

alter table public.businesses enable row level security;

create policy businesses_select on public.businesses
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));

create policy businesses_insert on public.businesses
  for insert to authenticated
  with check (account_id in (select public.my_account_ids()));

create policy businesses_update on public.businesses
  for update to authenticated
  using (account_id in (select public.my_account_ids()))
  with check (account_id in (select public.my_account_ids()));

create policy businesses_delete on public.businesses
  for delete to authenticated
  using (account_id in (select public.my_account_ids()));

-- customers can't set their own plan or move a business to another account
revoke insert, update on public.businesses from authenticated;
grant insert (
  account_id, name, website, intent, customers, stage, framework, hosting, database, auth_provider,
  payments_provider, ai_tools, data_held, data_sensitivity, sla_hours, sla_fallback, onboarded_at
) on public.businesses to authenticated;
grant update (
  name, website, intent, customers, stage, framework, hosting, database, auth_provider,
  payments_provider, ai_tools, data_held, data_sensitivity, sla_hours, sla_fallback, onboarded_at
) on public.businesses to authenticated;
