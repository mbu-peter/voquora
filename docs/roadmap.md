# Voquora delivery roadmap

Status as of 18 December 2026. This is the working plan for getting from the current
prototype to a commercial launch. It is intentionally ordered by risk and dependency,
not by how easy each item is to demo.

## Where the product is today

Already working in the product:

- Authentication, workspaces and projects.
- A feedback-form studio with templates, a form builder, hosted public forms, a
  responses inbox, search, consent flags and CSV export.
- Campaign briefs and basic channel metrics.
- An insights dashboard covering form funnel, happiness, response sources, devices
  and response-time heatmap.
- The overview dashboard with recent responses, recurring topics, complaints and a
  channel scoreboard.
- A content studio that turns consented responses into quote graphics and checks
  that quotes stay verbatim.
- Website properties, first-party website analytics, a lead inbox with statuses and
  CSV export, and a no-code lead-capture widget.

Not built yet (some are marked "Soon" in the navigation):

- On-site feedback and testimonial widgets beyond the current lead-capture widget.
- Customers, workspace settings and team management.
- Social media monitoring and reputation management.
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
- Started the social/reputation phase with a live Bluesky public-search adapter, a
  unified mentions and reviews inbox, manual review capture, duplicate-safe sync,
  sentiment/topic hints, triage statuses and dashboard filters. See
  [social-reputation.md](social-reputation.md) for what is still required.
- Expanded website analytics with device, country/city (from edge headers),
  bounce rate, pages per session, lead status/source/campaign breakdowns and
  daily lead counts; see [business-analytics.md](business-analytics.md).
- Added in-app notifications for new leads, new survey/feedback responses and new
  negative mentions, with a header bell, unread count and mark-all-read.
- Added a provider-agnostic AI insights slice: xAI Grok now and OpenAI later via
  one OpenAI-compatible adapter, `POST /api/v1/ai/insights`, evidence-id
  validation, PII redaction and an analytics dashboard panel.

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

Status (18 December 2026): the foundation is in place and usable with manual sync:
Bluesky public search, manual mention/review entry, a unified triage inbox and
rules-based sentiment. The items below are the remaining work for a complete
always-on reputation product.

- Build provider connections with official APIs and granted scopes. Start the app
  review/business-verification process early; it has external lead time.
- Store provider tokens encrypted at rest and refresh them in a background worker.
- Add a unified mentions/reviews inbox, source labels, sentiment and topic tags,
  alerts and a response workflow.
- Prefer Google Business Profile and Meta (Instagram/Facebook) first; add X and
  LinkedIn according to API access and cost.
- Provide CSV/manual import as a stopgap so reputation reporting has value before
  every integration is approved.

Exit criteria: an owner can connect one approved source, see new mentions/reviews
within the polling window, and assign or reply to them with the workspace's audit
trail.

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

1. Which social sources matter first, and are the business/developer accounts
   available for their API approval?
2. Which AI provider and monthly budget, and may customer content be processed by
   that provider?
3. Is the first paid segment small businesses on self-serve billing, or
   agencies/managed accounts? This affects team roles and reporting priorities.
4. Which jurisdictions are launch markets? This determines consent, retention and
   deletion requirements.
