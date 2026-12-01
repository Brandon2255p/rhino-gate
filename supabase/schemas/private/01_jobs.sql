-- The worker's queue. Lives in the private schema, which the API doesn't expose: only the worker (DATABASE_URL) and
-- SECURITY DEFINER functions touch it.
--
-- Kinds:
--   webhook           a GitHub delivery to process (payload = the delivery); the web app records these
--   analyze           analyse a pull request at a commit (payload = {head_sha})
--   publish_decision  post a staff decision to GitHub (payload = {review_id})

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.github_deliveries (
  delivery_id text primary key,
  event text not null,
  received_at timestamptz not null default now()
);

create table private.jobs (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('webhook', 'analyze', 'publish_decision')),
  pull_request_id uuid references public.pull_requests (id) on delete cascade,
  payload jsonb not null default '{}',
  attempts integer not null default 0,
  locked_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  done_at timestamptz
);

create index jobs_due_idx on private.jobs (id) where done_at is null;

-- Claims up to p_limit due jobs (not held by another worker, fewer than 5 attempts), oldest first, holding each for
-- p_lock_seconds. Same shape as inboxforge's mail_job_claim.
create or replace function private.claim_jobs(p_limit integer, p_lock_seconds integer)
returns table (id bigint, kind text, pull_request_id uuid, payload jsonb, attempts integer)
language plpgsql
set search_path = ''
as $$
begin
  return query
  with due as (
    select j.id
    from private.jobs j
    where j.done_at is null
      and j.attempts < 5
      and (j.locked_until is null or j.locked_until <= now())
    order by j.id
    limit p_limit
    for update skip locked
  ),
  claimed as (
    update private.jobs j
    set attempts = j.attempts + 1,
        locked_until = now() + make_interval(secs => p_lock_seconds)
    from due
    where j.id = due.id
    returning j.id, j.kind, j.pull_request_id, j.payload, j.attempts
  )
  select c.id, c.kind, c.pull_request_id, c.payload, c.attempts from claimed c order by c.id;
end;
$$;

create or replace function private.job_done(p_id bigint)
returns void
language sql
set search_path = ''
as $$
  update private.jobs set done_at = now(), locked_until = null, last_error = null where id = p_id;
$$;

-- Try again in p_delay_seconds
create or replace function private.job_retry(p_id bigint, p_delay_seconds integer, p_error text)
returns void
language sql
set search_path = ''
as $$
  update private.jobs
  set locked_until = now() + make_interval(secs => p_delay_seconds), last_error = left(p_error, 2000)
  where id = p_id;
$$;

create or replace function private.enqueue_job(p_kind text, p_pull_request_id uuid, p_payload jsonb)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into private.jobs (kind, pull_request_id, payload)
  values (p_kind, p_pull_request_id, coalesce(p_payload, '{}'))
  returning id into v_id;
  perform pg_notify('rhino_gate_job', p_kind);
  return v_id;
end;
$$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
