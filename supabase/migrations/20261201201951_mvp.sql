SET local check_function_bodies = off;

CREATE SCHEMA "private";

CREATE TABLE "private"."github_deliveries" (
  "delivery_id" text                     NOT NULL,
  "event"       text                     NOT NULL,
  "received_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "github_deliveries_pkey" PRIMARY KEY (delivery_id)
);

CREATE TABLE "private"."jobs" (
  "id"              bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "kind"            text                     NOT NULL,
  "pull_request_id" uuid,
  "payload"         jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "attempts"        integer                  NOT NULL DEFAULT 0,
  "locked_until"    timestamp with time zone,
  "last_error"      text,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "done_at"         timestamp with time zone,
  CONSTRAINT "jobs_kind_check" CHECK ((kind = ANY (ARRAY['webhook'::text, 'analyze'::text, 'publish_decision'::text]))),
  CONSTRAINT "jobs_pkey" PRIMARY KEY (id)
);

CREATE TABLE "public"."account_members" (
  "account_id" uuid NOT NULL,
  "profile_id" uuid NOT NULL,
  CONSTRAINT "account_members_pkey" PRIMARY KEY (account_id, profile_id)
);

ALTER TABLE "public"."account_members"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."accounts" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "name"       text                     NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "accounts_name_check" CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 120))),
  CONSTRAINT "accounts_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."accounts"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."admins" (
  "profile_id" uuid                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "admins_pkey" PRIMARY KEY (profile_id)
);

ALTER TABLE "public"."admins"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."analyses" (
  "id"              uuid NOT NULL DEFAULT gen_random_uuid(),
  "pull_request_id" uuid NOT NULL,
  "account_id"      uuid,
  "head_sha"        text NOT NULL,
  CONSTRAINT "analyses_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."analyses"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."audit_log" (
  "id"         bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "account_id" uuid,
  "actor_id"   uuid,
  "action"     text                     NOT NULL,
  "detail"     jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "audit_log_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."audit_log"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."business_knowledge" (
  "id"          uuid NOT NULL DEFAULT gen_random_uuid(),
  "business_id" uuid NOT NULL,
  "account_id"  uuid NOT NULL,
  CONSTRAINT "business_knowledge_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."business_knowledge"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."businesses" (
  "id"                uuid   NOT NULL DEFAULT gen_random_uuid(),
  "account_id"        uuid   NOT NULL,
  "name"              text   NOT NULL,
  "website"           text   NOT NULL DEFAULT ''::text,
  "intent"            text   NOT NULL DEFAULT ''::text,
  "customers"         text   NOT NULL DEFAULT ''::text,
  "stage"             text   NOT NULL DEFAULT 'building'::text,
  "framework"         text   NOT NULL DEFAULT ''::text,
  "hosting"           text   NOT NULL DEFAULT ''::text,
  "database"          text   NOT NULL DEFAULT ''::text,
  "auth_provider"     text   NOT NULL DEFAULT ''::text,
  "payments_provider" text   NOT NULL DEFAULT ''::text,
  "ai_tools"          text[] NOT NULL DEFAULT '{}'::text[],
  "data_held"         text   NOT NULL DEFAULT ''::text,
  CONSTRAINT "businesses_id_account_id_key" UNIQUE (id, account_id),
  CONSTRAINT "businesses_name_check" CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 120))),
  CONSTRAINT "businesses_pkey" PRIMARY KEY (id),
  CONSTRAINT "businesses_stage_check" CHECK ((stage = ANY (ARRAY['idea'::text, 'building'::text, 'live'::text, 'scaling'::text])))
);

ALTER TABLE "public"."businesses"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."findings" (
  "id"              uuid NOT NULL DEFAULT gen_random_uuid(),
  "analysis_id"     uuid NOT NULL,
  "pull_request_id" uuid NOT NULL,
  "account_id"      uuid,
  "tool"            text NOT NULL,
  "rule_id"         text NOT NULL DEFAULT ''::text,
  CONSTRAINT "findings_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."findings"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."github_installations" (
  "installation_id"     bigint                   NOT NULL,
  "account_id"          uuid,
  "github_login"        text                     NOT NULL,
  "github_account_type" text                     NOT NULL DEFAULT 'User'::text,
  "created_at"          timestamp with time zone NOT NULL DEFAULT now(),
  "linked_at"           timestamp with time zone,
  "suspended_at"        timestamp with time zone,
  "deleted_at"          timestamp with time zone,
  CONSTRAINT "github_installations_pkey" PRIMARY KEY (installation_id)
);

ALTER TABLE "public"."github_installations"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."nda_acceptances" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "account_id"  uuid                     NOT NULL,
  "profile_id"  uuid                     NOT NULL,
  "nda_version" text                     NOT NULL,
  "signer_name" text                     NOT NULL,
  "accepted_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "nda_acceptances_account_id_profile_id_nda_version_key" UNIQUE (account_id, profile_id, nda_version),
  CONSTRAINT "nda_acceptances_pkey" PRIMARY KEY (id),
  CONSTRAINT "nda_acceptances_signer_name_check" CHECK (((length(TRIM(BOTH FROM signer_name)) >= 2) AND (length(TRIM(BOTH FROM signer_name)) <= 120)))
);

ALTER TABLE "public"."nda_acceptances"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."profiles" (
  "id"         uuid                     NOT NULL,
  "email"      text,
  "full_name"  text                     NOT NULL DEFAULT ''::text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "profiles_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."profiles"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."pull_requests" (
  "id"            uuid    NOT NULL DEFAULT gen_random_uuid(),
  "repository_id" uuid    NOT NULL,
  "account_id"    uuid,
  "business_id"   uuid,
  "number"        integer NOT NULL,
  "title"         text    NOT NULL DEFAULT ''::text,
  "author_login"  text    NOT NULL DEFAULT ''::text,
  "html_url"      text    NOT NULL DEFAULT ''::text,
  "head_sha"      text    NOT NULL,
  "base_ref"      text    NOT NULL DEFAULT ''::text,
  "is_draft"      boolean NOT NULL DEFAULT false,
  "state"         text    NOT NULL DEFAULT 'open'::text,
  CONSTRAINT "pull_requests_pkey" PRIMARY KEY (id),
  CONSTRAINT "pull_requests_repository_id_number_key" UNIQUE (repository_id, number),
  CONSTRAINT "pull_requests_state_check" CHECK ((state = ANY (ARRAY['open'::text, 'closed'::text, 'merged'::text])))
);

ALTER TABLE "public"."pull_requests"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."repositories" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "github_repo_id"  bigint                   NOT NULL,
  "installation_id" bigint                   NOT NULL,
  "account_id"      uuid,
  "business_id"     uuid,
  "full_name"       text                     NOT NULL,
  "default_branch"  text                     NOT NULL DEFAULT 'main'::text,
  "private"         boolean                  NOT NULL DEFAULT true,
  "active"          boolean                  NOT NULL DEFAULT true,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "repositories_github_repo_id_key" UNIQUE (github_repo_id),
  CONSTRAINT "repositories_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."repositories"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."reviews" (
  "id"              uuid NOT NULL DEFAULT gen_random_uuid(),
  "pull_request_id" uuid NOT NULL,
  "account_id"      uuid,
  "head_sha"        text NOT NULL,
  "reviewer_id"     uuid,
  CONSTRAINT "reviews_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."reviews"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."tasks" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  CONSTRAINT "tasks_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."tasks"
  ENABLE ROW LEVEL SECURITY;

CREATE TYPE "public"."account_role" AS ENUM (
  'owner',
  'member'
);

ALTER TABLE "public"."account_members"
  ADD COLUMN "role" public.account_role NOT NULL DEFAULT 'member'::public.account_role;

ALTER TABLE "public"."account_members"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

CREATE TYPE "public"."data_sensitivity" AS ENUM (
  'none',
  'personal',
  'financial',
  'health'
);

ALTER TABLE "public"."businesses"
  ADD COLUMN "data_sensitivity" public.data_sensitivity NOT NULL DEFAULT 'personal'::public.data_sensitivity;

CREATE TYPE "public"."finding_severity" AS ENUM (
  'info',
  'low',
  'medium',
  'high',
  'critical'
);

ALTER TABLE "public"."findings"
  ADD COLUMN "severity" public.finding_severity NOT NULL;

CREATE TYPE "public"."knowledge_kind" AS ENUM (
  'note',
  'architecture',
  'decision',
  'link',
  'contact'
);

ALTER TABLE "public"."business_knowledge"
  ADD COLUMN "kind" public.knowledge_kind NOT NULL DEFAULT 'note'::public.knowledge_kind;

ALTER TABLE "public"."business_knowledge"
  ADD COLUMN "title" text NOT NULL;

ALTER TABLE "public"."business_knowledge"
  ADD COLUMN "body" text NOT NULL DEFAULT ''::text;

ALTER TABLE "public"."business_knowledge"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TABLE "public"."business_knowledge"
  ADD COLUMN "updated_at" timestamp WITH time zone NOT NULL DEFAULT now();

CREATE TYPE "public"."plan_tier" AS ENUM (
  'scan',
  'guard',
  'partner'
);

ALTER TABLE "public"."businesses"
  ADD COLUMN "plan" public.plan_tier NOT NULL DEFAULT 'scan'::public.plan_tier;

ALTER TABLE "public"."businesses"
  ADD COLUMN "sla_hours" integer NOT NULL DEFAULT 8;

CREATE TYPE "public"."pr_status" AS ENUM (
  'queued',
  'analysing',
  'passed',
  'held',
  'blocked',
  'approved',
  'changes_requested',
  'overridden',
  'released',
  'closed'
);

CREATE TYPE "public"."review_decision" AS ENUM (
  'approve',
  'request_changes',
  'approve_with_notes'
);

ALTER TABLE "public"."reviews"
  ADD COLUMN "decision" public.review_decision NOT NULL;

ALTER TABLE "public"."reviews"
  ADD COLUMN "body" text NOT NULL DEFAULT ''::text;

ALTER TABLE "public"."reviews"
  ADD COLUMN "minutes_spent" integer;

ALTER TABLE "public"."reviews"
  ADD COLUMN "published_at" timestamp WITH time zone;

ALTER TABLE "public"."reviews"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

CREATE TYPE "public"."risk_tier" AS ENUM (
  't0',
  't1',
  't2',
  't3',
  't4'
);

ALTER TABLE "public"."analyses"
  ADD COLUMN "risk_tier" public.risk_tier NOT NULL;

ALTER TABLE "public"."analyses"
  ADD COLUMN "tier_reasons" jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE "public"."analyses"
  ADD COLUMN "tools" jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE "public"."analyses"
  ADD COLUMN "tests" jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE "public"."analyses"
  ADD COLUMN "files_changed" integer NOT NULL DEFAULT 0;

ALTER TABLE "public"."analyses"
  ADD COLUMN "lines_changed" integer NOT NULL DEFAULT 0;

ALTER TABLE "public"."analyses"
  ADD COLUMN "effort_minutes" integer NOT NULL DEFAULT 0;

ALTER TABLE "public"."analyses"
  ADD COLUMN "ai_model" text;

ALTER TABLE "public"."analyses"
  ADD COLUMN "ai_draft" text;

ALTER TABLE "public"."analyses"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TABLE "public"."findings"
  ADD COLUMN "tier" public.risk_tier NOT NULL;

ALTER TABLE "public"."findings"
  ADD COLUMN "path" text NOT NULL DEFAULT ''::text;

ALTER TABLE "public"."findings"
  ADD COLUMN "line" integer;

ALTER TABLE "public"."findings"
  ADD COLUMN "title" text NOT NULL;

ALTER TABLE "public"."findings"
  ADD COLUMN "detail" text NOT NULL DEFAULT ''::text;

ALTER TABLE "public"."findings"
  ADD COLUMN "fix_prompt" text NOT NULL DEFAULT ''::text;

ALTER TABLE "public"."findings"
  ADD COLUMN "dismissed_at" timestamp WITH time zone;

ALTER TABLE "public"."findings"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TABLE "public"."pull_requests"
  ADD COLUMN "risk_tier" public.risk_tier;

ALTER TABLE "public"."pull_requests"
  ADD COLUMN "status" public.pr_status NOT NULL DEFAULT 'queued'::public.pr_status;

ALTER TABLE "public"."pull_requests"
  ADD COLUMN "check_run_id" bigint;

ALTER TABLE "public"."pull_requests"
  ADD COLUMN "summary_comment_id" bigint;

ALTER TABLE "public"."pull_requests"
  ADD COLUMN "held_at" timestamp WITH time zone;

ALTER TABLE "public"."pull_requests"
  ADD COLUMN "sla_due_at" timestamp WITH time zone;

ALTER TABLE "public"."pull_requests"
  ADD COLUMN "decided_at" timestamp WITH time zone;

ALTER TABLE "public"."pull_requests"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TABLE "public"."pull_requests"
  ADD COLUMN "updated_at" timestamp WITH time zone NOT NULL DEFAULT now();

CREATE TYPE "public"."sla_fallback" AS ENUM (
  'keep_holding',
  'release_with_warning'
);

ALTER TABLE "public"."businesses"
  ADD COLUMN "sla_fallback" public.sla_fallback NOT NULL DEFAULT 'release_with_warning'::public.sla_fallback;

ALTER TABLE "public"."businesses"
  ADD COLUMN "onboarded_at" timestamp WITH time zone;

ALTER TABLE "public"."businesses"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TABLE "public"."businesses"
  ADD COLUMN "updated_at" timestamp WITH time zone NOT NULL DEFAULT now();

CREATE TYPE "public"."task_kind" AS ENUM (
  'review',
  'post_merge_review',
  'critical',
  'onboarding',
  'follow_up'
);

ALTER TABLE "public"."tasks"
  ADD COLUMN "kind" public.task_kind NOT NULL;

CREATE TYPE "public"."task_status" AS ENUM (
  'todo',
  'in_progress',
  'done'
);

ALTER TABLE "public"."tasks"
  ADD COLUMN "status" public.task_status NOT NULL DEFAULT 'todo'::public.task_status;

ALTER TABLE "public"."tasks"
  ADD COLUMN "priority" smallint NOT NULL DEFAULT 2;

ALTER TABLE "public"."tasks"
  ADD COLUMN "title" text NOT NULL;

ALTER TABLE "public"."tasks"
  ADD COLUMN "notes" text NOT NULL DEFAULT ''::text;

ALTER TABLE "public"."tasks"
  ADD COLUMN "account_id" uuid;

ALTER TABLE "public"."tasks"
  ADD COLUMN "business_id" uuid;

ALTER TABLE "public"."tasks"
  ADD COLUMN "pull_request_id" uuid;

ALTER TABLE "public"."tasks"
  ADD COLUMN "due_at" timestamp WITH time zone;

ALTER TABLE "public"."tasks"
  ADD COLUMN "effort_minutes" integer;

ALTER TABLE "public"."tasks"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TABLE "public"."tasks"
  ADD COLUMN "started_at" timestamp WITH time zone;

ALTER TABLE "public"."tasks"
  ADD COLUMN "done_at" timestamp WITH time zone;

CREATE OR REPLACE FUNCTION private.claim_jobs (
  p_limit        integer,
  p_lock_seconds integer
)
  RETURNS TABLE (
    id              bigint,
    kind            text,
    pull_request_id uuid,
    payload         jsonb,
    attempts        integer
  )
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION private.enqueue_job (
  p_kind            text,
  p_pull_request_id uuid,
  p_payload         jsonb
)
  RETURNS bigint
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare
  v_id bigint;
begin
  insert into private.jobs (kind, pull_request_id, payload)
  values (p_kind, p_pull_request_id, coalesce(p_payload, '{}'))
  returning id into v_id;
  perform pg_notify('rhino_gate_job', p_kind);
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.job_done (
  p_id bigint
)
  RETURNS void
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  update private.jobs set done_at = now(), locked_until = null, last_error = null where id = p_id;
$function$;

CREATE OR REPLACE FUNCTION private.job_retry (
  p_id            bigint,
  p_delay_seconds integer,
  p_error         text
)
  RETURNS void
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  update private.jobs
  set locked_until = now() + make_interval(secs => p_delay_seconds), last_error = left(p_error, 2000)
  where id = p_id;
$function$;

CREATE OR REPLACE FUNCTION public.assert_admin()
  RETURNS void
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if not public.is_admin() then
    raise exception 'Only Rhino Gate staff can do that' using errcode = '42501';
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."assert_admin"() FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.handle_new_user()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.is_admin()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (select 1 from public.admins a where a.profile_id = (select auth.uid()));
$function$;

REVOKE ALL ON FUNCTION "public"."is_admin"() FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.my_account_ids()
  RETURNS SETOF uuid
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select m.account_id from public.account_members m where m.profile_id = (select auth.uid());
$function$;

REVOKE ALL ON FUNCTION "public"."my_account_ids"() FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.set_updated_at()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."set_updated_at"() FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.v1_accept_nda (
  p_account_id  uuid,
  p_nda_version text,
  p_signer_name text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_uid uuid := (select auth.uid());
begin
  if not exists (
    select 1 from public.account_members m where m.account_id = p_account_id and m.profile_id = v_uid
  ) then
    raise exception 'Not your account' using errcode = '42501';
  end if;
  insert into public.nda_acceptances (account_id, profile_id, nda_version, signer_name)
  values (p_account_id, v_uid, p_nda_version, trim(p_signer_name))
  on conflict (account_id, profile_id, nda_version) do nothing;
  if found then
    insert into public.audit_log (account_id, actor_id, action, detail)
    values (p_account_id, v_uid, 'nda.accepted', jsonb_build_object('version', p_nda_version));
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_accept_nda"(uuid, text, text) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_admin_add_task (
  p_title       text,
  p_kind        public.task_kind         DEFAULT 'follow_up'::public.task_kind,
  p_business_id uuid                     DEFAULT NULL::uuid,
  p_due_at      timestamp with time zone DEFAULT NULL::timestamp WITH time zone,
  p_notes       text                     DEFAULT ''::text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_id uuid;
  v_account uuid;
begin
  perform public.assert_admin();
  select b.account_id into v_account from public.businesses b where b.id = p_business_id;
  insert into public.tasks (kind, priority, title, notes, account_id, business_id, due_at)
  values (p_kind, 3, trim(p_title), coalesce(p_notes, ''), v_account, p_business_id, p_due_at)
  returning id into v_id;
  return v_id;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_admin_add_task"(text, public.task_kind, uuid, timestamp WITH time zone, text) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_admin_decide (
  p_pull_request_id uuid,
  p_decision        public.review_decision,
  p_body            text,
  p_minutes_spent   integer                DEFAULT NULL::integer
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_pr public.pull_requests;
  v_review_id uuid;
begin
  perform public.assert_admin();

  select * into v_pr from public.pull_requests p where p.id = p_pull_request_id for update;
  if not found then
    raise exception 'No such pull request' using errcode = 'P0002';
  end if;
  if v_pr.state <> 'open' and p_decision <> 'approve_with_notes' then
    raise exception 'That pull request is % — only notes can be added now', v_pr.state using errcode = '22023';
  end if;

  insert into public.reviews (pull_request_id, account_id, head_sha, reviewer_id, decision, body, minutes_spent)
  values (v_pr.id, v_pr.account_id, v_pr.head_sha, (select auth.uid()), p_decision, coalesce(p_body, ''), p_minutes_spent)
  returning id into v_review_id;

  update public.pull_requests
  set status = case when p_decision = 'request_changes' then 'changes_requested'::public.pr_status
                    when v_pr.state = 'open' then 'approved'::public.pr_status
                    else v_pr.status end,
      decided_at = now(),
      updated_at = now()
  where id = v_pr.id;

  update public.tasks
  set status = 'done', done_at = now()
  where pull_request_id = v_pr.id and status <> 'done' and kind in ('review', 'critical', 'post_merge_review');

  perform private.enqueue_job('publish_decision', v_pr.id, jsonb_build_object('review_id', v_review_id));

  insert into public.audit_log (account_id, actor_id, action, detail)
  values (v_pr.account_id, (select auth.uid()), 'review.decided',
          jsonb_build_object('pull_request_id', v_pr.id, 'number', v_pr.number, 'decision', p_decision, 'head_sha', v_pr.head_sha));
  return v_review_id;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_admin_decide"(uuid, public.review_decision, text, integer) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_admin_set_plan (
  p_business_id uuid,
  p_plan        public.plan_tier
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_account uuid;
begin
  perform public.assert_admin();
  update public.businesses set plan = p_plan, updated_at = now() where id = p_business_id returning account_id into v_account;
  if not found then
    raise exception 'No such business' using errcode = 'P0002';
  end if;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (v_account, (select auth.uid()), 'business.plan_set', jsonb_build_object('business_id', p_business_id, 'plan', p_plan));
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_admin_set_plan"(uuid, public.plan_tier) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_admin_set_task_status (
  p_task_id uuid,
  p_status  public.task_status
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform public.assert_admin();
  update public.tasks
  set status = p_status,
      started_at = case when p_status = 'in_progress' then coalesce(started_at, now()) else started_at end,
      done_at = case when p_status = 'done' then now() else null end
  where id = p_task_id;
  if not found then
    raise exception 'No such task' using errcode = 'P0002';
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_admin_set_task_status"(uuid, public.task_status) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_create_account (
  p_name text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_id uuid;
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Give the account a name' using errcode = '22023';
  end if;
  insert into public.accounts (name, created_by) values (trim(p_name), v_uid) returning id into v_id;
  insert into public.account_members (account_id, profile_id, role) values (v_id, v_uid, 'owner');
  insert into public.audit_log (account_id, actor_id, action) values (v_id, v_uid, 'account.created');
  return v_id;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_create_account"(text) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_link_installation (
  p_account_id      uuid,
  p_installation_id bigint,
  p_nda_version     text
)
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_inst public.github_installations;
  v_count integer;
begin
  if not exists (
    select 1 from public.account_members m where m.account_id = p_account_id and m.profile_id = v_uid
  ) then
    raise exception 'Not your account' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.nda_acceptances n where n.account_id = p_account_id and n.nda_version = p_nda_version
  ) then
    raise exception 'Accept the NDA before connecting code' using errcode = '42501';
  end if;

  select * into v_inst from public.github_installations i where i.installation_id = p_installation_id for update;
  if not found then
    -- the webhook hasn't arrived yet: the portal waits and tries again
    raise exception 'Installation not seen yet' using errcode = 'P0002';
  end if;
  if v_inst.account_id is not null and v_inst.account_id <> p_account_id then
    raise exception 'That installation belongs to another account' using errcode = '42501';
  end if;
  if v_inst.account_id is null and v_inst.created_at < now() - interval '24 hours' then
    raise exception 'That installation is too old to link; reinstall the app' using errcode = '42501';
  end if;

  update public.github_installations set account_id = p_account_id, linked_at = coalesce(linked_at, now())
  where installation_id = p_installation_id;
  update public.repositories set account_id = p_account_id
  where installation_id = p_installation_id and (account_id is null or account_id = p_account_id);

  select count(*) into v_count from public.repositories r where r.installation_id = p_installation_id and r.active;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (p_account_id, v_uid, 'installation.linked',
          jsonb_build_object('installation_id', p_installation_id, 'github_login', v_inst.github_login));
  return v_count;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_link_installation"(uuid, bigint, text) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_record_github_delivery (
  p_delivery_id text,
  p_event       text,
  p_payload     jsonb
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  insert into private.github_deliveries (delivery_id, event) values (p_delivery_id, p_event)
  on conflict (delivery_id) do nothing;
  if not found then
    return false;
  end if;
  perform private.enqueue_job('webhook', null, jsonb_build_object('event', p_event, 'delivery_id', p_delivery_id, 'body', p_payload));
  return true;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_record_github_delivery"(text, text, jsonb) FROM PUBLIC, "anon", "authenticated";

ALTER TABLE "public"."account_members"
  ADD CONSTRAINT "account_members_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;

ALTER TABLE "public"."analyses"
  ADD CONSTRAINT "analyses_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;

ALTER TABLE "public"."audit_log"
  ADD CONSTRAINT "audit_log_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;

ALTER TABLE "public"."business_knowledge"
  ADD CONSTRAINT "business_knowledge_body_check" CHECK ((length(body) <= 20000));

ALTER TABLE "public"."business_knowledge"
  ADD CONSTRAINT "business_knowledge_title_check" CHECK (((length(TRIM(BOTH FROM title)) >= 1) AND (length(TRIM(BOTH FROM title)) <= 200)));

ALTER TABLE "public"."businesses"
  ADD CONSTRAINT "businesses_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;

ALTER TABLE "public"."business_knowledge"
  ADD CONSTRAINT "business_knowledge_business_id_account_id_fkey" FOREIGN KEY (business_id, account_id) REFERENCES public.businesses(id, account_id) ON DELETE CASCADE;

ALTER TABLE "public"."businesses"
  ADD CONSTRAINT "businesses_sla_hours_check" CHECK (((sla_hours >= 1) AND (sla_hours <= 168)));

ALTER TABLE "public"."findings"
  ADD CONSTRAINT "findings_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;

ALTER TABLE "public"."findings"
  ADD CONSTRAINT "findings_analysis_id_fkey" FOREIGN KEY (analysis_id) REFERENCES public.analyses(id) ON DELETE CASCADE;

ALTER TABLE "public"."github_installations"
  ADD CONSTRAINT "github_installations_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;

ALTER TABLE "public"."nda_acceptances"
  ADD CONSTRAINT "nda_acceptances_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;

ALTER TABLE "public"."profiles"
  ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."account_members"
  ADD CONSTRAINT "account_members_profile_id_fkey" FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."accounts"
  ADD CONSTRAINT "accounts_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."admins"
  ADD CONSTRAINT "admins_profile_id_fkey" FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."audit_log"
  ADD CONSTRAINT "audit_log_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."nda_acceptances"
  ADD CONSTRAINT "nda_acceptances_profile_id_fkey" FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."pull_requests"
  ADD CONSTRAINT "pull_requests_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;

ALTER TABLE "public"."pull_requests"
  ADD CONSTRAINT "pull_requests_business_id_fkey" FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE SET NULL;

ALTER TABLE "private"."jobs"
  ADD CONSTRAINT "jobs_pull_request_id_fkey" FOREIGN KEY (pull_request_id) REFERENCES public.pull_requests(id) ON DELETE CASCADE;

ALTER TABLE "public"."analyses"
  ADD CONSTRAINT "analyses_pull_request_id_fkey" FOREIGN KEY (pull_request_id) REFERENCES public.pull_requests(id) ON DELETE CASCADE;

ALTER TABLE "public"."findings"
  ADD CONSTRAINT "findings_pull_request_id_fkey" FOREIGN KEY (pull_request_id) REFERENCES public.pull_requests(id) ON DELETE CASCADE;

ALTER TABLE "public"."repositories"
  ADD CONSTRAINT "repositories_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;

ALTER TABLE "public"."repositories"
  ADD CONSTRAINT "repositories_business_id_account_id_fkey" FOREIGN KEY (business_id, account_id) REFERENCES public.businesses(id, account_id) ON DELETE SET NULL (business_id);

ALTER TABLE "public"."repositories"
  ADD CONSTRAINT "repositories_installation_id_fkey" FOREIGN KEY (installation_id) REFERENCES public.github_installations(installation_id) ON DELETE CASCADE;

ALTER TABLE "public"."pull_requests"
  ADD CONSTRAINT "pull_requests_repository_id_fkey" FOREIGN KEY (repository_id) REFERENCES public.repositories(id) ON DELETE CASCADE;

ALTER TABLE "public"."reviews"
  ADD CONSTRAINT "reviews_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;

ALTER TABLE "public"."reviews"
  ADD CONSTRAINT "reviews_body_check" CHECK ((length(body) <= 30000));

ALTER TABLE "public"."reviews"
  ADD CONSTRAINT "reviews_minutes_spent_check" CHECK (((minutes_spent >= 0) AND (minutes_spent <= 600)));

ALTER TABLE "public"."reviews"
  ADD CONSTRAINT "reviews_pull_request_id_fkey" FOREIGN KEY (pull_request_id) REFERENCES public.pull_requests(id) ON DELETE CASCADE;

ALTER TABLE "public"."reviews"
  ADD CONSTRAINT "reviews_reviewer_id_fkey" FOREIGN KEY (reviewer_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."tasks"
  ADD CONSTRAINT "tasks_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;

ALTER TABLE "public"."tasks"
  ADD CONSTRAINT "tasks_business_id_fkey" FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE CASCADE;

ALTER TABLE "public"."tasks"
  ADD CONSTRAINT "tasks_priority_check" CHECK (((priority >= 0) AND (priority <= 3)));

ALTER TABLE "public"."tasks"
  ADD CONSTRAINT "tasks_pull_request_id_fkey" FOREIGN KEY (pull_request_id) REFERENCES public.pull_requests(id) ON DELETE CASCADE;

CREATE INDEX jobs_due_idx ON private.jobs USING btree (id)
  WHERE (done_at IS NULL);

CREATE INDEX account_members_profile_idx ON public.account_members USING btree (profile_id);

CREATE INDEX analyses_pull_request_idx ON public.analyses USING btree (pull_request_id, created_at DESC);

CREATE INDEX audit_log_account_idx ON public.audit_log USING btree (account_id, created_at DESC);

CREATE INDEX business_knowledge_business_idx ON public.business_knowledge USING btree (business_id, created_at DESC);

CREATE INDEX businesses_account_idx ON public.businesses USING btree (account_id);

CREATE INDEX findings_analysis_idx ON public.findings USING btree (analysis_id);

CREATE INDEX findings_pull_request_idx ON public.findings USING btree (pull_request_id);

CREATE INDEX github_installations_account_idx ON public.github_installations USING btree (account_id);

CREATE INDEX pull_requests_account_idx ON public.pull_requests USING btree (account_id, updated_at DESC);

CREATE INDEX pull_requests_held_idx ON public.pull_requests USING btree (sla_due_at)
  WHERE (status = 'held'::public.pr_status);

CREATE INDEX repositories_account_idx ON public.repositories USING btree (account_id);

CREATE INDEX repositories_business_idx ON public.repositories USING btree (business_id);

CREATE INDEX reviews_pull_request_idx ON public.reviews USING btree (pull_request_id, created_at DESC);

CREATE INDEX tasks_board_idx ON public.tasks USING btree (status, priority, due_at);

CREATE UNIQUE INDEX tasks_open_per_pr_idx ON public.tasks USING btree (pull_request_id, kind)
  WHERE (status <> 'done'::public.task_status);

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

CREATE TRIGGER business_knowledge_updated_at
  BEFORE UPDATE ON public.business_knowledge
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER businesses_updated_at
  BEFORE UPDATE ON public.businesses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER pull_requests_updated_at
  BEFORE UPDATE ON public.pull_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY "account_members_select" ON "public"."account_members"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "accounts_select" ON "public"."accounts"
  FOR SELECT
  TO "authenticated"
  USING (((id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "accounts_update_owner" ON "public"."accounts"
  FOR UPDATE
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM public.account_members m
  WHERE ((m.account_id = accounts.id) AND (m.profile_id = ( SELECT auth.uid() AS uid)) AND (m.role = 'owner'::public.account_role)))));

CREATE POLICY "analyses_select" ON "public"."analyses"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "audit_log_select" ON "public"."audit_log"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "business_knowledge_delete" ON "public"."business_knowledge"
  FOR DELETE
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "business_knowledge_insert" ON "public"."business_knowledge"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "business_knowledge_select" ON "public"."business_knowledge"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "business_knowledge_update" ON "public"."business_knowledge"
  FOR UPDATE
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)))
  WITH CHECK (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "businesses_delete" ON "public"."businesses"
  FOR DELETE
  TO "authenticated"
  USING ((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)));

CREATE POLICY "businesses_insert" ON "public"."businesses"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)));

CREATE POLICY "businesses_select" ON "public"."businesses"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "businesses_update" ON "public"."businesses"
  FOR UPDATE
  TO "authenticated"
  USING ((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)))
  WITH CHECK ((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)));

CREATE POLICY "findings_select" ON "public"."findings"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "findings_update_admin" ON "public"."findings"
  FOR UPDATE
  TO "authenticated"
  USING (( SELECT public.is_admin() AS is_admin))
  WITH CHECK (( SELECT public.is_admin() AS is_admin));

CREATE POLICY "github_installations_select" ON "public"."github_installations"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "nda_acceptances_select" ON "public"."nda_acceptances"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "profiles_select_self" ON "public"."profiles"
  FOR SELECT
  TO "authenticated"
  USING (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "profiles_select_teammates" ON "public"."profiles"
  FOR SELECT
  TO "authenticated"
  USING ((id IN ( SELECT m.profile_id
   FROM public.account_members m
  WHERE (m.account_id IN ( SELECT public.my_account_ids() AS my_account_ids)))));

CREATE POLICY "profiles_update_self" ON "public"."profiles"
  FOR UPDATE
  TO "authenticated"
  USING ((id = ( SELECT auth.uid() AS uid)))
  WITH CHECK ((id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "pull_requests_select" ON "public"."pull_requests"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "repositories_select" ON "public"."repositories"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "repositories_update" ON "public"."repositories"
  FOR UPDATE
  TO "authenticated"
  USING ((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)))
  WITH CHECK ((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)));

CREATE POLICY "reviews_select" ON "public"."reviews"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY "tasks_select_admin" ON "public"."tasks"
  FOR SELECT
  TO "authenticated"
  USING (( SELECT public.is_admin() AS is_admin));

REVOKE ALL ON FUNCTION "private"."claim_jobs"(integer, integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION "private"."enqueue_job"(text, uuid, jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION "private"."job_done"(bigint) FROM PUBLIC;

REVOKE ALL ON FUNCTION "private"."job_retry"(bigint, integer, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."assert_admin"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."assert_admin"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."assert_admin"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."assert_admin"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."handle_new_user"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."handle_new_user"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."is_admin"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."is_admin"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."is_admin"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."is_admin"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."my_account_ids"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."my_account_ids"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."my_account_ids"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."my_account_ids"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_updated_at"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_updated_at"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_updated_at"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_accept_nda"(uuid, text, text) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_accept_nda"(uuid, text, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_accept_nda"(uuid, text, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_accept_nda"(uuid, text, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_add_task"(text, public.task_kind, uuid, timestamp WITH time zone, text) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_admin_add_task"(text, public.task_kind, uuid, timestamp WITH time zone, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_add_task"(text, public.task_kind, uuid, timestamp WITH time zone, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_add_task"(text, public.task_kind, uuid, timestamp WITH time zone, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_decide"(uuid, public.review_decision, text, integer) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_admin_decide"(uuid, public.review_decision, text, integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_decide"(uuid, public.review_decision, text, integer) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_decide"(uuid, public.review_decision, text, integer) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_set_plan"(uuid, public.plan_tier) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_admin_set_plan"(uuid, public.plan_tier) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_set_plan"(uuid, public.plan_tier) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_set_plan"(uuid, public.plan_tier) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_set_task_status"(uuid, public.task_status) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_admin_set_task_status"(uuid, public.task_status) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_set_task_status"(uuid, public.task_status) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_set_task_status"(uuid, public.task_status) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_create_account"(text) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_create_account"(text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_create_account"(text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_create_account"(text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_link_installation"(uuid, bigint, text) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_link_installation"(uuid, bigint, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_link_installation"(uuid, bigint, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_link_installation"(uuid, bigint, text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."v1_record_github_delivery"(text, text, jsonb) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_record_github_delivery"(text, text, jsonb) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_record_github_delivery"(text, text, jsonb) TO "service_role";

REVOKE ALL ON SEQUENCE "public"."audit_log_id_seq" FROM "anon";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."audit_log_id_seq" TO "anon";

REVOKE ALL ON SEQUENCE "public"."audit_log_id_seq" FROM "authenticated";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."audit_log_id_seq" TO "authenticated";

REVOKE ALL ON SEQUENCE "public"."audit_log_id_seq" FROM "postgres";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."audit_log_id_seq" TO "postgres";

REVOKE ALL ON SEQUENCE "public"."audit_log_id_seq" FROM "service_role";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."audit_log_id_seq" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."account_members" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."account_members" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."account_members" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."account_members" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."accounts" TO "anon";

REVOKE ALL ON TABLE "public"."accounts" FROM "authenticated";

REVOKE ALL ("name") ON TABLE "public"."accounts" FROM "authenticated";

GRANT UPDATE ("name") ON TABLE "public"."accounts" TO "authenticated";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE ON TABLE "public"."accounts" TO "authenticated";

REVOKE ALL ON TABLE "public"."accounts" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."accounts" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."accounts" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."admins" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."admins" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."admins" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."admins" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."analyses" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."analyses" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."analyses" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."analyses" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."audit_log" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."audit_log" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."audit_log" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."audit_log" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."business_knowledge" TO "anon";

REVOKE ALL ON TABLE "public"."business_knowledge" FROM "authenticated";

REVOKE ALL ("account_id") ON TABLE "public"."business_knowledge" FROM "authenticated";

GRANT INSERT ("account_id") ON TABLE "public"."business_knowledge" TO "authenticated";

REVOKE ALL ("body") ON TABLE "public"."business_knowledge" FROM "authenticated";

GRANT INSERT ("body"), UPDATE ("body") ON TABLE "public"."business_knowledge" TO "authenticated";

REVOKE ALL ("business_id") ON TABLE "public"."business_knowledge" FROM "authenticated";

GRANT INSERT ("business_id") ON TABLE "public"."business_knowledge" TO "authenticated";

REVOKE ALL ("kind") ON TABLE "public"."business_knowledge" FROM "authenticated";

GRANT INSERT ("kind"), UPDATE ("kind") ON TABLE "public"."business_knowledge" TO "authenticated";

REVOKE ALL ("title") ON TABLE "public"."business_knowledge" FROM "authenticated";

GRANT INSERT ("title"), UPDATE ("title") ON TABLE "public"."business_knowledge" TO "authenticated";

GRANT DELETE, REFERENCES, SELECT, TRIGGER, TRUNCATE ON TABLE "public"."business_knowledge" TO "authenticated";

REVOKE ALL ON TABLE "public"."business_knowledge" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."business_knowledge" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."business_knowledge" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."businesses" TO "anon";

REVOKE ALL ON TABLE "public"."businesses" FROM "authenticated";

REVOKE ALL ("account_id") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("account_id") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("ai_tools") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("ai_tools"), UPDATE ("ai_tools") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("auth_provider") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("auth_provider"), UPDATE ("auth_provider") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("customers") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("customers"), UPDATE ("customers") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("data_held") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("data_held"), UPDATE ("data_held") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("data_sensitivity") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("data_sensitivity"), UPDATE ("data_sensitivity") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("database") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("database"), UPDATE ("database") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("framework") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("framework"), UPDATE ("framework") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("hosting") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("hosting"), UPDATE ("hosting") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("intent") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("intent"), UPDATE ("intent") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("name") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("name"), UPDATE ("name") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("onboarded_at") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("onboarded_at"), UPDATE ("onboarded_at") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("payments_provider") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("payments_provider"), UPDATE ("payments_provider") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("sla_fallback") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("sla_fallback"), UPDATE ("sla_fallback") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("sla_hours") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("sla_hours"), UPDATE ("sla_hours") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("stage") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("stage"), UPDATE ("stage") ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ("website") ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT ("website"), UPDATE ("website") ON TABLE "public"."businesses" TO "authenticated";

GRANT DELETE, REFERENCES, SELECT, TRIGGER, TRUNCATE ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ON TABLE "public"."businesses" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."businesses" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."businesses" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."findings" TO "anon";

REVOKE ALL ON TABLE "public"."findings" FROM "authenticated";

REVOKE ALL ("dismissed_at") ON TABLE "public"."findings" FROM "authenticated";

GRANT UPDATE ("dismissed_at") ON TABLE "public"."findings" TO "authenticated";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE ON TABLE "public"."findings" TO "authenticated";

REVOKE ALL ON TABLE "public"."findings" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."findings" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."findings" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."github_installations" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."github_installations" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."github_installations" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."github_installations" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."nda_acceptances" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."nda_acceptances" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."nda_acceptances" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."nda_acceptances" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."profiles" TO "anon";

REVOKE ALL ON TABLE "public"."profiles" FROM "authenticated";

REVOKE ALL ("full_name") ON TABLE "public"."profiles" FROM "authenticated";

GRANT UPDATE ("full_name") ON TABLE "public"."profiles" TO "authenticated";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE ON TABLE "public"."profiles" TO "authenticated";

REVOKE ALL ON TABLE "public"."profiles" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."profiles" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."profiles" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."pull_requests" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."pull_requests" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."pull_requests" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."pull_requests" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."repositories" TO "anon";

REVOKE ALL ON TABLE "public"."repositories" FROM "authenticated";

REVOKE ALL ("business_id") ON TABLE "public"."repositories" FROM "authenticated";

GRANT UPDATE ("business_id") ON TABLE "public"."repositories" TO "authenticated";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE ON TABLE "public"."repositories" TO "authenticated";

REVOKE ALL ON TABLE "public"."repositories" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."repositories" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."repositories" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."reviews" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."reviews" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."reviews" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."reviews" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."tasks" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."tasks" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."tasks" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."tasks" TO "service_role";

ALTER TABLE "public"."business_knowledge"
  ADD COLUMN "created_by" uuid DEFAULT auth.uid();

ALTER TABLE "public"."business_knowledge"
  ADD CONSTRAINT "business_knowledge_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
