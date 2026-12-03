-- Staff: move a task on the board (one you can see: your customers' or assigned to you; leads any).
create or replace function public.v1_admin_set_task_status(p_task_id uuid, p_status public.task_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if not public.is_lead() and not exists (
    select 1 from public.tasks t
    where t.id = p_task_id
      and (t.assignee_id = (select auth.uid()) or t.account_id in (select public.staff_account_ids()))
  ) then
    raise exception 'No such task' using errcode = 'P0002';
  end if;
  update public.tasks
  set status = p_status,
      started_at = case when p_status = 'in_progress' then coalesce(started_at, now()) else started_at end,
      done_at = case when p_status = 'done' then now() else null end
  where id = p_task_id;
  if not found then
    raise exception 'No such task' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.v1_admin_set_task_status(uuid, public.task_status) from public, anon;
grant execute on function public.v1_admin_set_task_status(uuid, public.task_status) to authenticated;

-- Staff: add a task by hand (onboarding call, follow-up). Kept for old clients: v2_admin_add_task also picks who
-- does it.
create or replace function public.v1_admin_add_task(
  p_title text,
  p_kind public.task_kind default 'follow_up',
  p_business_id uuid default null,
  p_due_at timestamptz default null,
  p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_account uuid;
begin
  perform public.assert_admin();
  select b.account_id into v_account from public.businesses b where b.id = p_business_id;
  if p_business_id is not null then
    perform public.assert_staff_for(v_account);
  end if;
  insert into public.tasks (kind, priority, title, notes, account_id, business_id, due_at)
  values (p_kind, 3, trim(p_title), coalesce(p_notes, ''), v_account, p_business_id, p_due_at)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.v1_admin_add_task(text, public.task_kind, uuid, timestamptz, text) from public, anon;
grant execute on function public.v1_admin_add_task(text, public.task_kind, uuid, timestamptz, text) to authenticated;

-- Leads only: set a business's plan (billing happens outside the portal for now).
create or replace function public.v1_admin_set_plan(p_business_id uuid, p_plan public.plan_tier)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  perform public.assert_lead();
  update public.businesses set plan = p_plan, updated_at = now() where id = p_business_id returning account_id into v_account;
  if not found then
    raise exception 'No such business' using errcode = 'P0002';
  end if;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (v_account, (select auth.uid()), 'business.plan_set', jsonb_build_object('business_id', p_business_id, 'plan', p_plan));
end;
$$;

revoke execute on function public.v1_admin_set_plan(uuid, public.plan_tier) from public, anon;
grant execute on function public.v1_admin_set_plan(uuid, public.plan_tier) to authenticated;
