# Production phase 1: go-live checklist (audited 7–8 Dec 2026)

Scope: Sophie website chat, AI Inbox (quotes), AI Manager, Finance tab, all inside the existing
production admin. NOT in phase 1: Studio HQ 3D view, Ben, automatic quote follow-up emails,
department tasks, calendar availability in chat (Sophie says Ricky confirms dates).

## Audit findings fixed before release
| Area | Finding | Fix |
|---|---|---|
| Server | Every AI endpoint was hard-wired to staging hosts and the staging project | `functions/api/ai/env-guard.js`: preview hosts → staging only; production hosts → production only and only with `AI_ENV=production` (tests: `tests/ai-env-guard.test.mjs`) |
| Finance | Production `bookings.id` is a number, Finance only accepted uuids | numeric ids accepted for website bookings, `finance_payments.source_id` is text with a format check |
| Admin | New AI dashboard hides gallery, blog, hero and free portrait tools | production keeps the existing admin; Finance added as a tab, AI Inbox and AI Manager tabs already there |
| Database (existing) | Any signed-in account could delete bookings and edit free portrait events | policies tightened to `is_admin()` in `phase1-schema.sql` |
| Database | No AI tables in production | `phase1-schema.sql` (all backend-only, RLS on, no anon/authenticated access) + `phase1-policies.sql` |

## Steps
1. Supabase production `dwqnbzugacobmmjbcswr`: run `phase1-schema.sql`, then `phase1-policies.sql`.
   Check: 15 AI tables, RLS on, `get_advisors` security shows nothing new.
2. Cloudflare Pages → Settings → Variables → **Production** (Ricky pastes secrets himself):
   - `AI_ENV` = `production`
   - `AI_CHAT_ENABLED` = `true`
   - `AI_MANAGER_ENABLED` = `true` (AI Manager replies; missed in the first release, added 8 Dec)
   - `AI_CHAT_MODEL` / `AI_MANAGER_MODEL` = same as Preview if Preview sets them (leave unset: code default `gpt-6-luna`; gpt-4.1-mini shuts down 14 Jan 2027)
   - `SUPABASE_URL` = `https://dwqnbzugacobmmjbcswr.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY` = production publishable (anon) key
   - `SUPABASE_SECRET_KEY` = production secret key (encrypt)
   - `OPENAI_API_KEY` = same key as Preview (encrypt)
   - `AI_CHAT_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` = same widget as Preview (secret encrypted)
3. Cloudflare Turnstile → the widget → Hostnames: add `memorylaneadelaide.com`, `www.memorylaneadelaide.com`.
4. Merge `feature/ai-live-chat` into `main` (Cloudflare deploys Production automatically).
5. Smoke test on https://memorylaneadelaide.com:
   - home, about, free portrait pages load; booking form still submits
   - chat answers in Vietnamese and English, refuses prices, asks for email
   - /admin: Bookings, Posts, Gallery, Hero, Free Portrait tabs unchanged; AI Inbox shows the test
     quote; Finance loads; AI Manager replies
6. Delete the smoke-test chat/quote rows afterwards.

## Rollback
- Fast: set `AI_CHAT_ENABLED=false` (chat off) or delete `AI_ENV` (all AI endpoints off) and redeploy.
- Full: Cloudflare Pages → Deployments → previous production deployment → "Rollback".
- Database changes are additive; the policy tightening only removes access from non-admin accounts.

## After launch
- Booking references: staging and production count separately. Before production issues its first
  reference, set production `last_manual_booking_reference` to the highest reference already used
  anywhere (staging may issue ML-2026-1631 to Vivienne).
- Privacy: chat messages are stored in Supabase and processed by OpenAI. Add one line to the
  website privacy notice; retention (e.g. delete chats older than 12 months) to be decided.
- Scheduled tasks still point at staging. Phase 2 moves follow-up, Ben and calendar sync to production.
