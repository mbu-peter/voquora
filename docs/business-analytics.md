# Business analytics, AI insights and notifications

## Live scoreboard, next actions and business profile

The overview dashboard (`GET /api/v1/overview` and `/`) is computed only from
stored workspace activity — there are no hand-typed platform numbers and no seeded
demo data.

**Live channel scoreboard.** Every campaign share link gets first-party results
computed by `app/services/campaign_metrics.py`:

- `visits` — real landing page visits on the tracked `/c/{token}` link
- `cta_clicks`, `form_views`, `form_starts` — tracked `Event` records for the link
- `responses` — form submissions attributed to the link (`FeedbackSubmission.link_id`)
- `leads` — website leads whose `utm_content` matches the link token

The campaign landing page appends `utm_source` (channel), `utm_medium=campaign`,
`utm_campaign` (campaign name) and `utm_content` (link token) to its CTA
destination URL. The browser tracker forwards `utm_content` with lead widget
submissions, and the public lead endpoint stores it on `leads.utm_content`. Form
links pass `?ref={token}` so form submissions stay attributed to the link.

`GET /api/v1/overview` returns per-channel aggregates (`visits`, `cta_clicks`,
`form_views`, `form_starts`, `responses`, `leads`, `response_rate`, `campaigns`),
campaign totals, lead pipeline counts and recent leads, reputation sentiment and
latest mention, website traffic summary, audience sources/devices/countries, the
business profile and prioritised `actions`. Campaign detail responses
(`GET /api/v1/campaigns`) also return the live per-link stats, the selected
connected accounts with their publication status and post link, per-post
engagement metrics, and the comments/mentions/reviews collected from those
selected channels.

The old manual `PUT /api/v1/campaigns/{id}/channels/{channel}/metrics` endpoint
was removed. The legacy `campaign_links.metrics` column remains in the schema but
is ignored and no longer returned.

**Next best actions.** `actions` is deterministic and explainable: each item is
computed from real workspace data (new leads waiting for follow-up, unreviewed
negative mentions, recurring complaint words, weak campaign click-through, survey
drop-off, high website bounce rate, strongest channel, top traffic source, and
setup steps that are still missing). No action is generated without matching
workspace evidence.

**Business profile and brand voice.** `GET/PUT /api/v1/workspace/profile` reads
and updates the workspace's `business_description`, `industry`, `target_audience`,
`offerings`, `website` and brand voice (`tone` → `brand_tone`, `keywords` →
`brand_keywords`, `avoid` → `brand_avoid`) on `workspace_settings`. Owners, admins
and managers can edit it at `/settings`; any member can read it. The overview
shows profile completeness, new campaigns default their `audience` from
`target_audience` when left blank, and AI copy/insights include the profile and
brand voice as context (never as customer evidence).

**AI campaign copy.** Campaign creation now writes channel-specific copy with the
configured LLM provider instead of only reusing hardcoded templates. The prompt
includes the campaign brief, business profile, brand tone/keywords/avoid list and
per-channel guides (for example `Subject:` format for email, short direct copy for
X/SMS and hashtags for Instagram), and requires the `{link}` placeholder for
tracked links. Owners can preview/edit per-channel drafts before creating a
campaign via `POST /api/v1/campaigns/generate-copy` (or the **Generate copy**
button in the campaign wizard) and can regenerate one channel from campaign
detail before saving. User-edited `materials` sent to `POST /api/v1/campaigns`
are kept; only missing channels are generated. If AI is unconfigured or fails,
campaign creation falls back to the built-in templates so publishing is never
blocked, while the preview endpoint returns a clear error.

**AI insights on the overview.** The same `AiInsightsPanel` used on `/analytics`
now also appears on the overview, so written feedback and reputation mentions can
be turned into cited customer findings and practical business-improvement
directions from the home dashboard — not campaign ideas.

**Growth insights page (`/insights`).** `GET /api/v1/insights?days=30` powers a
business-growth view for the selected period. It keeps the visits-vs-replies
series, source/device/reply-time breakdowns and customer rating moods, and adds:

- `leads`, `previous_leads`, `leads_waiting` — leads captured this period, the
  previous period and those still marked `new`.
- `lead_locations` and `leads_with_location` — coarse city/country counts from
  the leads captured this period. Public lead submission stores `country`,
  `region` and `city` from trusted edge headers (`CF-IP*`, `X-Vercel-IP-*`,
  `CloudFront-Viewer-*`), never raw IP addresses.
- `visitor_locations` and `website_sessions` — fallback location breakdown from
  website `page_view` events when no leads have a captured location yet.
- `worth_looking_into` — deterministic, plain-language directions computed only
  from real workspace data: new leads waiting for follow-up, unreviewed or total
  negative mentions, recurring words in unhappy feedback, low ratings, website
  visits not converting to leads, and a location concentration opportunity.
  Each item links to the relevant page.
- `mentions`, `negative_mentions`, `ratings` — context counts behind the metric
  cards and actions.

The page replaces the old abstract form-funnel scores ("Happiness",
"Follow-through", "Share-worthy", opened-to-sent and form-completion rankings)
with New leads, Customer replies and Customer satisfaction cards, a **Worth
looking into** list, **Locations where you get the most leads**, clearer device
labels (Phones, Computers, Tablets) and the full AI business-improvement panel.
The `/leads` inbox and CSV export also include the captured location.

## Expanded analytics

`GET /api/v1/website-analytics?days=30` now returns, in addition to visits,
sessions, leads, conversions and content/source tables:

- `devices` — sessions by device (`desktop`, `mobile`, `tablet`, `unknown`)
- `countries`, `cities` — coarse visitor location by session
- `bounce_rate` — percentage of viewed sessions with only one page view
- `pages_per_session` — page views divided by sessions
- `lead_statuses` — leads in the period by current CRM status
- `lead_sources` — leads grouped by first-touch UTM source
- `top_campaigns` — leads grouped by UTM campaign
- `daily[].leads` — leads per day alongside page views

The website performance dashboard (`/analytics`) renders these as device,
location, lead-pipeline and lead-source cards, plus the AI panel below.

### How location is collected

Voquora does **not** store raw IP addresses. Location is read from headers added
by an edge/CDN in front of the API:

- Country: `CF-IPCountry`, `X-Vercel-IP-Country`, or `CloudFront-Viewer-Country`
- Region: `X-Vercel-IP-Country-Region` or `CloudFront-Viewer-Country-Region`
- City: `X-Vercel-IP-City` or `CF-IPCity`

Header values are decoded, length-limited and character-checked before storage.
Behind none of these edges the values stay empty and the dashboard shows
`Unknown`. A direct client cannot be trusted to send its own location; do not
accept these headers from untrusted proxies. Local development does not have
location data.

## Notifications

An in-app notification bell now appears in the app header and polls every 45
seconds. Notifications are workspace-scoped and stored in `notifications`.

Triggers added in this slice:

- **New lead** — created from the public website lead endpoint; links to `/leads`.
- **New response** — created from a public form/survey submission when it is
  stored; links to `/responses`. Spam/honeypot submissions do not notify.
- **New negative mention** — one summary notification per connected-account sync
  that adds one or more negative mentions, linking to the negative mentions view.

API:

- `GET /api/v1/notifications` — latest items and `unread_count`; optional
  `unread_only=true`.
- `POST /api/v1/notifications/{id}/read` — mark one as read.
- `POST /api/v1/notifications/read-all` — mark all read.

This is in-app only. Email, push and digests are not built yet; nor are
per-user preferences. Every workspace member sees the same workspace
notifications.

## AI insights (Groq, xAI Grok or OpenAI)

Configure the server environment (never put keys in the frontend):

```dotenv
LLM_PROVIDER=groq          # groq, grok/xai or openai
LLM_API_KEY=...
LLM_MODEL=...              # choose a current model available to your account
LLM_BASE_URL=              # optional override
```

For a free-tier start, create a key at `https://console.groq.com/keys` and set
`LLM_PROVIDER=groq` with a current model from the Groq model list (for example
`llama-3.3-70b-versatile`). Groq's free tier has requests-per-minute and
tokens-per-minute limits; a rate-limited request returns a clear "wait a moment"
message so users can retry.

The adapter is OpenAI-compatible `POST {base}/chat/completions`:

- Groq default base: `https://api.groq.com/openai/v1`
- Grok/xAI default base: `https://api.x.ai/v1`
- OpenAI default base: `https://api.openai.com/v1`

Changing provider is an environment change; no application code changes.

### Endpoints

- `GET /api/v1/ai/status` — `{configured, provider, model}`.
- `POST /api/v1/ai/insights?days=30` — gathers up to 60 recent written feedback
  answers, survey answers and reputation mentions; redacts emails and phone
  numbers; computes deterministic statistics (total signals, positive/neutral/
  negative counts and percentages, source counts, and recurring words in negative
  and positive feedback); asks the model for a summary, customer findings and
  prioritised business-improvement recommendations with evidence ids. It returns
  the validated result, the statistics and evidence excerpts. Every insight and
  recommendation must cite a supplied signal id or it is dropped. Campaign
  performance is deliberately not included as context: the model is instructed
  to advise on product, service, staff, pricing, communication or operations and
  not to write marketing copy or campaign ideas.
- `POST /api/v1/campaigns/generate-copy` — generates per-channel campaign copy
  from a brief + the workspace business profile/brand voice; returns `materials`,
  `provider`, `model` and `source`. Returns 503 when AI is not configured and 502
  when the provider fails. Campaign creation uses the same service automatically
  for channels without supplied `materials`, then appends tracked `{link}` URLs
  at render/publish time.

The analytics and overview dashboards have an **AI insights & recommendations**
panel that shows the provider state, supports generation, displays sentiment
statistics and theme chips, and shows evidence chips for each insight and
recommendation. It only sends customer content when a workspace member presses
the button. The redacted business profile and brand voice shape how the advice is
worded, but are never cited as customer evidence. The panel is shown even before
the first website visit, so a workspace that only has form responses or
reputation mentions can still generate insights; with no signals in the period
it returns a clear "nothing to analyze yet" message instead of calling the
provider.

### Current limits

- Deterministic website analytics still work without AI.
- Generation is request-time, not a scheduled background job; there is no
  caching, quota accounting or per-workspace budget yet. Add those and a retry
  policy before high-volume use.
- Prompts use redaction, not full anonymisation; free-form text can still contain
  personal data. Use a provider/data setting appropriate to your obligations
  (for example xAI/OpenAI paid data controls or an approved provider). Review
  the provider terms before sending real customer data.
- No human-approval workflow for AI output beyond the UI's "verify before
  acting" note; recommendations are not yet converted into Management Actions.
