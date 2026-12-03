-- Managing Rhino Gate's own staff. Leads add people by email (an existing sign-in becomes staff at once, anyone else
-- on their first sign-in), set roles, assign reviewers to customers and hand out tasks. Reviewers see only their
-- customers. Assignments are in the customer's audit log: they can see who reviews their code.

-- Can this staff member work on this customer? (Tasks without a customer: any staff member.)
create or replace function public.staff_can_work_on(p_profile_id uuid, p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admins a
    where a.profile_id = p_profile_id
      and (a.role = 'lead' or p_account_id is null or exists (
        select 1 from public.staff_assignments s where s.profile_id = p_profile_id and s.account_id = p_account_id
      ))
  );
$$;

revoke execute on function public.staff_can_work_on(uuid, uuid) from public, anon, authenticated;

-- Hand open tasks of these customers to whoever should have them now (after someone lost access to them).
create or replace function public.reassign_open_tasks(p_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tasks t set assignee_id = public.pick_reviewer(t.account_id)
  where t.assignee_id = p_profile_id and t.status <> 'done'
    and not public.staff_can_work_on(p_profile_id, t.account_id);
end;
$$;

revoke execute on function public.reassign_open_tasks(uuid) from public, anon, authenticated;

-- Leads: the staff overview. {staff: [...], invites: [...], unassigned_tasks, customers: [{id, name}]}
create or replace function public.v1_lead_staff()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform public.assert_lead();
  select jsonb_build_object(
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'profile_id', a.profile_id,
        'name', p.full_name,
        'email', p.email,
        'role', a.role,
        'added_at', a.created_at,
        'customers', coalesce((
          select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
          from public.staff_assignments s join public.accounts c on c.id = s.account_id
          where s.profile_id = a.profile_id
        ), '[]'),
        'todo', (select count(*) from public.tasks t where t.assignee_id = a.profile_id and t.status = 'todo'),
        'in_progress', (select count(*) from public.tasks t where t.assignee_id = a.profile_id and t.status = 'in_progress'),
        'overdue', (select count(*) from public.tasks t where t.assignee_id = a.profile_id and t.status <> 'done' and t.due_at < now()),
        'done_week', (select count(*) from public.tasks t where t.assignee_id = a.profile_id and t.status = 'done' and t.done_at > now() - interval '7 days')
      ) order by a.role, p.full_name, p.email)
      from public.admins a join public.profiles p on p.id = a.profile_id
    ), '[]'),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'email', i.email, 'role', i.role, 'created_at', i.created_at, 'expires_at', i.expires_at,
        'email_sent', i.email_sent_at is not null
      ) order by i.created_at desc)
      from public.staff_invites i
      where i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
    ), '[]'),
    'unassigned_tasks', (select count(*) from public.tasks t where t.assignee_id is null and t.status <> 'done'),
    'customers', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name) from public.accounts c
    ), '[]')
  ) into v_result;
  return v_result;
end;
$$;

-- Leads: add someone to the staff. Returns 'added' (they already sign in to Rhino Gate: staff now) or 'invited'
-- (staff from their first sign-in with that address, within 14 days). Either way the worker emails them.
create or replace function public.v1_lead_add_staff(p_email text, p_role public.staff_role default 'reviewer')
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower(trim(coalesce(p_email, '')));
  v_role public.staff_role := coalesce(p_role, 'reviewer');
  v_profile uuid;
begin
  perform public.assert_lead();
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That doesn''t look like an email address' using errcode = '22023';
  end if;
  select u.id into v_profile from auth.users u where lower(u.email) = v_email;
  if v_profile is not null and exists (select 1 from public.admins a where a.profile_id = v_profile) then
    raise exception '% is already on the staff', v_email using errcode = '23505';
  end if;

  update public.staff_invites set revoked_at = now()
  where email = v_email and accepted_at is null and revoked_at is null;
  insert into public.staff_invites (email, role, invited_by, accepted_at)
  values (v_email, v_role, v_uid, case when v_profile is not null then now() end);
  if v_profile is not null then
    insert into public.admins (profile_id, role, added_by) values (v_profile, v_role, v_uid);
  end if;

  insert into public.audit_log (account_id, actor_id, action, detail)
  values (null, v_uid, 'staff.added', jsonb_build_object('email', v_email, 'role', v_role, 'pending', v_profile is null));
  return case when v_profile is null then 'invited' else 'added' end;
end;
$$;

-- Leads: withdraw an invitation to the staff that hasn't been used.
create or replace function public.v1_lead_revoke_staff_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_lead();
  update public.staff_invites set revoked_at = now()
  where id = p_invite_id and accepted_at is null and revoked_at is null;
  if not found then
    raise exception 'That invite was already used or withdrawn' using errcode = 'P0002';
  end if;
end;
$$;

-- Leads: make someone a lead or a reviewer. There is always at least one lead.
create or replace function public.v1_lead_set_staff_role(p_profile_id uuid, p_role public.staff_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_lead();
  perform 1 from public.admins for update;
  if p_role = 'reviewer' and not exists (
    select 1 from public.admins a where a.role = 'lead' and a.profile_id <> p_profile_id
  ) then
    raise exception 'Rhino Gate needs at least one lead' using errcode = '22023';
  end if;
  update public.admins set role = p_role where profile_id = p_profile_id;
  if not found then
    raise exception 'That person isn''t on the staff' using errcode = 'P0002';
  end if;
  perform public.reassign_open_tasks(p_profile_id);
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (null, (select auth.uid()), 'staff.role_changed', jsonb_build_object('profile_id', p_profile_id, 'role', p_role));
end;
$$;

-- Leads: take someone off the staff. Their open tasks go to the customers' other reviewers (or unassigned).
create or replace function public.v1_lead_remove_staff(p_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.staff_role;
begin
  perform public.assert_lead();
  perform 1 from public.admins for update;
  select a.role into v_role from public.admins a where a.profile_id = p_profile_id;
  if v_role is null then
    raise exception 'That person isn''t on the staff' using errcode = 'P0002';
  end if;
  if v_role = 'lead' and not exists (select 1 from public.admins a where a.role = 'lead' and a.profile_id <> p_profile_id) then
    raise exception 'Rhino Gate needs at least one lead: make someone else a lead first' using errcode = '22023';
  end if;
  insert into public.audit_log (account_id, actor_id, action, detail)
  select s.account_id, (select auth.uid()), 'reviewer.unassigned', jsonb_build_object('profile_id', p_profile_id)
  from public.staff_assignments s where s.profile_id = p_profile_id;
  delete from public.admins where profile_id = p_profile_id;
  perform public.reassign_open_tasks(p_profile_id);
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (null, (select auth.uid()), 'staff.removed', jsonb_build_object('profile_id', p_profile_id));
end;
$$;

-- Leads: let a staff member work on a customer. They take over the customer's unassigned open tasks.
create or replace function public.v1_lead_assign_customer(p_profile_id uuid, p_account_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  perform public.assert_lead();
  if not exists (select 1 from public.admins a where a.profile_id = p_profile_id) then
    raise exception 'That person isn''t on the staff' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.accounts c where c.id = p_account_id) then
    raise exception 'No such customer' using errcode = 'P0002';
  end if;
  insert into public.staff_assignments (profile_id, account_id, assigned_by)
  values (p_profile_id, p_account_id, (select auth.uid()))
  on conflict do nothing;
  if not found then
    return; -- already assigned
  end if;
  update public.tasks set assignee_id = p_profile_id
  where account_id = p_account_id and assignee_id is null and status <> 'done';
  select coalesce(nullif(p.full_name, ''), p.email) into v_name from public.profiles p where p.id = p_profile_id;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (p_account_id, (select auth.uid()), 'reviewer.assigned', jsonb_build_object('profile_id', p_profile_id, 'name', v_name));
end;
$$;

-- Leads: take a staff member off a customer. Their open tasks there go to the customer's other reviewers.
create or replace function public.v1_lead_unassign_customer(p_profile_id uuid, p_account_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_lead();
  delete from public.staff_assignments where profile_id = p_profile_id and account_id = p_account_id;
  if not found then
    raise exception 'That person isn''t assigned to this customer' using errcode = 'P0002';
  end if;
  perform public.reassign_open_tasks(p_profile_id);
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (p_account_id, (select auth.uid()), 'reviewer.unassigned', jsonb_build_object('profile_id', p_profile_id));
end;
$$;

-- Staff: who's on the staff, for the board's filter and hand-out menu. Leads get everyone with their customers;
-- a reviewer gets themselves. [{profile_id, name, email, role, account_ids}]
create or replace function public.v1_admin_staff()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'profile_id', a.profile_id, 'name', p.full_name, 'email', p.email, 'role', a.role,
      'account_ids', coalesce((select jsonb_agg(s.account_id) from public.staff_assignments s where s.profile_id = a.profile_id), '[]')
    ) order by a.role, p.full_name, p.email)
    from public.admins a join public.profiles p on p.id = a.profile_id
    where public.is_lead() or a.profile_id = (select auth.uid())
  ), '[]');
end;
$$;

-- Staff: hand a task to someone. Leads give it to anyone who works on the customer (or null: unassigned);
-- reviewers can only take a task of their own customers.
create or replace function public.v1_admin_assign_task(p_task_id uuid, p_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  perform public.assert_admin();
  select t.account_id into v_account from public.tasks t where t.id = p_task_id;
  if not found then
    raise exception 'No such task' using errcode = 'P0002';
  end if;
  if not public.is_lead() then
    if p_profile_id is distinct from (select auth.uid()) then
      raise exception 'Only a lead can hand tasks to other people' using errcode = '42501';
    end if;
    perform public.assert_staff_for(v_account);
  end if;
  if p_profile_id is not null and not public.staff_can_work_on(p_profile_id, v_account) then
    raise exception 'Assign them to this customer first' using errcode = '22023';
  end if;
  update public.tasks set assignee_id = p_profile_id where id = p_task_id;
end;
$$;

revoke execute on function public.v1_lead_staff() from public, anon;
grant execute on function public.v1_lead_staff() to authenticated;
revoke execute on function public.v1_lead_add_staff(text, public.staff_role) from public, anon;
grant execute on function public.v1_lead_add_staff(text, public.staff_role) to authenticated;
revoke execute on function public.v1_lead_revoke_staff_invite(uuid) from public, anon;
grant execute on function public.v1_lead_revoke_staff_invite(uuid) to authenticated;
revoke execute on function public.v1_lead_set_staff_role(uuid, public.staff_role) from public, anon;
grant execute on function public.v1_lead_set_staff_role(uuid, public.staff_role) to authenticated;
revoke execute on function public.v1_lead_remove_staff(uuid) from public, anon;
grant execute on function public.v1_lead_remove_staff(uuid) to authenticated;
revoke execute on function public.v1_lead_assign_customer(uuid, uuid) from public, anon;
grant execute on function public.v1_lead_assign_customer(uuid, uuid) to authenticated;
revoke execute on function public.v1_lead_unassign_customer(uuid, uuid) from public, anon;
grant execute on function public.v1_lead_unassign_customer(uuid, uuid) to authenticated;
revoke execute on function public.v1_admin_staff() from public, anon;
grant execute on function public.v1_admin_staff() to authenticated;
revoke execute on function public.v1_admin_assign_task(uuid, uuid) from public, anon;
grant execute on function public.v1_admin_assign_task(uuid, uuid) to authenticated;
