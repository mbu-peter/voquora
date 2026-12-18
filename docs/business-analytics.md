# Business analytics, AI insights and notifications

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
- **New negative mention** — one summary notification per Bluesky sync that adds
  one or more negative mentions, plus one for a negative manual mention.

API:

- `GET /api/v1/notifications` — latest items and `unread_count`; optional
  `unread_only=true`.
- `POST /api/v1/notifications/{id}/read` — mark one as read.
- `POST /api/v1/notifications/read-all` — mark all read.

This is in-app only. Email, push and digests are not built yet; nor are
per-user preferences. Every workspace member sees the same workspace
notifications.

## AI insights (Grok now, OpenAI later)

Configure the server environment (never put keys in the frontend):

```dotenv
LLM_PROVIDER=grok          # grok/xai or openai
LLM_API_KEY=...
LLM_MODEL=...              # choose a current model available to your account
LLM_BASE_URL=              # optional override
```

The adapter is OpenAI-compatible `POST {base}/chat/completions`:

- Grok/xAI default base: `https://api.x.ai/v1`
- OpenAI default base: `https://api.openai.com/v1`

Changing provider is an environment change; no application code changes.

### Endpoints

- `GET /api/v1/ai/status` — `{configured, provider, model}`.
- `POST /api/v1/ai/insights?days=30` — gathers up to 60 recent written feedback
  answers, survey answers and reputation mentions; redacts emails and phone
  numbers; asks the model for a summary, insights and prioritised
  recommendations with evidence ids; returns the validated result plus the
  evidence excerpts. Every cited id must be one of the supplied signals.

The analytics dashboard has an **AI insights & recommendations** panel that
shows the provider state, supports generation, and displays evidence chips for
each insight/recommendation. It only sends customer content when a workspace
member presses the button.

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
