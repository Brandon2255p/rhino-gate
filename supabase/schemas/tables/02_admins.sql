-- Rhino Gate staff: the people who review. No policies: only is_admin() reads it. Add someone with
--   insert into public.admins (profile_id) select id from auth.users where email = 'you@example.com';

create table public.admins (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

-- Is the signed-in user Rhino Gate staff? SECURITY DEFINER so it can read admins; policies wrap it in a subselect so
-- it runs once per statement.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.profile_id = (select auth.uid()));
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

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

revoke execute on function public.assert_admin() from public, anon;
grant execute on function public.assert_admin() to authenticated;

-- profiles: you, the people you share an account with (policy in 04_account_members.sql), and staff see everyone
create policy profiles_select_self on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;
