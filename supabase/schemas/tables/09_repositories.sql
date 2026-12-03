-- Repositories the app can see. The worker writes them from installation webhooks; account_id follows the
-- installation. The customer groups them into businesses by setting business_id (the only column they can change).
-- The composite key stops a repository being put into another account's business.

create table public.repositories (
  id uuid primary key default gen_random_uuid(),
  github_repo_id bigint not null unique,
  installation_id bigint not null references public.github_installations (installation_id) on delete cascade,
  account_id uuid references public.accounts (id) on delete set null,
  business_id uuid,
  full_name text not null,
  default_branch text not null default 'main',
  private boolean not null default true,
  -- false once the repo is removed from the installation
  active boolean not null default true,
  created_at timestamptz not null default now(),
  foreign key (business_id, account_id) references public.businesses (id, account_id) on delete set null (business_id)
);

create index repositories_account_idx on public.repositories (account_id);
create index repositories_business_idx on public.repositories (business_id);

alter table public.repositories enable row level security;

create policy repositories_select on public.repositories
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));

create policy repositories_update on public.repositories
  for update to authenticated
  using (account_id in (select public.my_account_ids()))
  with check (account_id in (select public.my_account_ids()));

revoke update on public.repositories from authenticated;
grant update (business_id) on public.repositories to authenticated;
