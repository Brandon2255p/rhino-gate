-- Staff working on the customer only: record a decision on a pull request at its current commit, close its review tasks, and queue the
-- worker to publish it to GitHub (check run + comment). Returns the review id.
create or replace function public.v1_admin_decide(
  p_pull_request_id uuid,
  p_decision public.review_decision,
  p_body text,
  p_minutes_spent integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

revoke execute on function public.v1_admin_decide(uuid, public.review_decision, text, integer) from public, anon;
grant execute on function public.v1_admin_decide(uuid, public.review_decision, text, integer) to authenticated;
