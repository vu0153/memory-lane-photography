-- Memory Lane AI staging: covering indexes for foreign keys flagged by Supabase Advisor
-- (lint 0001_unindexed_foreign_keys). STAGING ONLY: project livorstsjtixdgksuzou.
-- Applied as migration `add_ai_staging_fk_indexes` on 2026-12-02.
-- Purpose: avoid sequential scans when a referenced row (auth user or agent slug)
-- is deleted/updated, and support filtering tasks by department.
-- Do not run against Production.

create index if not exists ai_manager_tasks_agent_slug_idx
  on public.ai_manager_tasks (agent_slug);

create index if not exists ai_policy_versions_published_by_idx
  on public.ai_policy_versions (published_by);

create index if not exists ai_quote_requests_approved_by_idx
  on public.ai_quote_requests (approved_by);
