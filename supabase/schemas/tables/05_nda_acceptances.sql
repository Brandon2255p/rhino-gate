-- Who accepted which version of the mutual NDA for an account, and when. Append-only: a new version is a new row.
-- Written by v1_accept_nda. Code can't be connected until the current version is accepted (v1_link_installation).

create table public.nda_acceptances (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  nda_version text not null,
  signer_name text not null check (length(trim(signer_name)) between 2 and 120),
  accepted_at timestamptz not null default now(),
  unique (account_id, profile_id, nda_version)
);

alter table public.nda_acceptances enable row level security;

create policy nda_acceptances_select on public.nda_acceptances
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));
