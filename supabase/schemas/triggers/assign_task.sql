-- New tasks go to a reviewer of the customer: the one with the fewest open tasks (leads assigned to the customer
-- count too). No reviewer assigned: the task stays unassigned and leads hand it out.

-- The staff member who should take the next task of this customer, or null.
create or replace function public.pick_reviewer(p_account_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.profile_id
  from public.staff_assignments s
  left join public.tasks t on t.assignee_id = s.profile_id and t.status <> 'done'
  where s.account_id = p_account_id
  group by s.profile_id, s.created_at
  order by count(t.id), s.created_at
  limit 1;
$$;

revoke execute on function public.pick_reviewer(uuid) from public, anon, authenticated;

create or replace function public.assign_new_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assignee_id is null and new.account_id is not null then
    new.assignee_id := public.pick_reviewer(new.account_id);
  end if;
  return new;
end;
$$;

revoke execute on function public.assign_new_task() from public, anon, authenticated;

create trigger tasks_assign_new
  before insert on public.tasks
  for each row execute function public.assign_new_task();
