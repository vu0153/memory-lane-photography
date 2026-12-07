-- Busy times from Ricky's Google Calendar, so Sophie can tell customers in chat whether a date looks free.
-- Times only: no titles, locations, descriptions or attendees are ever stored. STAGING ONLY.
create table if not exists public.ai_calendar_busy (
  id bigint generated always as identity primary key,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  check (ends_at > starts_at)
);
create index if not exists ai_calendar_busy_range_idx on public.ai_calendar_busy (starts_at, ends_at);
alter table public.ai_calendar_busy enable row level security;
revoke all on public.ai_calendar_busy from anon, authenticated;

-- Replaces all future busy blocks in one transaction and records when the sync ran.
-- p_blocks: [{"start":"2026-12-14T10:00:00+10:30","end":"2026-12-14T12:00:00+10:30"}, ...]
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
    from jsonb_array_elements(p_blocks) b
    where (b->>'end')::timestamptz > (b->>'start')::timestamptz;
  get diagnostics n = row_count;
  insert into public.ai_studio_settings (key, value, updated_at)
    values ('calendar_busy_synced_at', now()::text, now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  return n;
end $$;
revoke all on function public.ai_replace_calendar_busy(jsonb) from public, anon, authenticated;
