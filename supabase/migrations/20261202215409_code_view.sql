SET local check_function_bodies = off;

CREATE TABLE "private"."file_snapshots" (
  "pull_request_id" uuid                     NOT NULL,
  "head_sha"        text                     NOT NULL,
  "path"            text                     NOT NULL,
  "status"          text                     NOT NULL DEFAULT 'pending'::text,
  "content"         text,
  "attempts"        integer                  NOT NULL DEFAULT 0,
  "locked_until"    timestamp with time zone,
  "requested_by"    uuid,
  "requested_at"    timestamp with time zone NOT NULL DEFAULT now(),
  "fetched_at"      timestamp with time zone,
  CONSTRAINT "file_snapshots_path_check" CHECK (((length(path) >= 1) AND (length(path) <= 1000))),
  CONSTRAINT "file_snapshots_pkey" PRIMARY KEY (pull_request_id, head_sha, path),
  CONSTRAINT "file_snapshots_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'ready'::text, 'missing'::text, 'binary'::text, 'too_large'::text, 'failed'::text])))
);

CREATE TABLE "private"."review_snapshots" (
  "pull_request_id" uuid                     NOT NULL,
  "head_sha"        text                     NOT NULL,
  "files"           jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "tree"            text[]                   NOT NULL DEFAULT '{}'::text[],
  "tree_truncated"  boolean                  NOT NULL DEFAULT false,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "review_snapshots_files_check" CHECK ((jsonb_typeof(files) = 'array'::text)),
  CONSTRAINT "review_snapshots_pkey" PRIMARY KEY (pull_request_id, head_sha)
);

ALTER TABLE "public"."reviews"
  ADD COLUMN "line_comments" jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION private.claim_file_requests (
  p_limit integer
)
  RETURNS TABLE (
    pull_request_id uuid,
    head_sha        text,
    path            text,
    attempts        integer
  )
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION private.purge_code_snapshots (
  p_keep interval DEFAULT '30 days'::interval
)
  RETURNS integer
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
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
  perform public.assert_admin();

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

REVOKE ALL ON FUNCTION "public"."v1_admin_request_file"(uuid, text) FROM PUBLIC, "anon";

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
  perform public.assert_admin();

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

REVOKE ALL ON FUNCTION "public"."v1_admin_review_snapshot"(uuid) FROM PUBLIC, "anon";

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
  perform public.assert_admin();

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

REVOKE ALL ON FUNCTION "public"."v2_admin_decide"(uuid, public.review_decision, text, integer, jsonb) FROM PUBLIC, "anon";

ALTER TABLE "private"."file_snapshots"
  ADD CONSTRAINT "file_snapshots_pull_request_id_fkey" FOREIGN KEY (pull_request_id) REFERENCES public.pull_requests(id) ON DELETE CASCADE;

ALTER TABLE "private"."file_snapshots"
  ADD CONSTRAINT "file_snapshots_requested_by_fkey" FOREIGN KEY (requested_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE "private"."review_snapshots"
  ADD CONSTRAINT "review_snapshots_pull_request_id_fkey" FOREIGN KEY (pull_request_id) REFERENCES public.pull_requests(id) ON DELETE CASCADE;

ALTER TABLE "public"."reviews"
  ADD CONSTRAINT "reviews_line_comments_check" CHECK ((jsonb_typeof(line_comments) = 'array'::text));

CREATE INDEX file_snapshots_pending_idx ON private.file_snapshots USING btree (requested_at)
  WHERE (status = 'pending'::text);

CREATE INDEX review_snapshots_latest_idx ON private.review_snapshots USING btree (pull_request_id, created_at DESC);

GRANT EXECUTE ON FUNCTION "public"."v1_admin_request_file"(uuid, text) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_admin_request_file"(uuid, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_request_file"(uuid, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_request_file"(uuid, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_review_snapshot"(uuid) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v1_admin_review_snapshot"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_review_snapshot"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v1_admin_review_snapshot"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."v2_admin_decide"(uuid, public.review_decision, text, integer, jsonb) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."v2_admin_decide"(uuid, public.review_decision, text, integer, jsonb) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."v2_admin_decide"(uuid, public.review_decision, text, integer, jsonb) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."v2_admin_decide"(uuid, public.review_decision, text, integer, jsonb) TO "service_role";
