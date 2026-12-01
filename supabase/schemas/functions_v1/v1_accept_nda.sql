-- Records that the signed-in user accepted an NDA version for one of their accounts. Accepting again is harmless.
create or replace function public.v1_accept_nda(p_account_id uuid, p_nda_version text, p_signer_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not exists (
    select 1 from public.account_members m where m.account_id = p_account_id and m.profile_id = v_uid
  ) then
    raise exception 'Not your account' using errcode = '42501';
  end if;
  insert into public.nda_acceptances (account_id, profile_id, nda_version, signer_name)
  values (p_account_id, v_uid, p_nda_version, trim(p_signer_name))
  on conflict (account_id, profile_id, nda_version) do nothing;
  if found then
    insert into public.audit_log (account_id, actor_id, action, detail)
    values (p_account_id, v_uid, 'nda.accepted', jsonb_build_object('version', p_nda_version));
  end if;
end;
$$;

revoke execute on function public.v1_accept_nda(uuid, text, text) from public, anon;
grant execute on function public.v1_accept_nda(uuid, text, text) to authenticated;
