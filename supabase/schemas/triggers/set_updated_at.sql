-- updated_at follows every update on the tables that have one.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

create trigger businesses_updated_at before update on public.businesses
  for each row execute function public.set_updated_at();

create trigger business_knowledge_updated_at before update on public.business_knowledge
  for each row execute function public.set_updated_at();

create trigger pull_requests_updated_at before update on public.pull_requests
  for each row execute function public.set_updated_at();
