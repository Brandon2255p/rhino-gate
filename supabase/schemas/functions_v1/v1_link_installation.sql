-- Ties a GitHub App installation (and its repositories) to one of the signed-in user's accounts, when they come back
-- from installing the app. The web app only calls this after checking the signed `state` it sent to GitHub, so the
-- install was started from this account. On top of that:
--   - the account must have accepted the current NDA (p_nda_version), so no code is read before it is
--   - the installation must be unlinked (or already this account's) and made in the last 24 hours, so an old
--     installation id can't be claimed by guessing it
-- Returns the number of repositories now in the account.
create or replace function public.v1_link_installation(p_account_id uuid, p_installation_id bigint, p_nda_version text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_inst public.github_installations;
  v_count integer;
begin
  if not exists (
    select 1 from public.account_members m where m.account_id = p_account_id and m.profile_id = v_uid
  ) then
    raise exception 'Not your account' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.nda_acceptances n where n.account_id = p_account_id and n.nda_version = p_nda_version
  ) then
    raise exception 'Accept the NDA before connecting code' using errcode = '42501';
  end if;

  select * into v_inst from public.github_installations i where i.installation_id = p_installation_id for update;
  if not found then
    -- the webhook hasn't arrived yet: the portal waits and tries again
    raise exception 'Installation not seen yet' using errcode = 'P0002';
  end if;
  if v_inst.account_id is not null and v_inst.account_id <> p_account_id then
    raise exception 'That installation belongs to another account' using errcode = '42501';
  end if;
  if v_inst.account_id is null and v_inst.created_at < now() - interval '24 hours' then
    raise exception 'That installation is too old to link; reinstall the app' using errcode = '42501';
  end if;

  update public.github_installations set account_id = p_account_id, linked_at = coalesce(linked_at, now())
  where installation_id = p_installation_id;
  update public.repositories set account_id = p_account_id
  where installation_id = p_installation_id and (account_id is null or account_id = p_account_id);

  select count(*) into v_count from public.repositories r where r.installation_id = p_installation_id and r.active;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (p_account_id, v_uid, 'installation.linked',
          jsonb_build_object('installation_id', p_installation_id, 'github_login', v_inst.github_login));
  return v_count;
end;
$$;

revoke execute on function public.v1_link_installation(uuid, bigint, text) from public, anon;
grant execute on function public.v1_link_installation(uuid, bigint, text) to authenticated;
