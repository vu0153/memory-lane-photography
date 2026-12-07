-- Memory Lane AI system, PRODUCTION phase 1 (Sophie chat, AI Inbox, Finance, AI dashboard).
-- Target: Supabase project dwqnbzugacobmmjbcswr ONLY. Built from the staging migrations, adapted:
--   * admin_users and bookings already exist in production and are NOT recreated
--     (production bookings.id is bigint, so finance_payments.source_id is text)
--   * no test data; no Mark profile (not a production admin)
--   * existing loose policies on bookings DELETE and free_portrait_events are tightened to is_admin()
-- Idempotent: safe to run twice.

begin;

-- 0. Tighten existing production policies (owner approved in the 7 Dec 2026 audit).
drop policy if exists "Admins can delete bookings" on public.bookings;
create policy "Admins can delete bookings" on public.bookings for delete to authenticated using (public.is_admin());
drop policy if exists "Admins can insert free portrait events" on public.free_portrait_events;
drop policy if exists "Authenticated users can insert free portrait events" on public.free_portrait_events;
create policy "Admins can insert free portrait events" on public.free_portrait_events for insert to authenticated with check (public.is_admin());
drop policy if exists "Admins can update free portrait events" on public.free_portrait_events;
drop policy if exists "Authenticated users can update free portrait events" on public.free_portrait_events;
create policy "Admins can update free portrait events" on public.free_portrait_events for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Authenticated users can delete free portrait events" on public.free_portrait_events;
create policy "Admins can delete free portrait events" on public.free_portrait_events for delete to authenticated using (public.is_admin());
drop policy if exists "Admins can read free portrait events" on public.free_portrait_events;
drop policy if exists "Authenticated users can view free portrait events" on public.free_portrait_events;
create policy "Admins can read free portrait events" on public.free_portrait_events for select to authenticated using (public.is_admin());

-- 1. Chat
create table if not exists public.ai_chat_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (length(token_hash) = 64),
  persona text not null check (persona in ('Sophie','Emma','Alex','Olivia')),
  quote_status text not null default 'none' check (quote_status in ('none','collecting','pending_review','quoted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.ai_chat_messages (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.ai_chat_sessions(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists ai_chat_messages_recent on public.ai_chat_messages (session_id, created_at desc, id desc);

create table if not exists public.ai_chat_rate_limits (
  key_hash text primary key check (length(key_hash)=64),
  bucket_started_at timestamptz not null default now(),
  hit_count integer not null default 0 check (hit_count>=0)
);
create or replace function public.ai_chat_claim_rate_limit(p_key_hash text, p_max integer default 24, p_window_seconds integer default 3600)
returns boolean language plpgsql security invoker set search_path = public, pg_temp as $fn$
declare v_count integer;
begin
  if length(coalesce(p_key_hash,'')) <> 64 or p_max < 1 or p_max > 1000 or p_window_seconds < 60 or p_window_seconds > 86400 then
    return false;
  end if;
  insert into public.ai_chat_rate_limits as r (key_hash,bucket_started_at,hit_count)
  values (p_key_hash,clock_timestamp(),1)
  on conflict (key_hash) do update set
    bucket_started_at = case when r.bucket_started_at < clock_timestamp()-make_interval(secs=>p_window_seconds) then clock_timestamp() else r.bucket_started_at end,
    hit_count = case when r.bucket_started_at < clock_timestamp()-make_interval(secs=>p_window_seconds) then 1 else least(r.hit_count+1,p_max+1) end
  returning hit_count into v_count;
  return v_count <= p_max;
end $fn$;

-- 2. Quotes
create table if not exists public.ai_quote_requests (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.ai_chat_sessions(id) on delete cascade,
  email text not null check (char_length(email) <= 254),
  context_excerpt text not null default '',
  status text not null default 'pending_review' check (status in ('pending_review','reviewing','approved','sent','negotiating','needs_owner','booking_drafted','booked','lost','cancelled')),
  quoted_price_aud numeric(10,2) check (quoted_price_aud >= 0),
  email_subject text,
  email_body text,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  package jsonb not null default '{}'::jsonb check (pg_column_size(package) < 20000),
  booking_reference text unique,
  booking_drafted_at timestamptz,
  booking_gmail_draft_id text,
  gmail_thread_id text,
  auto_reply_count int not null default 0,
  booked_at timestamptz,
  calendar_event_id text
);
create index if not exists ai_quote_requests_review on public.ai_quote_requests(status, created_at desc);
create unique index if not exists ai_quote_requests_one_active on public.ai_quote_requests(session_id) where status in ('pending_review','reviewing','approved');
create index if not exists ai_quote_requests_approved_by_idx on public.ai_quote_requests (approved_by);

create table if not exists public.ai_quote_events(
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.ai_quote_requests(id) on delete cascade,
  customer_message_id text unique,
  decision text not null check (decision in ('accept','reject','unclear','needs_owner','no_action')),
  action text not null check (action in ('booking_sent','reply_sent','owner_notified','skipped')),
  summary text not null check (char_length(summary) <= 1000),
  sent_message_id text,
  created_at timestamptz not null default now()
);
create index if not exists ai_quote_events_quote_idx on public.ai_quote_events(quote_id, created_at);

create table if not exists public.ai_studio_settings(
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
insert into public.ai_studio_settings(key,value) values ('last_manual_booking_reference','ML-2026-1630') on conflict (key) do nothing;

create or replace function public.ai_allocate_booking_reference(p_quote uuid)
returns text language plpgsql security invoker set search_path = pg_catalog, public as $$
declare v_existing text; v_last int; v_ref text;
begin
  perform pg_advisory_xact_lock(hashtext('memorylane_booking_reference')::bigint);
  select booking_reference into v_existing from public.ai_quote_requests
    where id = p_quote and status in ('sent','negotiating','booking_drafted','booked') for update;
  if not found then raise exception 'Quote is not in a bookable state'; end if;
  if v_existing is not null then return v_existing; end if;
  select greatest(
    coalesce((select max(split_part(booking_reference,'-',3)::int) from public.ai_quote_requests where booking_reference ~ '^ML-\d{4}-\d{4}$'),0),
    coalesce((select split_part(value,'-',3)::int from public.ai_studio_settings where key='last_manual_booking_reference'),0)
  ) into v_last;
  v_ref := 'ML-' || to_char(now() at time zone 'Australia/Adelaide','YYYY') || '-' || lpad((v_last+1)::text,4,'0');
  update public.ai_quote_requests set booking_reference = v_ref, updated_at = now() where id = p_quote;
  return v_ref;
end $$;

-- 3. Manager, departments, policies, profiles
create table if not exists public.ai_agent_registry (
  slug text primary key check (slug in ('manager','customer_service','booking','studio_operations','marketing','finance')),
  display_name text not null,
  purpose text not null,
  launch_state text not null check (launch_state in ('preview','planned')),
  updated_at timestamptz not null default now()
);
insert into public.ai_agent_registry(slug,display_name,purpose,launch_state) values
 ('manager','AI Manager','Owner liaison and internal task coordination','preview'),
 ('customer_service','Customer Service','Website conversations and quote enquiry collection','preview'),
 ('booking','Booking & Scheduling','Scheduling checks and booking follow-up','planned'),
 ('studio_operations','Studio Operations','Photo session preparation and gallery delivery','planned'),
 ('marketing','Brand & Marketing','Brand consistency and social content drafts','planned'),
 ('finance','Finance & Analytics','Payments received and balances owing','preview')
on conflict(slug) do nothing;

create table if not exists public.ai_policy_versions (
  id uuid primary key default gen_random_uuid(),
  policy_key text not null check (policy_key in ('brand_voice','services','customer_service','booking','studio_operations','marketing','finance')),
  version integer not null check (version >= 1),
  title text not null check (char_length(title) between 2 and 100),
  body text not null check (char_length(body) between 1 and 8000),
  state text not null check (state in ('active','archived')),
  published_by uuid references auth.users(id),
  published_at timestamptz not null default now(),
  unique(policy_key,version)
);
create unique index if not exists ai_policy_one_active on public.ai_policy_versions(policy_key) where state='active';
create index if not exists ai_policy_recent on public.ai_policy_versions(policy_key,version desc);
create index if not exists ai_policy_versions_published_by_idx on public.ai_policy_versions (published_by);

create or replace function public.ai_publish_policy(p_key text, p_title text, p_body text, p_publisher uuid)
returns uuid language plpgsql security invoker set search_path = pg_catalog, public as $$
declare v_next integer; v_id uuid;
begin
  if p_key not in ('brand_voice','services','customer_service','booking','studio_operations','marketing','finance')
     or char_length(coalesce(p_title,'')) not between 2 and 100
     or char_length(coalesce(p_body,'')) not between 1 and 8000
     or p_publisher is null then
    raise exception 'Invalid policy version';
  end if;
  perform pg_advisory_xact_lock(hashtext('memorylane_policy_' || p_key)::bigint);
  select coalesce(max(version),0)+1 into v_next from public.ai_policy_versions where policy_key=p_key;
  update public.ai_policy_versions set state='archived' where policy_key=p_key and state='active';
  insert into public.ai_policy_versions(policy_key,version,title,body,state,published_by)
    values(p_key,v_next,p_title,p_body,'active',p_publisher) returning id into v_id;
  return v_id;
end $$;

create table if not exists public.ai_manager_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  role text not null check(role in ('owner','manager')),
  body text not null check(char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists ai_manager_messages_user_recent on public.ai_manager_messages(user_id,created_at desc,id desc);

create table if not exists public.ai_manager_tasks (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references auth.users(id),
  agent_slug text not null references public.ai_agent_registry(slug),
  title text not null check(char_length(title) between 2 and 140),
  instructions text not null check(char_length(instructions) between 1 and 3000),
  status text not null default 'proposed' check(status in ('proposed','approved','in_progress','blocked','cancelled','completed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  result text check (char_length(result) <= 2000),
  decided_at timestamptz,
  completed_at timestamptz
);
create index if not exists ai_manager_tasks_user_recent on public.ai_manager_tasks(requested_by,created_at desc);
create index if not exists ai_manager_tasks_agent_slug_idx on public.ai_manager_tasks (agent_slug);

create table if not exists public.ai_admin_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check(char_length(display_name) between 1 and 70),
  locale text not null default 'en-AU' check(locale in ('en-AU','vi-VN')),
  avatar_webp_base64 text check(avatar_webp_base64 is null or char_length(avatar_webp_base64) between 20 and 100000),
  updated_at timestamptz not null default now()
);
insert into public.ai_admin_profiles(user_id,display_name,locale)
select u.id,'Long','vi-VN' from auth.users u
where lower(u.email)='ngoclong327@gmail.com' and exists(select 1 from public.admin_users a where a.user_id=u.id)
on conflict(user_id) do nothing;

create table if not exists public.ai_department_reports(
  id uuid primary key default gen_random_uuid(),
  agent_slug text not null references public.ai_agent_registry(slug),
  summary text not null check (char_length(summary) <= 2000),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 50000),
  created_at timestamptz not null default now()
);
create index if not exists ai_department_reports_latest on public.ai_department_reports(agent_slug, created_at desc);

create table if not exists public.ai_change_requests(
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 140),
  description text not null check (char_length(description) <= 4000),
  kind text not null default 'change' check (kind in ('add_department','remove_department','change_process','add_connector','change_ui','other','change')),
  proposed_by text not null check (proposed_by in ('manager','owner')),
  requested_by uuid references auth.users(id),
  status text not null default 'proposed' check (status in ('proposed','approved','rejected','in_progress','done','failed')),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  result text check (char_length(result) <= 4000),
  commit_sha text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_change_requests_status on public.ai_change_requests(status, created_at desc);
create index if not exists ai_change_requests_requested_by on public.ai_change_requests(requested_by);
create index if not exists ai_change_requests_decided_by on public.ai_change_requests(decided_by);

-- 4. Finance (production bookings.id is bigint, AI quote ids are uuid)
create table if not exists public.finance_payments (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('booking','ai_quote')),
  source_id text not null check (source_id ~ '^([0-9]{1,18}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'),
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

-- 5. Calendar busy times (filled later, phase 2; Sophie stays silent on availability until then)
create table if not exists public.ai_calendar_busy (
  id bigint generated always as identity primary key,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  check (ends_at > starts_at)
);
create index if not exists ai_calendar_busy_range_idx on public.ai_calendar_busy (starts_at, ends_at);
create or replace function public.ai_replace_calendar_busy(p_blocks jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if jsonb_typeof(p_blocks) <> 'array' or jsonb_array_length(p_blocks) > 1000 then
    raise exception 'p_blocks must be an array of at most 1000 blocks';
  end if;
  delete from public.ai_calendar_busy where ends_at >= now() - interval '1 day';
  insert into public.ai_calendar_busy (starts_at, ends_at)
    select (b->>'start')::timestamptz, (b->>'end')::timestamptz
    from jsonb_array_elements(p_blocks) b where (b->>'end')::timestamptz > (b->>'start')::timestamptz;
  get diagnostics n = row_count;
  insert into public.ai_studio_settings (key, value, updated_at) values ('calendar_busy_synced_at', now()::text, now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  return n;
end $$;

-- 6. Lock everything down: backend (service_role) only.
do $$
declare t text;
begin
  foreach t in array array['ai_chat_sessions','ai_chat_messages','ai_chat_rate_limits','ai_quote_requests','ai_quote_events',
    'ai_studio_settings','ai_agent_registry','ai_policy_versions','ai_manager_messages','ai_manager_tasks','ai_admin_profiles',
    'ai_department_reports','ai_change_requests','finance_payments','ai_calendar_busy'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
revoke all on sequence public.ai_chat_messages_id_seq, public.ai_manager_messages_id_seq, public.ai_calendar_busy_id_seq from anon, authenticated;
grant usage, select on sequence public.ai_chat_messages_id_seq, public.ai_manager_messages_id_seq, public.ai_calendar_busy_id_seq to service_role;
revoke execute on function public.ai_chat_claim_rate_limit(text,integer,integer), public.ai_allocate_booking_reference(uuid),
  public.ai_publish_policy(text,text,text,uuid), public.ai_replace_calendar_busy(jsonb) from public, anon, authenticated;
grant execute on function public.ai_chat_claim_rate_limit(text,integer,integer), public.ai_allocate_booking_reference(uuid),
  public.ai_publish_policy(text,text,text,uuid), public.ai_replace_calendar_busy(jsonb) to service_role;

commit;
