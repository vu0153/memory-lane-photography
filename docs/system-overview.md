# Memory Lane AI system: overview (6 Dec 2026)

Diagrams (FigJam, Ricky's Figma drafts): Architecture, Customer to Booking Flow, Quote Status
Lifecycle, Data Model. This file is the written companion. Everything here runs on **staging / Preview**
only; Production (`main`, memorylaneadelaide.com, Supabase `dwqnbzugacobmmjbcswr`) is untouched.

## 1. Building blocks

| Layer | What | Where |
|---|---|---|
| Public site + AI Chat | Chat widget, Turnstile challenge, same-browser history | `index.html`, `js/ai-chat.js`, `css/ai-chat.css` |
| Admin Dashboard | Owner profile, Studio HQ (3D office), AI Manager, Policies, AI Inbox | `admin.html`, `js/ai-dashboard.js`, `js/ai-manager.js`, `js/ai-inbox.js` |
| Studio HQ | Three.js isometric office: one room per department, cartoon head reports on click, Atlas (Manager) shows change requests to approve | `js/ai-office3d.js`, `css/ai-office3d.css`, `js/vendor/three-0.170.0.module.min.js` |
| Hosting / backend | Cloudflare Pages + Pages Functions, branch Preview `feature-ai-live-chat` | `functions/api/ai/**` |
| Chat API | Turnstile, rate limit (24/h per hashed IP), policies, OpenAI, quote request creation | `functions/api/ai/chat.js` |
| Admin APIs | JWT + allowlist; Manager (proposals + change requests), overview, reports, quotes (draft, AI draft, approve, sent, cancel) | `functions/api/ai/admin/*.js` |
| Database | Supabase staging `livorstsjtixdgksuzou`, RLS on, backend-only access | `docs/sql/*.sql` |
| Quote follow-up task | Scheduled Claude task hourly, 8am to 9pm Adelaide: reads customer replies, sends booking confirmation + PDF, win-back or clarifying emails, adds calendar hold | `docs/quote-followup-runbook.md`, `tools/booking-confirmation/` |
| Finance (Felix) | Finance & Reports view: received, owing, quotes waiting, alerts, balances per job, payment ledger, plus the original revenue dashboard (stats, 3 charts, filters, status, notes, price, delete, PDF export) with AI quotes merged in | `js/ai-finance.js`, `functions/api/ai/admin/finance.js`, `css/ai-finance.css` |
| Booking dept (Ben) | Scheduled task 7:47 and 17:47 Adelaide: read-only check of upcoming bookings, calendar clashes, missing details; writes `ai_department_reports` | `docs/booking-department-runbook.md` |
| Change request builder | Scheduled task every 2 hours (:21, 9am to 9pm): builds owner-approved `ai_change_requests` on `feature/ai-live-chat` only, runs tests, pushes | `docs/change-request-executor-runbook.md` |
| External | OpenAI Responses API (`store:false`), Cloudflare Turnstile, Supabase Auth, Gmail (drafts only) | |

## 2. End-to-end flow

1. Customer chats. Turnstile and the rate limit run before any paid model call.
2. AI consults (occasion, date, location, style, advice) using owner policies `services`, `customer_service`, `booking`, `brand_voice`. It never states prices, photo counts, availability or confirmations.
3. Customer gives an email or asks for a price: one `ai_quote_requests` row, `pending_review`. Later messages keep refreshing its context.
4. AI Inbox: Ricky enters package name, price, length, minimum photos, then "Draft quote email with AI". The server rejects drafts with any other dollar amount.
5. Ricky edits, saves, approves (content locked, approver recorded). Gmail compose opens; Ricky presses Send, then "I've sent it" (`sent`).
6. Follow-up task (automatic, owner decision 6 Dec 2026): accept, with date, time and location known and the calendar free, sends the Booking Confirmation with PDF, adds a calendar hold (`booked`). Decline gets a win-back email, unclear gets a clarifying question (`negotiating`). Price requests, complaints and anything risky go to Ricky (`needs_owner`). Price and package never change automatically.
7. Ricky gets a push notification for every email sent and every hand-over.

## 3. Data (Supabase staging)

| Table | Holds | Personal data |
|---|---|---|
| `admin_users`, `ai_admin_profiles` | Owner allowlist, name, locale, portrait | Owners only |
| `ai_agent_registry` | Manager + 5 departments, `preview`/`planned` | No |
| `ai_policy_versions` | Versioned owner policies, one active per key | No |
| `ai_manager_messages`, `ai_manager_tasks` | Owner chat with Manager, proposed tasks | Owner text |
| `ai_chat_sessions`, `ai_chat_messages` | Customer chats; token stored only as SHA-256 | **Yes** |
| `ai_quote_requests` | Email, context, draft, price, `package`, booking reference | **Yes** |
| `ai_chat_rate_limits` | Salted IP hash buckets | Hashed only |
| `bookings` | Website enquiry form (staging copy of the Production table; `[TEST]` rows are sample data) | **Yes** |
| `finance_payments` | Money received per job (deposit, balance, full, refund), backend-only | No |
| `ai_studio_settings` | `last_manual_booking_reference` | No |
| `ai_quote_events` | Follow-up actions per quote (email sent, hand-over) | Email ids only |
| `ai_department_reports` | Daily department reports (Ben), English + Vietnamese summary | No |
| `ai_change_requests` | Architecture changes: proposed by Atlas or requested by Ricky, approve/reject, built status | No |

RPCs (backend only): `ai_chat_claim_rate_limit`, `ai_publish_policy`, `ai_allocate_booking_reference`.

## 4. What is real vs planned

| Area | State |
|---|---|
| Dashboard, Studio HQ, Manager proposals, Customer Service chat, AI Inbox, quote follow-up, Booking dept reports, Finance | Working on Preview / staging |
| Studio Operations, Marketing agents | Planned only (registry rows, no workers; shown dozing in Studio HQ) |
| Production release | Not started; PR #1 is Draft |

## 5. Open items before going live

1. Retention and privacy notice for chat data (proposed: keep 12 months).
2. Before release: delete the `[TEST]` rows in staging `bookings`/`finance_payments`; create `finance_payments` in Production (Production already has `bookings`). Production database tables, Turnstile hostname for memorylaneadelaide.com, OpenAI spend cap, release and rollback plan.
3. End-to-end test of quote reply to booking draft with a real second inbox.
4. Decide whether manual Gmail quotes (outside AI Inbox) should also get booking drafts.


## 6. Change requests (how Atlas changes the system)

1. Atlas proposes (max 2 per Manager reply) or Ricky types a request in Atlas's drawer.
2. Ricky approves or rejects in Studio HQ. Owner-typed requests are approved on creation.
3. The builder task picks up `approved` rows, works on `feature/ai-live-chat` only, runs tests, pushes, marks the row `built` or `failed`, and sends Ricky a push notification. It never touches Production, `main`, prices, or secrets.

## 7. How the departments work together (7 Dec 2026 audit)

- One shared picture: website-form enquiries (`bookings`) and AI chat quotes are counted together by
  Sophie (Customer Service), Ben (Booking) and Felix (Finance); Felix's payments show as "deposit received /
  no deposit yet" next to Ben's upcoming sessions.
- Atlas gets a live briefing from every department (reports, alerts, upcoming sessions, task results) on
  each message, so he answers from real data.
- Atlas proposes a task → Ricky approves it in AI Manager → the builder scheduled task carries it out as
  that department (`docs/department-task-runbook.md`: read data, Gmail drafts only, no sending) → the result
  shows in AI Manager, in the department's Studio HQ drawer, and in Atlas's next briefing.
- System changes go through change requests (`docs/change-request-executor-runbook.md`).

## 8. Phase 2 (8 Dec 2026): automations run on production

The live website is the source of truth. Scheduled tasks now read and write Supabase production
`dwqnbzugacobmmjbcswr`: quote follow-up (hourly, sends the emails Ricky authorised), calendar busy-time
sync (to production and staging), Ben (twice daily), department tasks and the new-quote alert.
Staging `livorstsjtixdgksuzou` is test data only (Preview); nothing emails customers from it.
Code changes still go to `feature/ai-live-chat` first and reach production only when Ricky merges.
