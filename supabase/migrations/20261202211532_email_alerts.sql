SET local check_function_bodies = off;

CREATE TABLE "private"."email_outbox" (
  "id"              bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "dedupe_key"      text                     NOT NULL,
  "kind"            text                     NOT NULL,
  "to_addresses"    text[]                   NOT NULL,
  "subject"         text                     NOT NULL,
  "html"            text                     NOT NULL,
  "body_text"       text                     NOT NULL,
  "attempts"        integer                  NOT NULL DEFAULT 0,
  "next_attempt_at" timestamp with time zone NOT NULL DEFAULT now(),
  "last_error"      text,
  "provider_id"     text,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "sent_at"         timestamp with time zone,
  CONSTRAINT "email_outbox_dedupe_key_key" UNIQUE (dedupe_key),
  CONSTRAINT "email_outbox_pkey" PRIMARY KEY (id),
  CONSTRAINT "email_outbox_to_addresses_check" CHECK ((cardinality(to_addresses) > 0))
);

CREATE OR REPLACE FUNCTION private.claim_emails (
  p_limit integer
)
  RETURNS SETOF private.email_outbox
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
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
$function$;

CREATE INDEX email_outbox_due_idx ON private.email_outbox USING btree (next_attempt_at)
  WHERE (sent_at IS NULL);

REVOKE ALL ON FUNCTION "private"."claim_emails"(integer) FROM PUBLIC;
