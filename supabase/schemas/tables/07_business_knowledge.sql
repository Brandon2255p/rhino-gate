-- The information base about a business: notes, architecture, decisions, links and contacts the customer (or staff)
-- adds over time. Reviewers read it next to every held pull request; the AI draft gets it as context.

create table public.business_knowledge (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  account_id uuid not null,
  kind public.knowledge_kind not null default 'note',
  title text not null check (length(trim(title)) between 1 and 200),
  body text not null default '' check (length(body) <= 20000),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (business_id, account_id) references public.businesses (id, account_id) on delete cascade
);

create index business_knowledge_business_idx on public.business_knowledge (business_id, created_at desc);

alter table public.business_knowledge enable row level security;

create policy business_knowledge_select on public.business_knowledge
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));

create policy business_knowledge_insert on public.business_knowledge
  for insert to authenticated
  with check (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));

create policy business_knowledge_update on public.business_knowledge
  for update to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()))
  with check (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));

create policy business_knowledge_delete on public.business_knowledge
  for delete to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));

revoke insert, update on public.business_knowledge from authenticated;
grant insert (business_id, account_id, kind, title, body) on public.business_knowledge to authenticated;
grant update (kind, title, body) on public.business_knowledge to authenticated;
