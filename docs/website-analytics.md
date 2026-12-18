# Voquora website analytics and lead capture

Voquora's first-party website analytics is the shared measurement layer for the website widgets, campaign attribution and business reporting. Website visits and leads are stored separately from the existing internal activity log.

## Workspace API

- `GET /api/v1/websites` — list websites registered to the active workspace.
- `POST /api/v1/websites` — register a website and issue its public tracking key.
- `PATCH /api/v1/websites/{website_id}/status?is_active=false` — pause or resume collection.
- `GET /api/v1/website-analytics?days=30` — aggregated activity for 7, 30 or 90 days.
- `GET /api/v1/leads` — list recent leads; optionally filter with `?status=new`.
- `PATCH /api/v1/leads/{lead_id}/status` — update a lead to new, contacted, qualified, converted or archived.
- `POST /api/v1/public/website-events/{tracking_key}` — receive a browser event.
- `POST /api/v1/public/websites/{tracking_key}/leads` — receive an enquiry from a website lead form.

Website management and lead management endpoints require an authenticated workspace. Creating websites and changing lead status requires an owner, admin or manager role.

`GET /api/v1/websites` also returns workspace-scoped `events_count` and `last_event_at` for each website (all-time stored analytics events). The website setup page shows "receiving real data" only when events have actually arrived, and otherwise shows "no events received yet" with checks for installation and analytics consent. Events are only sent after analytics consent, so this status is not a fake test ping and never creates synthetic events.

## Event contract

Accepted event names:

- `page_view`
- `widget_impression`
- `widget_interaction`
- `feedback_started`
- `feedback_submitted`
- `testimonial_clicked`
- `lead_submitted`
- `conversion`

Events include page path and title, referring website domain, a random first-party session identifier, device class and first-touch UTM campaign fields. The tracker preserves first-touch campaign attribution for the tab session as visitors move between pages. Query strings and fragments are stripped from page and referrer URLs before storage. SPA history navigation is tracked as page views too.

## Lead capture

A lead includes name, email, optional phone and message, source page, referrer and campaign attribution (`utm_source`, `utm_medium`, `utm_campaign`, `utm_content`). It also stores coarse `country`, `region` and `city` from trusted edge headers when the site runs behind Vercel, Cloudflare or CloudFront; no raw IP address is stored. The public endpoint requires explicit contact permission. Voquora records that permission and the time it was recorded. Contact permission is not marketing subscription permission. Lead locations are shown in the leads inbox, CSV export and `/insights` growth location card.

Campaign landing page CTA buttons append `utm_source`, `utm_medium`, `utm_campaign` and `utm_content` (the campaign link token) to the destination URL. The browser tracker forwards `utm_content` with lead form submissions (falling back to the current page URL parameters when analytics consent is not active), so leads from a campaign link can be attributed back to that channel in the live scoreboard.

Lead status is managed separately from the original enquiry. The lead inbox supports searching, filtering, direct email/phone follow-up and CSV export.

## Browser tracker

The browser script is served from `apps/web/public/voquora.js`. The website setup page creates an installation snippet for each registered website. The script can load on the website regardless of analytics consent; it displays lead forms independently and only creates analytics sessions or sends analytics events after the consent manager grants analytics consent.

The tracker sends small `text/plain` JSON beacons so cross-origin browser requests do not require a CORS preflight. The public tracking key identifies a website property; it is not an account credential.

## Privacy and operational safeguards

- Do not collect raw IP addresses, fingerprinting signals, form field contents or names/emails through the analytics event endpoint.
- Use a random first-party session identifier, not a cross-site identity.
- Store page paths without query strings or fragments; do not put personal data into page paths or UTM tags.
- Keep lead contact details in the dedicated lead record, not analytics event metadata.
- Respect consent before loading analytics or creating a session identifier.
- Domain ownership verification, ingestion rate limiting, spam protection and configurable retention must be completed before public production rollout.

## Next steps

1. Build the visual widget builder and installable feedback, testimonial, satisfaction and lead widgets.
2. Connect widget submissions to feedback records, leads and campaign attribution.
3. Add domain verification, rate limiting, spam protection and retention controls.
4. Expand social campaign publishing and provider-specific performance analytics beyond the current Connect, publish and engagement-ingestion flow.


## No-code lead capture widgets

Workspace owners, admins and managers can create lead capture widgets from the dashboard at `/widgets`. Each widget belongs to a registered website property and is saved inactive until it is published.

The builder supports a heading, short description, submit-button label, brand colour and screen position. A public configuration endpoint returns only active widget settings for the registered website origin:

- `GET /api/v1/websites/{website_id}/widgets` — list widgets in the current workspace.
- `POST /api/v1/websites/{website_id}/widgets` — create an inactive lead capture widget.
- `PATCH /api/v1/website-widgets/{widget_id}` — update settings or publish/pause a widget.
- `GET /api/v1/public/websites/{tracking_key}/widgets` — public, origin-checked widget configuration.

The existing website script fetches active widget configuration independently of analytics consent, so the lead form remains available to visitors who decline analytics cookies. Analytics events and session attribution are disabled unless the consent manager sets `window.voquoraConsent = true`. On consent changes, dispatch `voquora:consent-granted` or `voquora:consent-revoked` on `window`. The form renders inside a Shadow DOM to reduce conflicts with the host website's CSS. Form submissions use the existing public lead endpoint, include the widget ID, and require separate permission to be contacted about the enquiry. The lead record retains the widget ID so performance can later be compared by form.

Creating a lead does not create an analytics session or event. The lead is stored from the contact-permission record alone. When analytics consent is active, the tracker reuses its existing session to send `lead_submitted` after a successful submission; otherwise no analytics event is sent.

The embed uses native browser APIs and the existing API validation rather than adding a large client-side dependency. A hidden honeypot field is included as a basic spam deterrent. It is not a replacement for production rate limiting or bot verification.

### Production readiness

Before enabling public traffic at scale, add shared rate limiting (for example, Redis/Valkey with a managed or self-hosted deployment), optional Cloudflare Turnstile verification, domain ownership verification, monitoring and configurable data-retention/deletion controls. A process-local limiter is not sufficient for multiple API workers. Keep analytics consent separate from permission to respond to an enquiry, and do not treat either as marketing opt-in.

The widget currently supports lead capture only. Feedback, testimonial and satisfaction forms should reuse the same property, widget settings, delivery and analytics foundation rather than introduce separate embed scripts.
