-- Alert emails the worker sends through Resend. Written in the same transaction as the event that causes them and
-- sent by the worker's loop, so a slow or failing email never holds up a review, and a retry never sends twice:
-- dedupe_key is unique (and is Resend's idempotency key). Holds titles and links only, never code or secrets.

create table private.email_outbox (
  id bigint generated always as identity primary key,
  dedupe_key text not null unique,
  kind text not null,
  to_addresses text[] not null check (cardinality(to_addresses) > 0),
  subject text not null,
  html text not null,
  body_text text not null,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  provider_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index email_outbox_due_idx on private.email_outbox (next_attempt_at) where sent_at is null;

-- Claim due emails like claim_jobs: several workers never send the same one, and a crash retries after 10 minutes.
create or replace function private.claim_emails(p_limit integer)
returns setof private.email_outbox
language plpgsql
set search_path = ''
as $$
begin
  return query
  with due as (
    select e.id
    from private.email_outbox e
    where e.sent_at is null and e.attempts < 6 and e.next_attempt_at <= now()
    order by e.id
    limit p_limit
    for update skip locked
  )
  update private.email_outbox e
  set attempts = e.attempts + 1, next_attempt_at = now() + interval '10 minutes'
  from due
  where e.id = due.id
  returning e.*;
end;
$$;
