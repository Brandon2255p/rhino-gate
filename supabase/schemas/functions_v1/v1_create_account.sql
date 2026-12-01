-- Makes a customer account with the signed-in user as its owner. Returns its id.
create or replace function public.v1_create_account(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Give the account a name' using errcode = '22023';
  end if;
  insert into public.accounts (name, created_by) values (trim(p_name), v_uid) returning id into v_id;
  insert into public.account_members (account_id, profile_id, role) values (v_id, v_uid, 'owner');
  insert into public.audit_log (account_id, actor_id, action) values (v_id, v_uid, 'account.created');
  return v_id;
end;
$$;

revoke execute on function public.v1_create_account(text) from public, anon;
grant execute on function public.v1_create_account(text) to authenticated;
