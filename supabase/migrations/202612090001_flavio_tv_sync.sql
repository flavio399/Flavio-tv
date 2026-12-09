-- FLÁVIO TV — encrypted device-sync storage
-- Run once in Supabase SQL Editor (or apply as a migration).
-- The client encrypts payloads before upload; this table stores ciphertext envelope only.

create table if not exists public.flavio_tv_sync (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.flavio_tv_sync enable row level security;

grant select, insert, update, delete on public.flavio_tv_sync to authenticated;

drop policy if exists "Users can read their own FLAVIO TV sync" on public.flavio_tv_sync;
create policy "Users can read their own FLAVIO TV sync"
  on public.flavio_tv_sync for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own FLAVIO TV sync" on public.flavio_tv_sync;
create policy "Users can create their own FLAVIO TV sync"
  on public.flavio_tv_sync for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own FLAVIO TV sync" on public.flavio_tv_sync;
create policy "Users can update their own FLAVIO TV sync"
  on public.flavio_tv_sync for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own FLAVIO TV sync" on public.flavio_tv_sync;
create policy "Users can delete their own FLAVIO TV sync"
  on public.flavio_tv_sync for delete to authenticated
  using (auth.uid() = user_id);
