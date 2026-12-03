-- Staff working on the customer only: v1_admin_decide plus comments on lines of the change, which the worker posts as a GitHub pull
-- request review. p_line_comments: [{path, line, body}] where line is a line number in the new version of the file,
-- on a line the diff shows. Returns the review id.
create or replace function public.v2_admin_decide(
  p_pull_request_id uuid,
  p_decision public.review_decision,
  p_body text,
  p_minutes_spent integer default null,
  p_line_comments jsonb default '[]'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

revoke execute on function public.v2_admin_decide(uuid, public.review_decision, text, integer, jsonb) from public, anon;
grant execute on function public.v2_admin_decide(uuid, public.review_decision, text, integer, jsonb) to authenticated;
