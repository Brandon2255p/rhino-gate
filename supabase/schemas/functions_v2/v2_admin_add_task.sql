-- Staff: add a task by hand (onboarding call, follow-up), for a customer's business or for nobody in particular.
-- Who does it: p_assignee_id when a lead picks someone; otherwise a lead's task for a business goes to that
-- customer's reviewer (triggers/assign_task.sql) and everything else to whoever added it. Reviewers add tasks for
-- their own customers, for themselves. Returns the task id.
create or replace function public.v2_admin_add_task(
  p_title text,
  p_kind public.task_kind default 'follow_up',
  p_business_id uuid default null,
  p_due_at timestamptz default null,
  p_notes text default '',
  p_assignee_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_account uuid;
  v_assignee uuid := p_assignee_id;
begin
  perform public.assert_admin();
  if length(trim(coalesce(p_title, ''))) = 0 then
    raise exception 'Give the task a title' using errcode = '22023';
  end if;
  if p_business_id is not null then
    select b.account_id into v_account from public.businesses b where b.id = p_business_id;
    if not found then
      raise exception 'No such business' using errcode = 'P0002';
    end if;
    perform public.assert_staff_for(v_account);
  end if;
  if not public.is_lead() then
    if v_assignee is distinct from (select auth.uid()) and v_assignee is not null then
      raise exception 'Only a lead can give tasks to other people' using errcode = '42501';
    end if;
    v_assignee := (select auth.uid());
  elsif v_assignee is null and v_account is null then
    v_assignee := (select auth.uid());
  end if;
  if v_assignee is not null and not public.staff_can_work_on(v_assignee, v_account) then
    raise exception 'Assign them to this customer first' using errcode = '22023';
  end if;

  insert into public.tasks (kind, priority, title, notes, account_id, business_id, due_at, assignee_id)
  values (p_kind, 3, trim(p_title), coalesce(p_notes, ''), v_account, p_business_id, p_due_at, v_assignee)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.v2_admin_add_task(text, public.task_kind, uuid, timestamptz, text, uuid) from public, anon;
grant execute on function public.v2_admin_add_task(text, public.task_kind, uuid, timestamptz, text, uuid) to authenticated;
