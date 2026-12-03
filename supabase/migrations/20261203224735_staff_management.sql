SET local check_function_bodies = off;

DROP POLICY "account_invites_select" ON "public"."account_invites";

DROP POLICY "account_members_select" ON "public"."account_members";

DROP POLICY "accounts_select" ON "public"."accounts";

DROP POLICY "analyses_select" ON "public"."analyses";

DROP POLICY "audit_log_select" ON "public"."audit_log";

DROP POLICY "business_knowledge_delete" ON "public"."business_knowledge";

DROP POLICY "business_knowledge_insert" ON "public"."business_knowledge";

DROP POLICY "business_knowledge_select" ON "public"."business_knowledge";

DROP POLICY "business_knowledge_update" ON "public"."business_knowledge";

DROP POLICY "businesses_select" ON "public"."businesses";

DROP POLICY "findings_select" ON "public"."findings";

DROP POLICY "findings_update_admin" ON "public"."findings";

DROP POLICY "github_installations_select" ON "public"."github_installations";

DROP POLICY "nda_acceptances_select" ON "public"."nda_acceptances";

DROP POLICY "profiles_select_self" ON "public"."profiles";

DROP POLICY "pull_requests_select" ON "public"."pull_requests";

DROP POLICY "repositories_select" ON "public"."repositories";

DROP POLICY "reviews_select" ON "public"."reviews";

DROP POLICY "tasks_select_admin" ON "public"."tasks";

CREATE TABLE "public"."staff_assignments" (
  "profile_id"  uuid                     NOT NULL,
  "account_id"  uuid                     NOT NULL,
  "assigned_by" uuid,
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "staff_assignments_pkey" PRIMARY KEY (profile_id, account_id)
);

ALTER TABLE "public"."staff_assignments"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."staff_invites" (
  "id"    uuid NOT NULL DEFAULT gen_random_uuid(),
  "email" text NOT NULL,
  CONSTRAINT "staff_invites_email_check" CHECK (((email = lower(TRIM(BOTH FROM email))) AND (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text))),
  CONSTRAINT "staff_invites_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."staff_invites"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."tasks"
  ADD COLUMN "assignee_id" uuid;

CREATE TYPE "public"."staff_role" AS ENUM (
  'lead',
  'reviewer'
);

ALTER TABLE "public"."admins"
  ADD COLUMN "role" public.staff_role NOT NULL DEFAULT 'lead'::public.staff_role;

ALTER TABLE "public"."admins"
  ADD COLUMN "added_by" uuid;

ALTER TABLE "public"."staff_invites"
  ADD COLUMN "role" public.staff_role NOT NULL DEFAULT 'reviewer'::public.staff_role;

ALTER TABLE "public"."staff_invites"
  ADD COLUMN "invited_by" uuid;

ALTER TABLE "public"."staff_invites"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TABLE "public"."staff_invites"
  ADD COLUMN "expires_at" timestamp WITH time zone NOT NULL DEFAULT (now() + '14 days'::interval);

ALTER TABLE "public"."staff_invites"
  ADD COLUMN "accepted_at" timestamp WITH time zone;

ALTER TABLE "public"."staff_invites"
  ADD COLUMN "revoked_at" timestamp WITH time zone;

ALTER TABLE "public"."staff_invites"
  ADD COLUMN "email_sent_at" timestamp WITH time zone;

CREATE OR REPLACE FUNCTION public.assert_lead()
  RETURNS void
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if not public.is_lead() then
    raise exception 'Only a Rhino Gate lead can do that' using errcode = '42501';
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."assert_lead"() FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.assert_staff_for (
  p_account_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform public.assert_admin();
  if not public.is_lead() and not exists (
    select 1 from public.staff_assignments s where s.profile_id = (select auth.uid()) and s.account_id = p_account_id
  ) then
    raise exception 'That customer isn''t assigned to you' using errcode = '42501';
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."assert_staff_for"(uuid) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.assert_staff_for_pr (
  p_pull_request_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform public.assert_staff_for((select p.account_id from public.pull_requests p where p.id = p_pull_request_id));
end;
$function$;

REVOKE ALL ON FUNCTION "public"."assert_staff_for_pr"(uuid) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.assign_new_task()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if new.assignee_id is null and new.account_id is not null then
    new.assignee_id := public.pick_reviewer(new.account_id);
  end if;
  return new;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."assign_new_task"() FROM PUBLIC, "anon", "authenticated";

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

  with inv as (
    update public.staff_invites i set accepted_at = now()
    where i.email = lower(new.email) and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
    returning i.role, i.invited_by
  )
  insert into public.admins (profile_id, role, added_by)
  select new.id, inv.role, inv.invited_by from inv
  on conflict (profile_id) do nothing;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.is_lead()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (select 1 from public.admins a where a.profile_id = (select auth.uid()) and a.role = 'lead');
$function$;

REVOKE ALL ON FUNCTION "public"."is_lead"() FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.my_staff_role()
  RETURNS public.staff_role
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select a.role from public.admins a where a.profile_id = (select auth.uid());
$function$;

REVOKE ALL ON FUNCTION "public"."my_staff_role"() FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.pick_reviewer (
  p_account_id uuid
)
  RETURNS uuid
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select s.profile_id
  from public.staff_assignments s
  left join public.tasks t on t.assignee_id = s.profile_id and t.status <> 'done'
  where s.account_id = p_account_id
  group by s.profile_id, s.created_at
  order by count(t.id), s.created_at
  limit 1;
$function$;

REVOKE ALL ON FUNCTION "public"."pick_reviewer"(uuid) FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.reassign_open_tasks (
  p_profile_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  update public.tasks t set assignee_id = public.pick_reviewer(t.account_id)
  where t.assignee_id = p_profile_id and t.status <> 'done'
    and not public.staff_can_work_on(p_profile_id, t.account_id);
end;
$function$;

REVOKE ALL ON FUNCTION "public"."reassign_open_tasks"(uuid) FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.staff_account_ids()
  RETURNS SETOF uuid
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if public.is_lead() then
    return query select a.id from public.accounts a;
  elsif public.is_admin() then
    return query select s.account_id from public.staff_assignments s where s.profile_id = (select auth.uid());
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."staff_account_ids"() FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.staff_can_work_on (
  p_profile_id uuid,
  p_account_id uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1 from public.admins a
    where a.profile_id = p_profile_id
      and (a.role = 'lead' or p_account_id is null or exists (
        select 1 from public.staff_assignments s where s.profile_id = p_profile_id and s.account_id = p_account_id
      ))
  );
$function$;

REVOKE ALL ON FUNCTION "public"."staff_can_work_on"(uuid, uuid) FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.staff_profile_ids()
  RETURNS SETOF uuid
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if public.is_lead() then
    return query select p.id from public.profiles p;
  elsif public.is_admin() then
    return query
      select a.profile_id from public.admins a
      union
      select m.profile_id from public.account_members m
      where m.account_id in (select s.account_id from public.staff_assignments s where s.profile_id = (select auth.uid()));
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."staff_profile_ids"() FROM PUBLIC, "anon";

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
  if p_business_id is not null then
    perform public.assert_staff_for(v_account);
  end if;
  insert into public.tasks (kind, priority, title, notes, account_id, business_id, due_at)
  values (p_kind, 3, trim(p_title), coalesce(p_notes, ''), v_account, p_business_id, p_due_at)
  returning id into v_id;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.v1_admin_assign_task (
  p_task_id    uuid,
  p_profile_id uuid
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
  select t.account_id into v_account from public.tasks t where t.id = p_task_id;
  if not found then
    raise exception 'No such task' using errcode = 'P0002';
  end if;
  if not public.is_lead() then
    if p_profile_id is distinct from (select auth.uid()) then
      raise exception 'Only a lead can hand tasks to other people' using errcode = '42501';
    end if;
    perform public.assert_staff_for(v_account);
  end if;
  if p_profile_id is not null and not public.staff_can_work_on(p_profile_id, v_account) then
    raise exception 'Assign them to this customer first' using errcode = '22023';
  end if;
  update public.tasks set assignee_id = p_profile_id where id = p_task_id;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_admin_assign_task"(uuid, uuid) FROM PUBLIC, "anon";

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
  perform public.assert_staff_for_pr(p_pull_request_id);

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

CREATE OR REPLACE FUNCTION public.v1_admin_request_file (
  p_pull_request_id uuid,
  p_path            text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_snap private.review_snapshots;
  v_file private.file_snapshots;
  v_account uuid;
begin
  perform public.assert_staff_for_pr(p_pull_request_id);

  if p_path is null or length(p_path) = 0 or length(p_path) > 1000 or p_path like '/%' or p_path ~ '(^|/)\.\.(/|$)' then
    raise exception 'Not a file path in the repository' using errcode = '22023';
  end if;

  select * into v_snap from private.review_snapshots s
  where s.pull_request_id = p_pull_request_id
  order by s.created_at desc limit 1;
  if not found then
    raise exception 'No code captured for this pull request yet' using errcode = 'P0002';
  end if;
  -- only files that exist at that commit (the list can be cut short in very large repositories)
  if not (p_path = any (v_snap.tree)) and not v_snap.tree_truncated then
    raise exception 'That file isn''t in the repository at this commit' using errcode = 'P0002';
  end if;

  select * into v_file from private.file_snapshots f
  where f.pull_request_id = p_pull_request_id and f.head_sha = v_snap.head_sha and f.path = p_path;

  if not found then
    insert into private.file_snapshots (pull_request_id, head_sha, path, requested_by)
    values (p_pull_request_id, v_snap.head_sha, p_path, (select auth.uid()))
    returning * into v_file;

    select p.account_id into v_account from public.pull_requests p where p.id = p_pull_request_id;
    insert into public.audit_log (account_id, actor_id, action, detail)
    values (v_account, (select auth.uid()), 'code.file_viewed',
            jsonb_build_object('pull_request_id', p_pull_request_id, 'head_sha', v_snap.head_sha, 'path', p_path));
  end if;

  return jsonb_build_object('path', v_file.path, 'status', v_file.status, 'content', v_file.content);
end;
$function$;

CREATE OR REPLACE FUNCTION public.v1_admin_review_snapshot (
  p_pull_request_id uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_snap private.review_snapshots;
  v_account uuid;
begin
  perform public.assert_staff_for_pr(p_pull_request_id);

  select * into v_snap from private.review_snapshots s
  where s.pull_request_id = p_pull_request_id
  order by s.created_at desc limit 1;
  if not found then
    return null;
  end if;

  select p.account_id into v_account from public.pull_requests p where p.id = p_pull_request_id;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (v_account, (select auth.uid()), 'code.viewed',
          jsonb_build_object('pull_request_id', p_pull_request_id, 'head_sha', v_snap.head_sha));

  return jsonb_build_object(
    'head_sha', v_snap.head_sha,
    'captured_at', v_snap.created_at,
    'files', v_snap.files,
    'tree', to_jsonb(v_snap.tree),
    'tree_truncated', v_snap.tree_truncated
  );
end;
$function$;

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
  perform public.assert_lead();
  update public.businesses set plan = p_plan, updated_at = now() where id = p_business_id returning account_id into v_account;
  if not found then
    raise exception 'No such business' using errcode = 'P0002';
  end if;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (v_account, (select auth.uid()), 'business.plan_set', jsonb_build_object('business_id', p_business_id, 'plan', p_plan));
end;
$function$;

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
$function$;

CREATE OR REPLACE FUNCTION public.v1_admin_staff()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'profile_id', a.profile_id, 'name', p.full_name, 'email', p.email, 'role', a.role,
      'account_ids', coalesce((select jsonb_agg(s.account_id) from public.staff_assignments s where s.profile_id = a.profile_id), '[]')
    ) order by a.role, p.full_name, p.email)
    from public.admins a join public.profiles p on p.id = a.profile_id
    where public.is_lead() or a.profile_id = (select auth.uid())
  ), '[]');
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_admin_staff"() FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_lead_add_staff (
  p_email text,
  p_role  public.staff_role DEFAULT 'reviewer'::public.staff_role
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower(trim(coalesce(p_email, '')));
  v_role public.staff_role := coalesce(p_role, 'reviewer');
  v_profile uuid;
begin
  perform public.assert_lead();
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That doesn''t look like an email address' using errcode = '22023';
  end if;
  select u.id into v_profile from auth.users u where lower(u.email) = v_email;
  if v_profile is not null and exists (select 1 from public.admins a where a.profile_id = v_profile) then
    raise exception '% is already on the staff', v_email using errcode = '23505';
  end if;

  update public.staff_invites set revoked_at = now()
  where email = v_email and accepted_at is null and revoked_at is null;
  insert into public.staff_invites (email, role, invited_by, accepted_at)
  values (v_email, v_role, v_uid, case when v_profile is not null then now() end);
  if v_profile is not null then
    insert into public.admins (profile_id, role, added_by) values (v_profile, v_role, v_uid);
  end if;

  insert into public.audit_log (account_id, actor_id, action, detail)
  values (null, v_uid, 'staff.added', jsonb_build_object('email', v_email, 'role', v_role, 'pending', v_profile is null));
  return case when v_profile is null then 'invited' else 'added' end;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_lead_add_staff"(text, public.staff_role) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_lead_assign_customer (
  p_profile_id uuid,
  p_account_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_name text;
begin
  perform public.assert_lead();
  if not exists (select 1 from public.admins a where a.profile_id = p_profile_id) then
    raise exception 'That person isn''t on the staff' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.accounts c where c.id = p_account_id) then
    raise exception 'No such customer' using errcode = 'P0002';
  end if;
  insert into public.staff_assignments (profile_id, account_id, assigned_by)
  values (p_profile_id, p_account_id, (select auth.uid()))
  on conflict do nothing;
  if not found then
    return; -- already assigned
  end if;
  update public.tasks set assignee_id = p_profile_id
  where account_id = p_account_id and assignee_id is null and status <> 'done';
  select coalesce(nullif(p.full_name, ''), p.email) into v_name from public.profiles p where p.id = p_profile_id;
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (p_account_id, (select auth.uid()), 'reviewer.assigned', jsonb_build_object('profile_id', p_profile_id, 'name', v_name));
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_lead_assign_customer"(uuid, uuid) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_lead_remove_staff (
  p_profile_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_role public.staff_role;
begin
  perform public.assert_lead();
  perform 1 from public.admins for update;
  select a.role into v_role from public.admins a where a.profile_id = p_profile_id;
  if v_role is null then
    raise exception 'That person isn''t on the staff' using errcode = 'P0002';
  end if;
  if v_role = 'lead' and not exists (select 1 from public.admins a where a.role = 'lead' and a.profile_id <> p_profile_id) then
    raise exception 'Rhino Gate needs at least one lead: make someone else a lead first' using errcode = '22023';
  end if;
  insert into public.audit_log (account_id, actor_id, action, detail)
  select s.account_id, (select auth.uid()), 'reviewer.unassigned', jsonb_build_object('profile_id', p_profile_id)
  from public.staff_assignments s where s.profile_id = p_profile_id;
  delete from public.admins where profile_id = p_profile_id;
  perform public.reassign_open_tasks(p_profile_id);
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (null, (select auth.uid()), 'staff.removed', jsonb_build_object('profile_id', p_profile_id));
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_lead_remove_staff"(uuid) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_lead_revoke_staff_invite (
  p_invite_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform public.assert_lead();
  update public.staff_invites set revoked_at = now()
  where id = p_invite_id and accepted_at is null and revoked_at is null;
  if not found then
    raise exception 'That invite was already used or withdrawn' using errcode = 'P0002';
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_lead_revoke_staff_invite"(uuid) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_lead_set_staff_role (
  p_profile_id uuid,
  p_role       public.staff_role
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform public.assert_lead();
  perform 1 from public.admins for update;
  if p_role = 'reviewer' and not exists (
    select 1 from public.admins a where a.role = 'lead' and a.profile_id <> p_profile_id
  ) then
    raise exception 'Rhino Gate needs at least one lead' using errcode = '22023';
  end if;
  update public.admins set role = p_role where profile_id = p_profile_id;
  if not found then
    raise exception 'That person isn''t on the staff' using errcode = 'P0002';
  end if;
  perform public.reassign_open_tasks(p_profile_id);
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (null, (select auth.uid()), 'staff.role_changed', jsonb_build_object('profile_id', p_profile_id, 'role', p_role));
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_lead_set_staff_role"(uuid, public.staff_role) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_lead_staff()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_result jsonb;
begin
  perform public.assert_lead();
  select jsonb_build_object(
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'profile_id', a.profile_id,
        'name', p.full_name,
        'email', p.email,
        'role', a.role,
        'added_at', a.created_at,
        'customers', coalesce((
          select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
          from public.staff_assignments s join public.accounts c on c.id = s.account_id
          where s.profile_id = a.profile_id
        ), '[]'),
        'todo', (select count(*) from public.tasks t where t.assignee_id = a.profile_id and t.status = 'todo'),
        'in_progress', (select count(*) from public.tasks t where t.assignee_id = a.profile_id and t.status = 'in_progress'),
        'overdue', (select count(*) from public.tasks t where t.assignee_id = a.profile_id and t.status <> 'done' and t.due_at < now()),
        'done_week', (select count(*) from public.tasks t where t.assignee_id = a.profile_id and t.status = 'done' and t.done_at > now() - interval '7 days')
      ) order by a.role, p.full_name, p.email)
      from public.admins a join public.profiles p on p.id = a.profile_id
    ), '[]'),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'email', i.email, 'role', i.role, 'created_at', i.created_at, 'expires_at', i.expires_at,
        'email_sent', i.email_sent_at is not null
      ) order by i.created_at desc)
      from public.staff_invites i
      where i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
    ), '[]'),
    'unassigned_tasks', (select count(*) from public.tasks t where t.assignee_id is null and t.status <> 'done'),
    'customers', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name) from public.accounts c
    ), '[]')
  ) into v_result;
  return v_result;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_lead_staff"() FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v1_lead_unassign_customer (
  p_profile_id uuid,
  p_account_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform public.assert_lead();
  delete from public.staff_assignments where profile_id = p_profile_id and account_id = p_account_id;
  if not found then
    raise exception 'That person isn''t assigned to this customer' using errcode = 'P0002';
  end if;
  perform public.reassign_open_tasks(p_profile_id);
  insert into public.audit_log (account_id, actor_id, action, detail)
  values (p_account_id, (select auth.uid()), 'reviewer.unassigned', jsonb_build_object('profile_id', p_profile_id));
end;
$function$;

REVOKE ALL ON FUNCTION "public"."v1_lead_unassign_customer"(uuid, uuid) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v2_admin_add_task (
  p_title       text,
  p_kind        public.task_kind         DEFAULT 'follow_up'::public.task_kind,
  p_business_id uuid                     DEFAULT NULL::uuid,
  p_due_at      timestamp with time zone DEFAULT NULL::timestamp WITH time zone,
  p_notes       text                     DEFAULT ''::text,
  p_assignee_id uuid                     DEFAULT NULL::uuid
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

REVOKE ALL ON FUNCTION "public"."v2_admin_add_task"(text, public.task_kind, uuid, timestamp WITH time zone, text, uuid) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.v2_admin_decide (
  p_pull_request_id uuid,
  p_decision        public.review_decision,
  p_body            text,
  p_minutes_spent   integer                DEFAULT NULL::integer,
  p_line_comments   jsonb                  DEFAULT '[]'::jsonb
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_pr public.pull_requests;
  v_review_id uuid;
  v_comments jsonb := coalesce(p_line_comments, '[]');
  v_bad integer;
begin
  perform public.assert_staff_for_pr(p_pull_request_id);

  if jsonb_typeof(v_comments) <> 'array' or jsonb_array_length(v_comments) > 100 then
    raise exception 'Line comments must be a list of at most 100' using errcode = '22023';
  end if;
  select count(*) into v_bad
  from jsonb_array_elements(v_comments) c
  -- a missing key gives null, which mustn't pass: is distinct from / coalesce make every check true or false
  where jsonb_typeof(c) is distinct from 'object'
     or jsonb_typeof(c -> 'path') is distinct from 'string'
     or coalesce(length(c ->> 'path') not between 1 and 1000, true)
     or jsonb_typeof(c -> 'line') is distinct from 'number'
     or coalesce((c ->> 'line')::numeric < 1 or (c ->> 'line')::numeric % 1 <> 0, true)
     or jsonb_typeof(c -> 'body') is distinct from 'string'
     or coalesce(length(trim(c ->> 'body')) = 0 or length(c ->> 'body') > 10000, true);
  if v_bad > 0 then
    raise exception 'Each line comment needs a path, a line number and some text' using errcode = '22023';
  end if;

  select * into v_pr from public.pull_requests p where p.id = p_pull_request_id for update;
  if not found then
    raise exception 'No such pull request' using errcode = 'P0002';
  end if;
  if v_pr.state <> 'open' and p_decision <> 'approve_with_notes' then
    raise exception 'That pull request is % — only notes can be added now', v_pr.state using errcode = '22023';
  end if;

  insert into public.reviews (pull_request_id, account_id, head_sha, reviewer_id, decision, body, minutes_spent,
                              line_comments)
  values (v_pr.id, v_pr.account_id, v_pr.head_sha, (select auth.uid()), p_decision, coalesce(p_body, ''),
          p_minutes_spent,
          (select coalesce(jsonb_agg(jsonb_build_object('path', c ->> 'path', 'line', (c ->> 'line')::integer,
                                                        'body', c ->> 'body')), '[]')
           from jsonb_array_elements(v_comments) c))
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
          jsonb_build_object('pull_request_id', v_pr.id, 'number', v_pr.number, 'decision', p_decision,
                             'head_sha', v_pr.head_sha, 'line_comments', jsonb_array_length(v_comments)));
  return v_review_id;
end;
$function$;

ALTER TABLE "public"."admins"
  ADD CONSTRAINT "admins_added_by_fkey" FOREIGN KEY (added_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."staff_assignments"
  ADD CONSTRAINT "staff_assignments_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;

ALTER TABLE "public"."staff_assignments"
  ADD CONSTRAINT "staff_assignments_assigned_by_fkey" FOREIGN KEY (assigned_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."staff_assignments"
  ADD CONSTRAINT "staff_assignments_profile_id_fkey" FOREIGN KEY (profile_id) REFERENCES public.admins(profile_id) ON DELETE CASCADE;

ALTER TABLE "public"."staff_invites"
  ADD CONSTRAINT "staff_invites_invited_by_fkey" FOREIGN KEY (invited_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."tasks"
  ADD CONSTRAINT "tasks_assignee_id_fkey" FOREIGN KEY (assignee_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX staff_assignments_account_idx ON public.staff_assignments USING btree (account_id);

CREATE UNIQUE INDEX staff_invites_open_idx ON public.staff_invites USING btree (email)
  WHERE ((accepted_at IS NULL) AND (revoked_at IS NULL));

CREATE INDEX tasks_assignee_idx ON public.tasks USING btree (assignee_id)
  WHERE (status <> 'done'::public.task_status);

CREATE TRIGGER tasks_assign_new
  BEFORE INSERT ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_new_task();

CREATE POLICY "account_invites_select" ON "public"."account_invites"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "account_members_select" ON "public"."account_members"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "accounts_select" ON "public"."accounts"
  FOR SELECT
  TO "authenticated"
  USING (((id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "analyses_select" ON "public"."analyses"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "audit_log_select" ON "public"."audit_log"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "business_knowledge_delete" ON "public"."business_knowledge"
  FOR DELETE
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "business_knowledge_insert" ON "public"."business_knowledge"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "business_knowledge_select" ON "public"."business_knowledge"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "business_knowledge_update" ON "public"."business_knowledge"
  FOR UPDATE
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))))
  WITH CHECK (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "businesses_select" ON "public"."businesses"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "findings_select" ON "public"."findings"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "findings_update_admin" ON "public"."findings"
  FOR UPDATE
  TO "authenticated"
  USING ((account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids)))
  WITH CHECK ((account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids)));

CREATE POLICY "github_installations_select" ON "public"."github_installations"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "nda_acceptances_select" ON "public"."nda_acceptances"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "profiles_select_self" ON "public"."profiles"
  FOR SELECT
  TO "authenticated"
  USING (((id = ( SELECT auth.uid() AS uid)) OR (id IN ( SELECT public.staff_profile_ids() AS staff_profile_ids))));

CREATE POLICY "pull_requests_select" ON "public"."pull_requests"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "repositories_select" ON "public"."repositories"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "reviews_select" ON "public"."reviews"
  FOR SELECT
  TO "authenticated"
  USING (((account_id IN ( SELECT public.my_account_ids() AS my_account_ids)) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids))));

CREATE POLICY "staff_assignments_select" ON "public"."staff_assignments"
  FOR SELECT
  TO "authenticated"
  USING ((account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids)));

CREATE POLICY "staff_invites_select_lead" ON "public"."staff_invites"
  FOR SELECT
  TO "authenticated"
  USING (( SELECT public.is_lead() AS is_lead));

CREATE POLICY "tasks_select_admin" ON "public"."tasks"
  FOR SELECT
  TO "authenticated"
  USING
    ((( SELECT public.is_lead() AS is_lead) OR (account_id IN ( SELECT public.staff_account_ids() AS staff_account_ids)) OR ((assignee_id = ( SELECT auth.uid() AS uid)) AND (
    SELECT public.is_admin() AS is_admin))));

GRANT EXECUTE ON FUNCTION "public"."assert_lead"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."assert_lead"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."assert_lead"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."assert_lead"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."assert_staff_for"(uuid) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."assert_staff_for"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."assert_staff_for"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."assert_staff_for"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."assert_staff_for_pr"(uuid) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."assert_staff_for_pr"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."assert_staff_for_pr"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."assert_staff_for_pr"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."assign_new_task"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."assign_new_task"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."assign_new_task"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."is_lead"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."is_lead"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."is_lead"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."is_lead"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."my_staff_role"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."my_staff_role"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."my_staff_role"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."my_staff_role"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."pick_reviewer"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."pick_reviewer"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."pick_reviewer"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."reassign_open_tasks"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."reassign_open_tasks"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."reassign_open_tasks"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."staff_account_ids"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."staff_account_ids"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."staff_account_ids"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."staff_account_ids"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."staff_can_work_on"(uuid, uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."staff_can_work_on"(uuid, uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."staff_can_work_on"(uuid, uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."staff_profile_ids"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."staff_profile_ids"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."staff_profile_ids"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."staff_profile_ids"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_assign_task"(uuid, uuid) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_admin_assign_task"(uuid, uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_assign_task"(uuid, uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_assign_task"(uuid, uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_staff"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_admin_staff"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_staff"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_staff"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_add_staff"(text, public.staff_role) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_lead_add_staff"(text, public.staff_role) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_add_staff"(text, public.staff_role) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_add_staff"(text, public.staff_role) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_assign_customer"(uuid, uuid) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_lead_assign_customer"(uuid, uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_assign_customer"(uuid, uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_assign_customer"(uuid, uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_remove_staff"(uuid) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_lead_remove_staff"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_remove_staff"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_remove_staff"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_revoke_staff_invite"(uuid) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_lead_revoke_staff_invite"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_revoke_staff_invite"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_revoke_staff_invite"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_set_staff_role"(uuid, public.staff_role) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_lead_set_staff_role"(uuid, public.staff_role) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_set_staff_role"(uuid, public.staff_role) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_set_staff_role"(uuid, public.staff_role) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_staff"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_lead_staff"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_staff"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_staff"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_unassign_customer"(uuid, uuid) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_lead_unassign_customer"(uuid, uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_unassign_customer"(uuid, uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_lead_unassign_customer"(uuid, uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v2_admin_add_task"(text, public.task_kind, uuid, timestamp WITH time zone, text, uuid) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v2_admin_add_task"(text, public.task_kind, uuid, timestamp WITH time zone, text, uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v2_admin_add_task"(text, public.task_kind, uuid, timestamp WITH time zone, text, uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v2_admin_add_task"(text, public.task_kind, uuid, timestamp WITH time zone, text, uuid) TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."staff_assignments" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."staff_assignments" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."staff_assignments" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."staff_assignments" TO "service_role";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."staff_invites" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."staff_invites" FROM "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."staff_invites" TO "postgres";

GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."staff_invites" TO "service_role";
