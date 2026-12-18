# Voquora delivery roadmap

Status as of 18 December 2026. This is the working plan for getting from the current
prototype to a commercial launch. It is intentionally ordered by risk and dependency,
not by how easy each item is to demo.

## Where the product is today

Already working in the product:

- Authentication, workspaces and projects.
- A feedback-form studio with templates, a form builder, hosted public forms, a
  responses inbox, search, consent flags and CSV export.
- Campaign briefs with tracked share links and a live first-party channel
  scoreboard (visits, CTA clicks, form starts, responses and UTM-tagged leads).
- An insights dashboard covering form funnel, happiness, response sources, devices
  and response-time heatmap.
- The overview dashboard with prioritised next actions, lead pipeline, reputation
  summary, audience traffic, recent responses, recurring topics, complaints and the
  live channel scoreboard.
- Workspace settings with a business profile (description, industry, audience,
  offerings, website) and brand voice (tone, keywords, phrases to avoid) used by
  AI campaign copy and AI insights.
- AI-written, channel-specific campaign copy with editable previews, per-channel
  regeneration, user-edited copy preservation and template fallback when the LLM
  provider is unavailable.
- A content studio that turns consented responses into quote graphics and checks
  that quotes stay verbatim.
- Website properties, first-party website analytics, a lead inbox with statuses and
  CSV export, and a no-code lead-capture widget.
- Automatic reputation monitoring through OAuth-connected Facebook Pages,
  Instagram Business accounts, X accounts, LinkedIn organization pages and
  Google Business Profile locations, with encrypted tokens, scheduled background
  sync, negative-mention alerts, campaign attribution and provider-agnostic AI
  insights (Groq/xAI/OpenAI).

Not built yet (some are marked "Soon" in the navigation):

- On-site feedback and testimonial widgets beyond the current lead-capture widget.
- Customers and team management.
- Provider replies to reviews/comments and email/push alert delivery.
- Ask Voquora, Management Actions, and AI-assisted Content Studio.
- Commercial-launch infrastructure and controls.

## What was completed on 18 December 2026

- Merged PR #1 (website analytics and lead management foundation).
- Merged PR #2 (no-code lead capture widget) through its stacked base branch.
- Fixed the issues found during the merge review: consent-safe analytics, malformed
  UTM hardening, explicit-null validation, public CORS errors, UTC timestamps,
  stale-response guards in the dashboard, widget stacking, duplicate script guards,
  UTM length limits and CSV formula protection.
- Verified API tests (38 passed), SQLite migrations upgrade/downgrade, ESLint,
  TypeScript, embed-script syntax and the Next.js production build.
- GitHub CI is green on `main` commit `afd3134` and on PR #2's final head `4140ca5`.
- Replaced manual/imported reputation data and Bluesky search with official OAuth
  connections for Facebook, Instagram, X, LinkedIn and Google Business Profile,
  encrypted token storage, automatic refresh/reconnect handling, a scheduled
  in-process sync/publish/metrics worker, immediate negative-mention alerts,
  client-facing Connect-only account flow, campaign channel selection that
  publishes to the chosen connected accounts, and automatic collection of the
  resulting comments, mentions, reviews and post engagement. See
  [social-reputation.md](social-reputation.md) for server configuration and
  limitations.
- Expanded website analytics with device, country/city (from edge headers),
  bounce rate, pages per session, lead status/source/campaign breakdowns and
  daily lead counts; see [business-analytics.md](business-analytics.md).
- Added in-app notifications for new leads, new survey/feedback responses and new
  negative mentions, with a header bell, unread count and mark-all-read.
- Added a provider-agnostic AI insights slice: xAI Grok now and OpenAI later via
  one OpenAI-compatible adapter, `POST /api/v1/ai/insights`, evidence-id
  validation, PII redaction and an analytics dashboard panel. Insights now focus
  on customer sentiment statistics and concrete business-improvement directions
  rather than campaign ideas, with deterministic sentiment/theme stats shown in
  the panel and invalid/uncited findings dropped.
- Replaced hand-typed channel metrics with a live first-party scoreboard computed
  from tracked visits, CTA clicks, form activity, submissions and UTM-tagged
  website leads; added deterministic next-best-actions, a workspace business
  profile (`/settings`) and the AI insights panel on the overview.
- Added publishing-ready surveys/form sharing to all or selected connected
  accounts and share links, plus AI campaign copy using the business profile and
  brand voice with editable per-channel previews and template fallback.
- Redesigned `/insights` around business growth: new leads, customer replies and
  satisfaction metrics, **Worth looking into** action cards computed from real
  leads/feedback/reviews, **Locations where you get the most leads** (lead
  country/city captured from edge headers, with visitor-location fallback), and
  clearer device labels. AI business-improvement insights now also appear on
  this page.

Still required before relying on these features with real traffic:

- Rate limiting on website events, leads and widget configuration.
- Domain ownership verification.
- Retention/deletion controls and a documented privacy notice.
- Real-browser E2E on a separately hosted test domain.

## Delivery order

### Phase 0 — Make the public surface safe (do first)

The website tracker and public lead endpoint are now part of the codebase. Any new
collection widget increases the same attack surface, so close the known gaps before
adding more.

- Shared rate limiting (Redis/Valkey or a database-backed limiter) for public events,
  leads, widget config and form submissions. The current limiter is process-local.
- Domain ownership verification (DNS TXT or meta tag) before a property can publish
  public widgets.
- Optional bot verification (for example Cloudflare Turnstile) and a review of the
  honeypot policy.
- Data-retention defaults, deletion endpoints, and a support-facing data map.
- PostgreSQL test coverage for the migrations; enable SQLite foreign keys for local
  development.
- Structured error monitoring, request logging without PII, uptime checks and backup
  verification.
- Browser E2E covering tracking consent, lead submission and the no-consent path on
  an external test domain.

Exit criteria: a real website can install the script; abuse is rate-limited; the
workspace cannot publish on a domain it has not verified; privacy and retention
behaviour is documented and tested.

### Phase 1 — Complete voice-of-customer collection

- Add `feedback` and `testimonial` widget types to the existing website-widget
  foundation:
  - Feedback: optional rating and a comment; optional contact details with explicit
    permission to follow up.
  - Testimonial: quote, name, role/company, optional rating, and explicit permission
    to publish.
- Route both into the existing responses/consent model so they appear in the inbox,
  insights and Content Studio rather than creating a second silo.
- Add a testimonial library with moderation states, publish-consent evidence and
  withdrawal handling.
- Add a lightweight website "wall of love" testimonial display.
- Show per-widget conversion and response counts.

Exit criteria: a non-technical user can create, style, publish and pause all widget
types, and every collected response has a traceable consent state.

### Phase 2 — Social media monitoring and reputation

Status (18 December 2026): OAuth connections, encrypted token storage, background
sync, Connect-only client flow, campaign channel selection and publishing to
selected connected accounts, post engagement refresh, unified triage inbox,
sentiment/topic analysis and in-app negative alerts are implemented. Manual
entry, CSV import and Bluesky search are removed; reputation and social data
come only from connected accounts. Remaining work for a complete always-on
reputation product:

- Complete each provider's app review/business verification and publishing/write
  scope approval; server-side callback URLs are documented in
  [social-reputation.md](social-reputation.md).
- Add provider replies to comments/reviews, media upload for Instagram, and
  email or push alert delivery.
- Add a durable queue/worker for multi-instance deployments (the current
  scheduler is in-process) with visible run history, retries and backoff.
- Add owner assignment, response SLAs and an audit trail for triage.
- Add consent/retention and delete/export controls for ingested public content.

Exit criteria: an owner can connect an approved source, see new mentions/reviews
within the polling window, reply from Voquora, and retain a workspace audit trail.

### Phase 3 — AI-powered insight and action

Status (18 December 2026): the first grounded insight generator and Grok/OpenAI
adapter are in place behind configuration. Ask Voquora, Management Actions,
Content Studio AI, caching, quotas and cost controls remain.

- **Ask Voquora:** natural-language questions answered only from workspace data,
  with citations back to source responses/reviews, permission checks per workspace,
  prompt-injection defences, usage limits and a cost cap.
- **Management Actions:** turn recurring issues and opportunities into prioritised
  actions with owner, due date, status and a link back to the evidence that created
  them.
- **AI-assisted Content Studio:** drafting and reply suggestions from approved
  material, always with human review. Keep the existing verbatim rule for customer
  quotes.
- Put the model provider behind an interface, make keys optional per workspace, and
  record prompt/model metadata for debugging without leaking customer data.

Exit criteria: every AI answer/action shows its evidence, cannot read another
workspace's data, and can be evaluated against a small golden question set.

Open decision needed: preferred model provider, monthly AI budget, and data
processing terms. Do not send customer content to a provider without that choice.

### Phase 4 — Analytics depth and commercial launch

- Website analytics: funnels, UTM/campaign reporting, CTA/scroll events, bot
  filtering, exports and scheduled reports.
- Customers, workspace settings and team invitations/roles; billing if Voquora is
  sold as a subscription.
- Managed PostgreSQL, Redis/Valkey, object storage, queue/worker, staging and
  production environments, zero-downtime migrations, backups and disaster recovery.
- Audit logs, MFA/SSO options, security review/penetration test, subprocessor list
  and customer data processing agreements.
- Load/soak testing, observability dashboards, alerting, status page, support path
  and launch analytics.

Exit criteria: staging and production are reproducible; a restore has been tested;
the security/privacy checklist is signed off; a pilot customer can complete the core
journey without engineering help.

## Recommended next slice

Start Phase 0 for the public endpoints already merged, then Phase 1. The most
dangerous shortcut would be adding public feedback/testimonial endpoints before
rate limiting and domain verification exist.

First concrete ticket: add a shared, testable rate limiter and domain verification
for website properties, with API tests proving that excess or unverified traffic is
rejected and that tenant isolation still holds.

## Decisions needed from the product owner

1. Which social provider app reviews/developer accounts are ready first, and are
   their production credentials available in the deployment environment?
2. Which AI provider and monthly budget, and may customer content be processed by
   that provider?
3. Is the first paid segment small businesses on self-serve billing, or
   agencies/managed accounts? This affects team roles and reporting priorities.
4. Which jurisdictions are launch markets? This determines consent, retention and
   deletion requirements.
