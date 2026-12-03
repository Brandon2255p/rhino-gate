-- Rhino Gate staff: the people who review. No policies: only the functions below read it.
--   lead      sees every customer, the whole board, and manages staff (adds reviewers, assigns customers)
--   reviewer  sees only the customers a lead assigned to them, and their tasks
-- Leads add staff in the portal (Staff page: v1_lead_add_staff). The very first lead is added by hand:
--   insert into public.admins (profile_id, role) select id, 'lead' from auth.users where email = 'you@example.com';
-- role defaults to 'lead' so staff added before roles existed keep seeing everything; the functions always set it.

create table public.admins (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  role public.staff_role not null default 'lead',
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

-- Is the signed-in user Rhino Gate staff (lead or reviewer)? SECURITY DEFINER so it can read admins; policies wrap
-- it in a subselect so it runs once per statement.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.profile_id = (select auth.uid()));
$$;

-- Is the signed-in user a lead?
create or replace function public.is_lead()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.profile_id = (select auth.uid()) and a.role = 'lead');
$$;

-- The signed-in user's staff role, or null for customers.
create or replace function public.my_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select a.role from public.admins a where a.profile_id = (select auth.uid());
$$;

-- The customer accounts the signed-in staff member works on: every account for a lead, the assigned ones for a
-- reviewer, none for customers. Every staff policy is `account_id in (select public.staff_account_ids())`.
-- plpgsql so it can be created before the tables it reads (tables/17_staff.sql).
create or replace function public.staff_account_ids()
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.is_lead() then
    return query select a.id from public.accounts a;
  elsif public.is_admin() then
    return query select s.account_id from public.staff_assignments s where s.profile_id = (select auth.uid());
  end if;
end;
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke execute on function public.is_lead() from public, anon;
grant execute on function public.is_lead() to authenticated;
revoke execute on function public.my_staff_role() from public, anon;
grant execute on function public.my_staff_role() to authenticated;
revoke execute on function public.staff_account_ids() from public, anon;
grant execute on function public.staff_account_ids() to authenticated;

-- Raises unless the signed-in user is staff. The first line of every v1_admin_ function.
create or replace function public.assert_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only Rhino Gate staff can do that' using errcode = '42501';
  end if;
end;
$$;

-- Raises unless the signed-in user is a lead. The first line of every v1_lead_ function.
create or replace function public.assert_lead()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_lead() then
    raise exception 'Only a Rhino Gate lead can do that' using errcode = '42501';
  end if;
end;
$$;

-- Raises unless the signed-in user is staff working on this customer account.
create or replace function public.assert_staff_for(p_account_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if not public.is_lead() and not exists (
    select 1 from public.staff_assignments s where s.profile_id = (select auth.uid()) and s.account_id = p_account_id
  ) then
    raise exception 'That customer isn''t assigned to you' using errcode = '42501';
  end if;
end;
$$;

-- assert_staff_for the account a pull request belongs to.
create or replace function public.assert_staff_for_pr(p_pull_request_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_staff_for((select p.account_id from public.pull_requests p where p.id = p_pull_request_id));
end;
$$;

revoke execute on function public.assert_admin() from public, anon;
grant execute on function public.assert_admin() to authenticated;
revoke execute on function public.assert_lead() from public, anon;
grant execute on function public.assert_lead() to authenticated;
revoke execute on function public.assert_staff_for(uuid) from public, anon;
grant execute on function public.assert_staff_for(uuid) to authenticated;
revoke execute on function public.assert_staff_for_pr(uuid) from public, anon;
grant execute on function public.assert_staff_for_pr(uuid) to authenticated;

-- The profiles staff can see: everyone for a lead; for a reviewer, other staff and the people in their customers'
-- accounts. None for customers.
create or replace function public.staff_profile_ids()
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.is_lead() then
    return query select p.id from public.profiles p;
  elsif public.is_admin() then
    return query
      select a.profile_id from public.admins a
      union
      select m.profile_id from public.account_members m
      where m.account_id in (select s.account_id from public.staff_assignments s where s.profile_id = (select auth.uid()));
  end if;
end;
$$;

revoke execute on function public.staff_profile_ids() from public, anon;
grant execute on function public.staff_profile_ids() to authenticated;

-- profiles: you, the people you share an account with (policy in 04_account_members.sql), and who staff work with
create policy profiles_select_self on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or id in (select public.staff_profile_ids()));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;
