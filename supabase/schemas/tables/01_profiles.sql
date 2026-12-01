-- One row per auth user, made by the handle_new_user trigger. Name and email for the portal.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text not null default '',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
