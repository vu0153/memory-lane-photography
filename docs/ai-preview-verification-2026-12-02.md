# AI Preview baseline verification — 2026-12-02

Scope: verify the ChatGPT handoff against live state before any new feature work.
Staging only. Production Supabase (`dwqnbzugacobmmjbcswr`) was not touched.

## Automated / live checks (done by Claude)

| Check | Result |
|---|---|
| Branch `feature/ai-live-chat` head | `a568f349…` (matches handoff), 73 ahead / 0 behind `main` |
| `node --check` on all frontend JS and Pages Functions | Pass |
| `node --test tests/*.test.mjs` | 30/30 pass (mock data only) |
| Supabase staging health | `ACTIVE_HEALTHY`, Postgres 17 |
| Migrations | 4 original migrations present, matches handoff |
| Public tables | 10, RLS on, 0 policies, no `anon`/`authenticated` grants |
| RPCs `ai_chat_claim_rate_limit`, `ai_publish_policy` | `SECURITY INVOKER`, no EXECUTE for `anon`/`authenticated`/`public` |
| Row counts | admin_users 2, profiles 2, registry 6, policies 3, all chat/quote/task tables 0 |
| Preview `/api/ai/chat` | `{"enabled":false}` (public chat still off, as intended) |

## Changes made

1. **Staging migration `add_ai_staging_fk_indexes`** — covering indexes for the three
   foreign keys flagged by Advisor (`ai_manager_tasks.agent_slug`,
   `ai_policy_versions.published_by`, `ai_quote_requests.approved_by`).
   Source: `docs/sql/ai-staging-fk-indexes.sql`. Advisor "unindexed foreign keys" is now clear;
   the new indexes show as "unused" only because the tables are empty.
2. **Removed Mark's admin login email from the public repo** (spec table and profile seed SQL now use
   placeholders). Note: it still exists in git history. Long's email is already the public
   contact address on the website, so it was left there.

## Still open (needs owner action)

- **Leaked password protection** (Advisor warning). This is a Supabase Auth dashboard setting
  (Authentication → Sign In / Providers → Email). It is a Pro-plan feature; on the free plan the
  warning stays and should be accepted with a documented rationale plus strong owner passwords and MFA.
- **Cloudflare deployment SHA and Preview variables.** The connected Cloudflare connector only covers
  Workers bindings, not Pages deployments or Pages environment variables. Owner must confirm in
  Cloudflare Dashboard → Workers & Pages → memory-lane-photography → Deployments / Settings → Variables.
- **Manual browser QA** below.

## Owner browser QA (Long and Mark)

Open `https://feature-ai-live-chat.memory-lane-photography.pages.dev/admin`. Never share passwords;
share screenshots with tokens/emails cropped.

| # | Test | Long | Mark |
|---|---|---|---|
| 1 | Sign in; correct portrait, name and greeting language (Long vi-VN, Mark en-AU); greeting time matches Adelaide | | |
| 2 | Overview counts match the table above (0 quotes/tasks); planned departments say planned, not "online" | | |
| 3 | Desktop: hover a department → popover beside it; click pins; Escape closes; Tab key reaches every card | | |
| 4 | iPad/phone: tap cards, no sideways scrolling, popover readable | | |
| 5 | AI Manager: ask for one harmless Customer Service idea → reply in your language, only a *proposal*, nothing sent (only works if `AI_MANAGER_ENABLED=true`; otherwise note the error shown) | | |
| 6 | AI Inbox opens, shows empty state, says no email is sent | | |
| 7 | Log out → page shows no leftover name/portrait/messages; signing in as the other owner shows only their own Manager thread | | |
| 8 | Device reduced-motion setting on → animations calm/off | | |
| 9 | Browser DevTools Console: note any red errors | | |

Definition of Done item 10 (PR stays Draft until owner approval) remains in force.
