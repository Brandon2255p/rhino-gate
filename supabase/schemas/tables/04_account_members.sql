-- Who belongs to each account. A person can be in several accounts. Changes go through v1_ functions only: there
-- are no write policies.

create table public.account_members (
  account_id uuid not null references public.accounts (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role public.account_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (account_id, profile_id)
);

create index account_members_profile_idx on public.account_members (profile_id);

alter table public.account_members enable row level security;

-- The accounts the signed-in user belongs to. SECURITY DEFINER so policies don't recurse into account_members' own
-- policy. Every customer-facing policy is `account_id in (select public.my_account_ids())`.
create or replace function public.my_account_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.account_id from public.account_members m where m.profile_id = (select auth.uid());
$$;

revoke execute on function public.my_account_ids() from public, anon;
grant execute on function public.my_account_ids() to authenticated;

create policy account_members_select on public.account_members
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));

create policy accounts_select on public.accounts
  for select to authenticated
  using (id in (select public.my_account_ids()) or id in (select public.staff_account_ids()));

create policy accounts_update_owner on public.accounts
  for update to authenticated
  using (exists (
    select 1 from public.account_members m
    where m.account_id = id and m.profile_id = (select auth.uid()) and m.role = 'owner'
  ));

revoke update on public.accounts from authenticated;
grant update (name) on public.accounts to authenticated;

-- people you share an account with can see your name
create policy profiles_select_teammates on public.profiles
  for select to authenticated
  using (id in (
    select m.profile_id from public.account_members m where m.account_id in (select public.my_account_ids())
  ));
