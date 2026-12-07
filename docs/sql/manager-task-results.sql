-- Department tasks get a result and a full lifecycle (7 Dec 2026). Staging only.
alter table public.ai_manager_tasks add column if not exists result text check (char_length(result) <= 2000);
alter table public.ai_manager_tasks add column if not exists decided_at timestamptz;
alter table public.ai_manager_tasks add column if not exists completed_at timestamptz;
alter table public.ai_manager_tasks drop constraint if exists ai_manager_tasks_status_check;
alter table public.ai_manager_tasks add constraint ai_manager_tasks_status_check
  check (status in ('proposed','approved','in_progress','blocked','cancelled','completed'));
update public.ai_manager_tasks set status='cancelled', decided_at=now(),
  result='Dismissed during the 7 Dec 2026 audit: duplicate or already handled.' where status='proposed';
