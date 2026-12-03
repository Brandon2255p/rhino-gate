-- Staff working on the customer only: the code a reviewer reads (see private/03_code_snapshots.sql). Every read is in the customer's audit
-- log, so they can see who looked at their code and when.

-- The latest snapshot of a pull request: {head_sha, captured_at, files, tree, tree_truncated}, or null when the
-- worker hasn't captured one (analysed before code view existed, or not analysed yet).
create or replace function public.v1_admin_review_snapshot(p_pull_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

-- Open any file in the repository at the snapshot's commit. The first call queues it for the worker (status
-- 'pending'); call again until it is 'ready' (or 'missing', 'binary', 'too_large', 'failed').
-- Returns {path, status, content}.
create or replace function public.v1_admin_request_file(p_pull_request_id uuid, p_path text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

revoke execute on function public.v1_admin_review_snapshot(uuid) from public, anon;
grant execute on function public.v1_admin_review_snapshot(uuid) to authenticated;
revoke execute on function public.v1_admin_request_file(uuid, text) from public, anon;
grant execute on function public.v1_admin_request_file(uuid, text) to authenticated;
