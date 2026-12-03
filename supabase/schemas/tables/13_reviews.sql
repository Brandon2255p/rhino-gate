-- A human decision on a pull request at one commit. Written only by v1/v2_admin_decide; the worker publishes it to
-- GitHub (check run + comment) and sets published_at.

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  pull_request_id uuid not null references public.pull_requests (id) on delete cascade,
  account_id uuid references public.accounts (id) on delete cascade,
  head_sha text not null,
  reviewer_id uuid references public.profiles (id) on delete set null,
  decision public.review_decision not null,
  body text not null default '' check (length(body) <= 30000),
  -- minutes the reviewer spent, for refitting the effort estimate (docs/plan.md)
  minutes_spent integer check (minutes_spent between 0 and 600),
  -- comments on lines of the change [{path, line, body}], posted on GitHub as a pull request review (v2_admin_decide)
  line_comments jsonb not null default '[]' check (jsonb_typeof(line_comments) = 'array'),
  published_at timestamptz,
  created_at timestamptz not null default now()
);

create index reviews_pull_request_idx on public.reviews (pull_request_id, created_at desc);

alter table public.reviews enable row level security;

create policy reviews_select on public.reviews
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));
