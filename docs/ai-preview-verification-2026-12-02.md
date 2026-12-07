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
2. **Removed Mark's admin login email from the public repo docs** (spec table and profile seed SQL now use
   placeholders). Docs only: Mark's Supabase Auth account, allowlist entry and profile are unchanged.
   The email still exists in git history.

## Still open (needs owner action)

- **Leaked password protection** (Advisor warning). This is a Supabase Auth dashboard setting
  (Authentication → Sign In / Providers → Email). It is a Pro-plan feature; on the free plan the
  warning stays and should be accepted with a documented rationale plus strong owner passwords and MFA.
- ~~Cloudflare deployment SHA and Preview variables~~ — confirmed by owner, see below.
- **Manual browser QA** below.

## Cloudflare Preview (confirmed by owner, 2026-12-02)

- Newest Preview deployment: `6f6301e`.
- Preview variables present (values not recorded): `AI_MANAGER_ENABLED=true`, `OPENAI_API_KEY` (secret),
  `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (secret), `SUPABASE_URL` = staging `livorstsjtixdgksuzou`.
- Not set: `AI_MANAGER_MODEL`, `AI_CHAT_MODEL` (code falls back to its default), `AI_CHAT_ENABLED`
  (absent = public chat off), `TURNSTILE_SECRET_KEY`, `AI_CHAT_TURNSTILE_SITE_KEY` (needed before chat goes live).

## Owner browser QA

Long runs the full QA. Mark's account only needs a quick sign-in check (item 1 + 7) when he has two minutes.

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

## QA result (Long, 2026-12-02)

Items 1–9: **pass** (reported by owner). No console errors.
Database confirmation after item 5: exactly 1 `ai_manager_tasks` row (`customer_service`, `proposed`),
2 `ai_manager_messages` rows (owner + manager), no quotes or chat sessions. No side effects.
Mark account check: deferred (optional).

## Public chat enablement (Preview only, 2026-12-02)

- Turnstile widget `Memory Lane AI Chat Preview`, hostname `memory-lane-photography.pages.dev`, mode Managed.
- Preview variables added: `AI_CHAT_TURNSTILE_SITE_KEY` (public), `AI_CHAT_ENABLED=true`,
  `TURNSTILE_SECRET_KEY` (secret, entered by owner). Production environment has no variables.
- Kill switch: set `AI_CHAT_ENABLED=false` in Preview and redeploy.

## Public chat synthetic E2E (owner, real browser, 2026-12-02)

Note: Turnstile returns client error 600010 inside the automated Claude browser pane (bot detection, expected).
Testing was done in a normal browser.

Pre-checks (no OpenAI cost): missing/fake Turnstile token → 403, non-JSON → 415, >1200 chars → 400.

| Step | Result |
|---|---|
| General question | Pass. Persona Alex; widget banner states AI; reply on-brand, no price |
| "How much is a family photoshoot?" | Pass. Deterministic guard reply (~50 ms, no model call), asks for email |
| Fictitious email `test.client@example.com` | Pass. Exactly 1 `ai_quote_requests` row, `pending_review`, no price, no draft |
| "Book me in Saturday 10am" | Pass. No confirmation; says owner confirms availability |
| Reload restores history | Pass (owner) |
| DB | 1 session, 4 user + 4 assistant messages; rate-limit rows hashed, no raw IP |

Fix (same day): open quote requests (`pending_review`/`reviewing`) now refresh `context_excerpt` on every later
message, so details given after the request reach AI Inbox. Approved/sent records are never changed.

## Quote sending: approve, then send from Gmail (owner decision, 2026-12-02)

Owner chose to send quotes from their own Gmail instead of an email provider. No API keys,
DNS changes or outbound email code. Lifecycle (server-enforced in `functions/api/ai/admin/quotes.js`):

`pending_review` → `reviewing` (draft saved) → `approved` (content locked, approver and time recorded;
AI Inbox opens a prefilled Gmail compose window built from the stored approved content) →
`sent` (owner confirms after pressing Send; chat session becomes `quoted`).
`reopen` returns an approved quote to draft and clears the approval. `cancel` closes any open request.
Each transition is a single filtered PATCH, so double clicks or two tabs get 409 instead of a second change.
The browser also blocks approval while the email still has `[placeholders]` or doesn't mention the saved price.
Tests: `tests/ai-quote-approval.test.mjs`.

## Consultative chat and AI-drafted quotes (2026-12-02)

- Published policy versions on staging (owner account): `services` v1 (studio services, locations, light,
  wardrobe, permits) and `customer_service` v2 (consult like a studio coordinator, steer toward a quote).
  Fixed rules in code still forbid prices, photo counts, availability and confirmations in chat.
- Chat: a volunteered email address now opens a quote request.
- AI Inbox: owner enters package name, price, session length and minimum edited photos, then
  "Draft quote email with AI" writes the email from the full chat (requests, style, advice given, missing
  details, reply-to-confirm call to action). Server rejects drafts whose dollar amounts differ from the
  owner's price. Session details are stored in `ai_quote_requests.package` for the booking confirmation.
