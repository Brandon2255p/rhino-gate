-- The reviewers' task board. The worker makes tasks (a held PR, a critical finding, a merge while held, a post-merge
-- review); staff move them with v1_admin_set_task_status. Customers never see tasks.
-- Each task has an assignee: new tasks go to the customer's reviewer with the fewest open tasks
-- (triggers/assign_task.sql), or stay unassigned for a lead to hand out.

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  kind public.task_kind not null,
  status public.task_status not null default 'todo',
  -- lower is more urgent: 0 critical, 1 held review, 2 post-merge, 3 the rest
  priority smallint not null default 2 check (priority between 0 and 3),
  title text not null,
  notes text not null default '',
  account_id uuid references public.accounts (id) on delete cascade,
  business_id uuid references public.businesses (id) on delete cascade,
  pull_request_id uuid references public.pull_requests (id) on delete cascade,
  assignee_id uuid references public.profiles (id) on delete set null,
  due_at timestamptz,
  effort_minutes integer,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  done_at timestamptz
);

-- one open task of each kind per pull request
create unique index tasks_open_per_pr_idx on public.tasks (pull_request_id, kind) where status <> 'done';
create index tasks_board_idx on public.tasks (status, priority, due_at);
create index tasks_assignee_idx on public.tasks (assignee_id) where status <> 'done';

alter table public.tasks enable row level security;

-- leads see every task; reviewers see their customers' tasks and anything assigned to them
create policy tasks_select_admin on public.tasks
  for select to authenticated
  using (
    (select public.is_lead())
    or account_id in (select public.staff_account_ids())
    or (assignee_id = (select auth.uid()) and (select public.is_admin()))
  );
