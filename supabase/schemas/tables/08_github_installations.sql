-- Installs of the Rhino Gate GitHub App. The worker records them from webhooks; v1_link_installation ties one to an
-- account when the customer comes back from GitHub. An unlinked installation belongs to nobody and nobody sees it.

create table public.github_installations (
  installation_id bigint primary key,
  account_id uuid references public.accounts (id) on delete set null,
  github_login text not null,
  github_account_type text not null default 'User',
  -- the GitHub plan can't enforce required checks on private repos on Free; the portal explains the soft gate
  created_at timestamptz not null default now(),
  linked_at timestamptz,
  suspended_at timestamptz,
  deleted_at timestamptz
);

create index github_installations_account_idx on public.github_installations (account_id);

alter table public.github_installations enable row level security;

create policy github_installations_select on public.github_installations
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));
