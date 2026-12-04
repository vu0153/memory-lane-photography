-- STAGING ONLY (livorstsjtixdgksuzou). Applied as migration add_booking_reference_allocation on 2026-12-02.
-- See docs/booking-confirmation-runbook.md. Function body mirrors the live migration.
alter table public.ai_quote_requests drop constraint if exists ai_quote_requests_status_check;
alter table public.ai_quote_requests add constraint ai_quote_requests_status_check
  check (status in ('pending_review','reviewing','approved','sent','booking_drafted','cancelled'));
alter table public.ai_quote_requests
  add column if not exists booking_reference text unique,
  add column if not exists booking_drafted_at timestamptz,
  add column if not exists booking_gmail_draft_id text;
create table if not exists public.ai_studio_settings(key text primary key, value text not null, updated_at timestamptz not null default now());
alter table public.ai_studio_settings enable row level security;
revoke all on public.ai_studio_settings from public, anon, authenticated;
grant select, insert, update on public.ai_studio_settings to service_role;
insert into public.ai_studio_settings(key,value) values ('last_manual_booking_reference','ML-2026-1630') on conflict (key) do nothing;
-- public.ai_allocate_booking_reference(p_quote uuid) returns text: advisory-locked, idempotent per quote,
-- max(issued, last_manual) + 1, formatted ML-<Adelaide year>-NNNN. Execute granted to service_role only.
