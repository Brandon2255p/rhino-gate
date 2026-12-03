-- Invitations to join a customer account. An invite is for one email address: whoever accepts it must be signed in
-- with that address (Supabase's emailed code proves they own it), so the link itself carries no secret. Created,
-- withdrawn and accepted only through the v1_ team functions; the worker emails it (email_sent_at).

create table public.account_invites (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  email text not null check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role public.account_role not null default 'member',
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  email_sent_at timestamptz,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz
);

-- at most one open invite per address per account (re-inviting refreshes it)
create unique index account_invites_open_idx on public.account_invites (account_id, email)
  where accepted_at is null and revoked_at is null;
create index account_invites_email_idx on public.account_invites (email) where accepted_at is null and revoked_at is null;
create index account_invites_unsent_idx on public.account_invites (created_at)
  where email_sent_at is null and accepted_at is null and revoked_at is null;

alter table public.account_invites enable row level security;

-- members see their account's invites; staff see all. Invitees read theirs through v1_my_invites.
create policy account_invites_select on public.account_invites
  for select to authenticated
  using (account_id in (select public.my_account_ids()) or account_id in (select public.staff_account_ids()));
