-- A profile for every new auth user, named from the sign-up metadata when there is a name. Someone a lead invited to
-- the staff (tables/17_staff.sql) becomes staff on their first sign-in: the sign-in code proved they own the address.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;

  with inv as (
    update public.staff_invites i set accepted_at = now()
    where i.email = lower(new.email) and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
    returning i.role, i.invited_by
  )
  insert into public.admins (profile_id, role, added_by)
  select new.id, inv.role, inv.invited_by from inv
  on conflict (profile_id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
