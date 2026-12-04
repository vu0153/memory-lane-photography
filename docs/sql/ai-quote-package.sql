-- STAGING ONLY (livorstsjtixdgksuzou). Applied as migration add_quote_package_details on 2026-12-02.
-- Structured package + session details kept with each quote for the booking confirmation step.
alter table public.ai_quote_requests add column if not exists package jsonb not null default '{}'::jsonb;
alter table public.ai_quote_requests add constraint ai_quote_requests_package_size check (pg_column_size(package) < 20000);
