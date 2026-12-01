-- A customer account: the paying customer. It holds one or more businesses, each with its own repositories, plan
-- and settings, so one person (or team) can run several businesses separately. Made by v1_create_account.

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.accounts enable row level security;
