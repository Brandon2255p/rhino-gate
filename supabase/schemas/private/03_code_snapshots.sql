-- What a reviewer reads of a customer's code. Customers' repositories are private and staff aren't added to them:
-- the worker (which alone holds the GitHub App key) saves what a review needs, and staff read it only through the
-- v1_admin_* code functions, which check is_admin() and write the audit log. Customers have their code on GitHub
-- and never read these tables. Secrets the worker can recognise are masked before anything is stored, and
-- everything is deleted 30 days after the pull request closes (private.purge_code_snapshots).

-- One per analysed commit: the diff, the full text of the high-risk files, and the repository's file list.
create table private.review_snapshots (
  pull_request_id uuid not null references public.pull_requests (id) on delete cascade,
  head_sha text not null,
  -- [{path, previous_path, status, additions, deletions, patch, risk, reasons: [text], content, truncated}]
  files jsonb not null default '[]' check (jsonb_typeof(files) = 'array'),
  tree text[] not null default '{}',
  tree_truncated boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (pull_request_id, head_sha)
);

create index review_snapshots_latest_idx on private.review_snapshots (pull_request_id, created_at desc);

-- Any other file a reviewer opens for context, fetched by the worker at the analysed commit.
create table private.file_snapshots (
  pull_request_id uuid not null references public.pull_requests (id) on delete cascade,
  head_sha text not null,
  path text not null check (length(path) between 1 and 1000),
  status text not null default 'pending' check (status in ('pending', 'ready', 'missing', 'binary', 'too_large', 'failed')),
  content text,
  attempts integer not null default 0,
  locked_until timestamptz,
  requested_by uuid references public.profiles (id) on delete set null,
  requested_at timestamptz not null default now(),
  fetched_at timestamptz,
  primary key (pull_request_id, head_sha, path)
);

create index file_snapshots_pending_idx on private.file_snapshots (requested_at) where status = 'pending';

-- The worker claims pending file requests like jobs: never twice at once, retried after a crash.
create or replace function private.claim_file_requests(p_limit integer)
returns table (pull_request_id uuid, head_sha text, path text, attempts integer)
language plpgsql
set search_path = ''
as $$
begin
  return query
  with due as (
    select f.pull_request_id, f.head_sha, f.path
    from private.file_snapshots f
    where f.status = 'pending' and f.attempts < 3 and (f.locked_until is null or f.locked_until <= now())
    order by f.requested_at
    limit p_limit
    for update skip locked
  )
  update private.file_snapshots f
  set attempts = f.attempts + 1, locked_until = now() + interval '2 minutes'
  from due
  where f.pull_request_id = due.pull_request_id and f.head_sha = due.head_sha and f.path = due.path
  returning f.pull_request_id, f.head_sha, f.path, f.attempts;
end;
$$;

-- Code is kept while the review may need it, then deleted. Returns the number of snapshots deleted.
create or replace function private.purge_code_snapshots(p_keep interval default interval '30 days')
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from private.file_snapshots f
  using public.pull_requests p
  where p.id = f.pull_request_id and p.state <> 'open' and p.updated_at < now() - p_keep;

  delete from private.review_snapshots s
  using public.pull_requests p
  where p.id = s.pull_request_id and p.state <> 'open' and p.updated_at < now() - p_keep;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
