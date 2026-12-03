-- Which customers each reviewer works on, and leads' invitations to join the staff. Leads manage both through the
-- v1_lead_ functions; there are no write policies.

create table public.staff_assignments (
  profile_id uuid not null references public.admins (profile_id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  assigned_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (profile_id, account_id)
);

create index staff_assignments_account_idx on public.staff_assignments (account_id);

alter table public.staff_assignments enable row level security;

-- staff see the assignments of the customers they work on (leads: all)
create policy staff_assignments_select on public.staff_assignments
  for select to authenticated
  using (account_id in (select public.staff_account_ids()));

-- A lead added someone to the staff by email. When the person already has a Rhino Gate sign-in they are staff at
-- once (accepted_at set); otherwise they become staff the first time they sign in with that address
-- (triggers/handle_new_user.sql), until it expires. The worker emails every invite once (email_sent_at).
create table public.staff_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role public.staff_role not null default 'reviewer',
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  revoked_at timestamptz,
  email_sent_at timestamptz
);

-- one open invite per address
create unique index staff_invites_open_idx on public.staff_invites (email) where accepted_at is null and revoked_at is null;

alter table public.staff_invites enable row level security;

create policy staff_invites_select_lead on public.staff_invites
  for select to authenticated
  using ((select public.is_lead()));
