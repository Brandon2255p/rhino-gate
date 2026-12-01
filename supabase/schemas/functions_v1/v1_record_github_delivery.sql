-- The webhook route (app/api/github/webhook) calls this with the secret key after checking GitHub's signature. It
-- stores nothing but the delivery id and queues the payload for the worker, so a slow worker never makes GitHub
-- time out. Returns false for a delivery already seen (GitHub retries), true otherwise.
create or replace function public.v1_record_github_delivery(p_delivery_id text, p_event text, p_payload jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.github_deliveries (delivery_id, event) values (p_delivery_id, p_event)
  on conflict (delivery_id) do nothing;
  if not found then
    return false;
  end if;
  perform private.enqueue_job('webhook', null, jsonb_build_object('event', p_event, 'delivery_id', p_delivery_id, 'body', p_payload));
  return true;
end;
$$;

revoke execute on function public.v1_record_github_delivery(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.v1_record_github_delivery(text, text, jsonb) to service_role;
