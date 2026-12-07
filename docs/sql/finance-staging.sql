-- Finance department, STAGING ONLY (livorstsjtixdgksuzou).
-- 1. `bookings` mirrors the website enquiry table that Production already has, so the legacy
--    dashboard features (stats, charts, filters, status, notes, price, delete, PDF export) work on Preview.
--    Policies follow the legacy client: anyone may submit a new enquiry, only admin_users read/update/delete.
-- 2. `finance_payments` records money received per job. Backend-only (service role), no client policies.

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  full_name text not null check (char_length(full_name) between 1 and 200),
  phone text check (char_length(phone) <= 60),
  email text check (char_length(email) <= 320),
  service_type text check (char_length(service_type) <= 120),
  preferred_date date,
  location text check (char_length(location) <= 300),
  message text check (char_length(message) <= 5000),
  status text not null default 'new' check (status in ('new','contacted','quoted','booked','completed','cancelled')),
  admin_notes text check (char_length(admin_notes) <= 5000),
  quoted_price numeric(10,2) check (quoted_price >= 0)
);
create index if not exists bookings_created_at_idx on public.bookings (created_at desc);

create or replace function public.bookings_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists bookings_touch_updated_at on public.bookings;
create trigger bookings_touch_updated_at before update on public.bookings
  for each row execute function public.bookings_touch_updated_at();

alter table public.bookings enable row level security;
drop policy if exists "Public can submit enquiries" on public.bookings;
create policy "Public can submit enquiries" on public.bookings for insert to anon, authenticated
  with check (status = 'new' and admin_notes is null and quoted_price is null);
drop policy if exists "Admins read bookings" on public.bookings;
create policy "Admins read bookings" on public.bookings for select to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid())));
drop policy if exists "Admins update bookings" on public.bookings;
create policy "Admins update bookings" on public.bookings for update to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid())));
drop policy if exists "Admins delete bookings" on public.bookings;
create policy "Admins delete bookings" on public.bookings for delete to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid())));

create table if not exists public.finance_payments (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('booking','ai_quote')),
  source_id uuid not null,
  kind text not null check (kind in ('deposit','balance','full','refund','other')),
  amount_aud numeric(10,2) not null check (amount_aud > 0 and amount_aud <= 100000),
  paid_on date not null,
  method text not null default 'bank_transfer' check (method in ('bank_transfer','payid','cash','card','other')),
  note text check (char_length(note) <= 500),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists finance_payments_source_idx on public.finance_payments (source, source_id);
create index if not exists finance_payments_created_by_idx on public.finance_payments (created_by);
alter table public.finance_payments enable row level security;
revoke all on public.finance_payments from anon, authenticated;

update public.ai_agent_registry set launch_state = 'preview' where slug = 'finance';

-- Fix (7 Dec audit): authenticated has no SELECT on admin_users, so policies call a definer function.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;
drop policy if exists "Admins read bookings" on public.bookings;
create policy "Admins read bookings" on public.bookings for select to authenticated using ((select private.is_admin()));
drop policy if exists "Admins update bookings" on public.bookings;
create policy "Admins update bookings" on public.bookings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete bookings" on public.bookings;
create policy "Admins delete bookings" on public.bookings for delete to authenticated using ((select private.is_admin()));
