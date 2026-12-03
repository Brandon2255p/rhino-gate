-- A customer account's team: inviting people by email, accepting, roles, removing. Owners manage the team; every
-- change is in the account's audit log. An account always keeps at least one owner.

create or replace function public.v1_account_role(p_account_id uuid)
returns public.account_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.account_members m where m.account_id = p_account_id and m.profile_id = (select auth.uid());
$$;

-- Owners only: invite someone (or refresh their open invite, which emails it again). Returns the invite id.
create or replace function public.v1_invite_member(p_account_id uuid, p_email text, p_role public.account_role default 'member')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower(trim(coalesce(p_email, '')));
  v_id uuid;
begin
  if public.v1_account_role(p_account_id) is distinct from 'owner' then
    raise exception 'Only an owner of this account can invite people' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That doesn''t look like an email address' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.account_members m join public.profiles p on p.id = m.profile_id
    where m.account_id = p_account_id and lower(p.email) = v_email
  ) then
    raise exception '% is already in this account', v_email using errcode = '23505';
  end if;

  -- invites send email from Rhino Gate's domain: keep them to what a real team needs
  if (
    select count(*) from public.audit_log l
    where l.account_id = p_account_id and l.action = 'member.invited' and l.created_at > now() - interval '24 hours'
  ) >= 30 then
    raise exception 'That''s a lot of invites for one day. Try again tomorrow, or email brandon@rhino-gate.com.' using errcode = '54000';
  end if;
  if exists (
    select 1 from public.account_invites i
    where i.account_id = p_account_id and i.email = v_email and i.accepted_at is null and i.revoked_at is null
      and i.created_at > now() - interval '10 minutes'
  ) then
    raise exception 'You just invited % — give the email a few minutes to arrive', v_email using errcode = '54000';
  end if;

  update public.account_invites
  set role = coalesce(p_role, 'member'), invited_by = v_uid, created_at = now(), expires_at = now() + interval '7 days',
      email_sent_at = null
  where account_id = p_account_id and email = v_email and accepted_at is null and revoked_at is null
  returning id into v_id;
  if v_id is null then
    insert into public.account_invites (account_id, email, role, invited_by)
    values (p_account_id, v_email, coalesce(p_role, 'member'), v_uid)
    returning id into v_id;
  end if;

  insert into public.audit_log (account_id, actor_id, action, detail)
  values (p_account_id, v_uid, 'member.invited', jsonb_build_object('email', v_email, 'role', coalesce(p_role, 'member')));
  return v_id;
end;
$$;

-- Owners only: withdraw an invite that hasn't been accepted.
create or replace function public.v1_revoke_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.account_invites;
begin
  select * into v_inv from public.account_invites i where i.id = p_invite_id;
  if not found or public.v1_account_role(v_inv.account_id) is distinct from 'owner' then
    raise exception 'Only an owner of this account can withdraw invites' using errcode = '42501';
  end if;
  if v_inv.accepted_at is not null then
    raise exception 'That invite was already accepted: remove the person instead' using errcode = '22023';
  end if;
  update public.account_invites set revoked_at = coalesce(revoked_at, now()) where id = p_invite_id;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (v_inv.account_id, (select auth.uid()), 'member.invite_withdrawn', jsonb_build_object('email', v_inv.email));
end;
$$;

-- Open invites for the signed-in person's email address: [{id, account_id, account_name, role, invited_by, expires_at}]
create or replace function public.v1_my_invites()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'account_id', i.account_id, 'account_name', a.name, 'role', i.role,
    'invited_by', coalesce(nullif(p.full_name, ''), p.email, 'Someone'), 'expires_at', i.expires_at
  ) order by i.created_at desc), '[]')
  from public.account_invites i
  join public.accounts a on a.id = i.account_id
  left join public.profiles p on p.id = i.invited_by
  where i.email = (select lower(u.email) from auth.users u where u.id = (select auth.uid()))
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
    and not exists (select 1 from public.account_members m where m.account_id = i.account_id and m.profile_id = (select auth.uid()));
$$;

-- Join an account. Only the invited address can accept, before it expires. Returns the account id.
create or replace function public.v1_accept_invite(p_invite_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_inv public.account_invites;
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_uid;
  select * into v_inv from public.account_invites i where i.id = p_invite_id for update;
  if not found or v_inv.email is distinct from v_email then
    raise exception 'This invite is for a different email address. Sign in with the address it was sent to.' using errcode = '42501';
  end if;
  if v_inv.revoked_at is not null then
    raise exception 'This invite was withdrawn' using errcode = '22023';
  end if;
  if v_inv.accepted_at is not null then
    if exists (select 1 from public.account_members m where m.account_id = v_inv.account_id and m.profile_id = v_uid) then
      return v_inv.account_id; -- already accepted by you: nothing to do
    end if;
    raise exception 'This invite was already used' using errcode = '22023';
  end if;
  if v_inv.expires_at <= now() then
    raise exception 'This invite has expired. Ask for a new one.' using errcode = '22023';
  end if;

  insert into public.account_members (account_id, profile_id, role)
  values (v_inv.account_id, v_uid, v_inv.role)
  on conflict (account_id, profile_id) do nothing;
  update public.account_invites set accepted_at = now(), accepted_by = v_uid where id = p_invite_id;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (v_inv.account_id, v_uid, 'member.joined', jsonb_build_object('email', v_email, 'role', v_inv.role));
  return v_inv.account_id;
end;
$$;

-- Owners change roles; there is always at least one owner.
create or replace function public.v1_set_member_role(p_account_id uuid, p_profile_id uuid, p_role public.account_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.v1_account_role(p_account_id) is distinct from 'owner' then
    raise exception 'Only an owner can change roles' using errcode = '42501';
  end if;
  perform 1 from public.account_members m where m.account_id = p_account_id for update;
  if p_role = 'member' and (
    select count(*) from public.account_members m
    where m.account_id = p_account_id and m.role = 'owner' and m.profile_id <> p_profile_id
  ) = 0 then
    raise exception 'An account needs at least one owner' using errcode = '22023';
  end if;
  update public.account_members set role = p_role where account_id = p_account_id and profile_id = p_profile_id;
  if not found then
    raise exception 'That person isn''t in this account' using errcode = 'P0002';
  end if;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (p_account_id, (select auth.uid()), 'member.role_changed', jsonb_build_object('profile_id', p_profile_id, 'role', p_role));
end;
$$;

-- Owners remove anyone; anyone can leave. The last owner can't go.
create or replace function public.v1_remove_member(p_account_id uuid, p_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.account_role;
begin
  if p_profile_id is distinct from v_uid and public.v1_account_role(p_account_id) is distinct from 'owner' then
    raise exception 'Only an owner can remove people' using errcode = '42501';
  end if;
  perform 1 from public.account_members m where m.account_id = p_account_id for update;
  select m.role into v_role from public.account_members m where m.account_id = p_account_id and m.profile_id = p_profile_id;
  if v_role is null then
    raise exception 'That person isn''t in this account' using errcode = 'P0002';
  end if;
  if v_role = 'owner' and (
    select count(*) from public.account_members m where m.account_id = p_account_id and m.role = 'owner'
  ) = 1 then
    raise exception 'An account needs at least one owner: make someone else an owner first' using errcode = '22023';
  end if;
  delete from public.account_members where account_id = p_account_id and profile_id = p_profile_id;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (p_account_id, v_uid, case when p_profile_id = v_uid then 'member.left' else 'member.removed' end,
          jsonb_build_object('profile_id', p_profile_id));
end;
$$;

revoke execute on function public.v1_account_role(uuid) from public, anon;
grant execute on function public.v1_account_role(uuid) to authenticated;
revoke execute on function public.v1_invite_member(uuid, text, public.account_role) from public, anon;
grant execute on function public.v1_invite_member(uuid, text, public.account_role) to authenticated;
revoke execute on function public.v1_revoke_invite(uuid) from public, anon;
grant execute on function public.v1_revoke_invite(uuid) to authenticated;
revoke execute on function public.v1_my_invites() from public, anon;
grant execute on function public.v1_my_invites() to authenticated;
revoke execute on function public.v1_accept_invite(uuid) from public, anon;
grant execute on function public.v1_accept_invite(uuid) to authenticated;
revoke execute on function public.v1_set_member_role(uuid, uuid, public.account_role) from public, anon;
grant execute on function public.v1_set_member_role(uuid, uuid, public.account_role) to authenticated;
revoke execute on function public.v1_remove_member(uuid, uuid) from public, anon;
grant execute on function public.v1_remove_member(uuid, uuid) to authenticated;
