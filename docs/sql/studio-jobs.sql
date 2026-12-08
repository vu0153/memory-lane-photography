-- Studio Operations (Oscar): one row per booked shoot. Backend-only (service role). Run on staging and production.
create table if not exists public.studio_jobs (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('booking','ai_quote')),
  source_id text not null check (source_id ~ '^([0-9]{1,18}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'),
  status text not null default 'awaiting_edit'
    check (status in ('awaiting_edit','ready_to_deliver','delivering','delivered','delivery_failed')),
  style_key text check (style_key is null or style_key in ('natural_candid','golden_hour','moody_film','clean_bright','timeless_bw')),
  drive_url text check (drive_url is null or drive_url ~ '^https://drive\.google\.com/[A-Za-z0-9/_?=&.%-]{10,400}$'),
  photo_count int check (photo_count is null or photo_count between 1 and 5000),
  cover_webp_base64 text check (cover_webp_base64 is null or char_length(cover_webp_base64) between 100 and 400000),
  delivery_note text check (char_length(delivery_note) <= 600),
  concept_sent_at timestamptz,
  brief_sent_at timestamptz,
  reminder_sent_at timestamptz,
  submitted_at timestamptz,
  delivered_at timestamptz,
  review_sent_at timestamptz,
  delivery_message_id text,
  failure text check (char_length(failure) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, source_id)
);
create index if not exists studio_jobs_status_idx on public.studio_jobs (status, updated_at desc);
alter table public.studio_jobs enable row level security;
revoke all on public.studio_jobs from public, anon, authenticated;
grant select, insert, update, delete on public.studio_jobs to service_role;

update public.ai_agent_registry set launch_state = 'preview', purpose = 'Shoot briefs, client reminders and gallery delivery', updated_at = now()
  where slug = 'studio_operations';

-- 8 Dec 2026: concept pack sent once when the client books
alter table public.studio_jobs add column if not exists concept_sent_at timestamptz;
