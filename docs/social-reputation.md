# Social connections, campaign delivery, reputation and automation

Workspace owners connect the social accounts they own with one **Connect**
action per network. Provider credentials, scopes, callback URLs and OAuth
mechanics are server configuration only and are never shown in the client UI.
When creating a campaign, the owner chooses which connected accounts (and other
channels) should receive it. Voquora publishes the campaign material to those
accounts, runs the existing tracked-link and landing-page measurement, and
collects the resulting comments, mentions, reviews and post engagement into the
campaign and the reputation inbox.

There is no manual mention entry, CSV import, demo data or web-scraping search.
Everything shown is real data produced through connected accounts or tracked
workspace activity.

## Client flow

1. **Connect accounts** on `/reputation`. Each network (Facebook & Instagram,
   X, LinkedIn, Google Business Profile) has a simple **Connect** button. The
   client never sees environment variable names, callback URLs or provider
   setup instructions. If a network is not available on the server, the user
   gets a friendly retry message.
2. **Create a campaign** on `/campaigns` and pick the connected accounts under
   "Your connected accounts". The selected accounts are stored in
   `campaign_social_accounts` (many-to-many: a connection can be used in many
   campaigns without being bound to one campaign).
3. **Send the campaign**. Live campaigns publish immediately to the selected
   connected accounts. Scheduled campaigns are sent by the background scheduler
   when their start date arrives. Owners can also use **Send / retry** on the
   campaign, and **Publish again** to re-send after editing the copy.
4. **See real results**. The campaign page shows each channel's publication
   status, link to the published post, provider engagement metrics and the
   sentiment-classified comments/mentions/reviews collected from those
   channels. Published post metrics and mentions refresh automatically in the
   background. AI insights analyse the collected comments, mentions and reviews
   as customer feedback signals; campaign engagement metrics are not sent.

## What works now

- **Connections for four provider families**
  - **Meta (Facebook & Instagram).** One authorization discovers every Facebook
    Page the user manages and the Instagram Business account linked to each
    Page. Facebook publishing creates Page feed posts; Instagram publishing
    creates and publishes a media container when a public image URL is supplied
    on the campaign. Monitoring reads Page post comments, tagged posts,
    recommendations/ratings, Instagram media comments and tagged posts.
  - **X.** OAuth 2.0 Authorization Code with PKCE (S256). Publishing posts a
    tweet (`tweet.write`); monitoring reads mentions from
    `/2/users/:id/mentions` and post metrics from `/2/tweets/:id`.
  - **LinkedIn.** Organization authorization using Community Management scopes.
    Publishing creates an organization `ugcPost`; monitoring reads recent
    organization posts and their comments, plus post social actions.
  - **Google Business Profile.** One authorization discovers every account and
    location the Google user manages. Publishing creates a local post when a
    campaign is assigned to the location; monitoring reads reviews with star
    ratings and reply state.
- **Encrypted token storage.** Access and refresh tokens are stored Fernet
  encrypted (`enc:v1:` prefix). The key comes from `TOKEN_ENCRYPTION_KEY`, or is
  derived from `SECRET_KEY` when that variable is unset. Tokens are never
  returned by the API.
- **Survey and form sharing.** On `/forms`, published forms have a **Share**
  action where owners choose **All platforms** or **Selected platforms**. The
  modal publishes the form link directly to the chosen connected social
  accounts (tracked per account in `form_shares` with status, post URL and
  errors) and offers one-click share links for WhatsApp, Email, SMS, Facebook,
  X, LinkedIn and copy-link. Provider failures are shown per account and can be
  retried without leaving the dialog.
- **Automatic background automation.** The FastAPI lifespan starts an
  in-process scheduler that:
  - syncs every active, healthy connection across all workspaces,
  - publishes scheduled campaigns whose start date has arrived, and
  - refreshes engagement metrics for published campaign posts.

  The cadence is `SOCIAL_SYNC_INTERVAL_MINUTES` (default `15`; set `0` to
  disable). Owners and managers can also trigger syncs and publication manually.
- **Token refresh and reconnect state.** X, LinkedIn and Google tokens are
  refreshed shortly before expiry when a refresh token is available. Expired or
  revoked credentials mark the connection `needs_reconnect` with a readable
  reason; clients see a **Reconnect** action.
- **Idempotent ingestion.** Every provider item has an external id. Re-syncing
  updates the existing row, preserves its workflow status (`new`, `reviewed`,
  `actioned`, `archived`) and never duplicates mentions.
- **Explainable first-pass analysis.** A deterministic lexicon classifies each
  mention as positive, neutral or negative (with simple negation handling) and
  extracts topic keywords. Review star ratings provide a fallback signal when
  the text alone is neutral (4-5 stars positive, 1-2 stars negative).
- **Immediate negative-feedback alerts.** A sync that adds one or more negative
  mentions creates a single summary in-app notification per connection and links
  directly to the negative mentions view.
- **Campaign attribution and results.** Campaign results include mentions from
  the campaign's selected connections within its date window (or since it was
  created), plus aggregated likes/comments/shares/impressions from its
  published posts. Changing campaign channel selection does not break existing
  reputation history.
- **Workspace isolation and roles.** Connections, mentions and OAuth state are
  scoped to the active workspace. Owners, admins and managers can connect,
  update, publish, sync and disconnect; all members can read the inbox, summary
  and campaign results.

## Required server environment (server/admin only)

Register one OAuth app per provider and add these variables to the API server
environment (see `.env.example`). The client UI intentionally does not expose
this configuration or callback URLs.

```dotenv
API_PUBLIC_URL=http://localhost:8000
FRONTEND_URL=http://localhost:3000
TOKEN_ENCRYPTION_KEY=            # recommended: Fernet key from Fernet.generate_key()
SOCIAL_SYNC_INTERVAL_MINUTES=15  # 0 disables background sync/publish/metrics

META_APP_ID=
META_APP_SECRET=
X_CLIENT_ID=
X_CLIENT_SECRET=                 # optional for a public PKCE X client
LINKEDIN_CLIENT_ID=
LINKEDIN_CLIENT_SECRET=
GOOGLE_CLIENT_ID=                # also used for Google sign-in
GOOGLE_CLIENT_SECRET=
```

Callback URLs to register in the provider consoles:

- `{API_PUBLIC_URL}/api/v1/reputation/oauth/meta/callback`
- `{API_PUBLIC_URL}/api/v1/reputation/oauth/x/callback`
- `{API_PUBLIC_URL}/api/v1/reputation/oauth/linkedin/callback`
- `{API_PUBLIC_URL}/api/v1/reputation/oauth/google/callback`

Provider scopes requested by the server include both monitoring and publishing
permissions:

- **Meta:** `pages_show_list`, `pages_read_engagement`,
  `pages_read_user_content`, `pages_manage_posts`, `instagram_basic`,
  `instagram_manage_comments`, `instagram_content_publish`.
- **X:** `tweet.read`, `tweet.write`, `users.read`, `offline.access`.
- **LinkedIn:** `r_organization_social`, `r_organization_admin`,
  `w_organization_social`.
- **Google:** `https://www.googleapis.com/auth/business.manage`.

Provider-side requirements to expect in practice:

- **Meta:** a Meta app with Facebook Login, the permissions above, and
  app review/advanced access for public use. Publishing requires a Page access
  token; Instagram publishing requires a professional/business account and a
  public image URL supplied on the campaign.
- **X:** an OAuth 2.0 app with a confidential or public PKCE client and write
  access for the connected account. Mention history depends on the access tier
  of the X developer account.
- **LinkedIn:** Community Management API access, organization administrator
  rights and the `w_organization_social` write permission for publishing as the
  organization.
- **Google:** Business Profile APIs enabled on the Google Cloud project, the
  `business.manage` scope approved, and a Google account that manages at least
  one Business Profile location.

If server credentials are missing, starting a connection returns a friendly
client-side message ("… can't be connected right now") instead of exposing
variable names or OAuth diagnostics.

## OAuth flow (server implementation)

1. The user clicks **Connect** on `/reputation`. The browser navigates
   top-level to `GET /api/v1/reputation/oauth/{meta|x|linkedin|google}/start`
   so the HttpOnly login cookie is sent.
2. The API creates a one-time random `state` stored as a SHA-256 hash in
   `oauth_states` with a 10-minute expiry, plus a PKCE verifier for X.
3. The user approves access at the provider and is redirected to the callback.
4. The callback consumes the state exactly once (single use, expiry checked),
   exchanges the code for tokens, discovers manageable accounts/pages/locations,
   encrypts and stores them in `social_connections`, then immediately runs a
   first sync.
5. The browser is redirected to `{FRONTEND_URL}/reputation?connected=N&added=M`
   or `?connect_error=...`. The frontend shows the result and removes the query
   parameters.

## API

### Connections and reputation

All workspace routes are under `/api/v1/reputation`.

- `GET /summary` — counts by status, sentiment and provider, plus connection
  health (`connections`, `active_connections`, `needs_reconnect`,
  `last_synced_at`).
- `GET /providers` — client-safe list of connectable networks (`key`, `label`
  only) and automation settings. Server credentials, scopes and callback URLs
  are never returned.
- `GET /connections` — connected accounts without tokens, plus automation
  settings.
- `PATCH /connections/{id}` — pause/resume (`is_active`) and legacy
  `campaign_id` support. Resuming a connection that needs reconnection returns
  `409`.
- `POST /connections/sync` — sync every active healthy connection in the
  workspace and return per-connection errors.
- `POST /connections/{id}/sync` — sync one connection now. Provider errors
  return `502`; auth failures set `needs_reconnect` and future syncs return
  `409` with the stored reason.
- `DELETE /connections/{id}` — revoke the provider token (best effort), delete
  the connection and stop monitoring/publishing. Previously ingested mentions
  are kept and detached (`connection_id = null`).
- `GET /oauth/{provider}/start` — begin the authorize redirect.
- `GET /oauth/{provider}/callback` — provider redirect endpoint; no login cookie
  is required because the one-time `state` binds the request to the workspace
  and user.
- `GET /mentions` — filter by `sentiment`, `status`, `provider`, `campaign_id`
  and `q`; paginate with `limit` (maximum 100) and `offset`.
- `PATCH /mentions/{id}` — set the workflow status.

### Form sharing

- `POST /forms/{id}/share` — share a published form link to chosen connected
  accounts (`connection_ids`) or all workspace accounts (`all_connections`),
  with an optional custom `message`. Returns the form with per-account share
  status, post URL and errors, plus a `share_summary`.
- `GET /forms` includes each form's `shares` so the Surveys & forms page shows
  previous share results. `form_shares` stores the latest share per form and
  connected account.

Removed routes: `GET/POST/PATCH /sources`, `POST /sources/{id}/sync`,
`POST /mentions` and `POST /import`. The legacy `reputation_sources` table and
model remain only so historical rows keep their foreign keys; they are not
created, synced or exposed as active connections. The Bluesky integration was
removed.

### Campaigns and publishing

Routes are under `/api/v1/campaigns`.

- `POST /campaigns` accepts `channels` and/or `connection_ids`. Connected
  accounts selected with `connection_ids` are stored in
  `campaign_social_accounts`; their provider channels are added to the tracked
  links automatically. Live campaigns publish immediately to selected accounts;
  scheduled campaigns wait for their start date.
- `GET /campaigns` returns each campaign's `social_accounts` (connection data
  plus a `publication` object with `status`, `post_url`, `external_post_id`,
  `published_at`, `last_synced_at`, `last_error`, `metrics`) and `social`
  results (mention sentiment counts, latest mentions, aggregated `engagement`).
- `POST /campaigns/{id}/publish` sends/retries pending or failed publications;
  `?force=true` re-sends already published accounts.
- `PUT /campaigns/{id}/materials` saves edited channel copy.
- `DELETE /campaigns/{id}` removes campaign channel selections and unlinks
  mentions while preserving reputation history.

## Data model

- `social_connections` stores one row per authorized account (Facebook Page,
  Instagram business account, X user, LinkedIn organization or Google location).
  `(organization_id, provider, external_account_id)` is unique. Tokens are
  encrypted text; `provider_metadata` holds provider-specific ids such as the
  Facebook Page id or Google account/location ids.
- `oauth_states` stores one-time state hashes, PKCE verifiers, expiry and the
  target user/workspace (plus legacy campaign link support).
- `campaign_social_accounts` is the many-to-many selection of connected
  accounts for each campaign, with publication state (`pending`, `published`,
  `failed`), provider post id/URL, rendered content, timestamps, last error,
  and cached post engagement metrics.
- `reputation_mentions` stores normalized provider items.
  `(organization_id, provider, external_id)` is unique. `connection_id` links a
  mention to the account that produced it; `campaign_id` is retained for legacy
  single-campaign attribution; `source_id` is retained only for legacy rows.
  `provider_data` holds provider-specific counters and context. `topics` is a
  JSON list of keyword hints.
- `form_shares` stores the latest share of a published form per connected
  account (status, provider post id/URL, rendered content, timestamp, error).
- Alembic revisions:
  - `f4c2a8d6e1b9_add_social_connections` adds connections, OAuth state and
    mention links.
  - `b7e3d9c2a4f1_add_campaign_social_accounts` adds campaign channel
    selections/publication fields and migrates legacy `social_connections.campaign_id`
    rows.
  - `f8a1c3e5d7b9_add_form_shares` adds `form_shares` for survey/form sharing.

## Provider adapters and adding another network

`apps/api/app/integrations/oauth.py` owns authorize/token/refresh/revoke calls,
scopes and server configuration. `apps/api/app/integrations/social_providers.py`
owns account discovery, mention fetching, publishing and post metric fetching.
Both isolate all network calls so tests can mock them. The publishing service
is `apps/api/app/services/campaign_publishing.py`.

A new provider adapter needs to:

1. Implement discovery returning `ConnectionDraft` records with provider,
   external account id, display name, token metadata and scopes.
2. Implement `fetch_mentions` returning normalized dictionaries with
   `external_id`, `kind`, `author_name`, `author_handle`, `content`, `url`,
   `rating`, `published_at` and `provider_data`.
3. Implement `publish_post` returning `external_id`, `url` and `provider_data`,
   and `fetch_post_metrics` returning normalized engagement counts where the
   provider exposes them.
4. Raise `ProviderAuthError` for invalid/expired tokens and `ProviderError` for
   other failures with a message safe for workspace members.

The sync service handles encryption, token refresh, deduplication, sentiment,
topics, persistence and negative alerts. The publishing service handles
idempotent sending, per-account error reporting and metric refresh.

## Automation loop

`apps/api/app/services/social_scheduler.py` starts inside the API process when
`SOCIAL_SYNC_INTERVAL_MINUTES > 0`. Each interval it calls, in worker threads:

1. `sync_all_workspaces()` to pull new comments/mentions/reviews,
2. `publish_due_campaigns()` to send scheduled campaigns whose start date has
   arrived, and
3. `sync_all_campaign_posts()` to refresh published post engagement metrics.

The loop logs aggregate counts and survives per-connection failures. Pausing a
connection (`is_active = false`) or marking it `needs_reconnect` excludes it
from scheduled sync and publication until the user resumes or reconnects.

For multi-instance production deployments, disable the in-process loop
(`SOCIAL_SYNC_INTERVAL_MINUTES=0`) and run the same services from a single
worker/cron process so multiple API replicas do not duplicate work.

## Known limitations

- Sentiment is English-centric lexicon scoring; sarcasm, mixed reviews and
  non-English text can be misclassified. AI classification and recurring-issue
  clustering remain future work.
- Monitoring reads recent items per sync (Page feed/comments, recent media,
  recent X mentions, recent organization posts, recent location reviews); it
  does not paginate historical archives.
- Instagram publishing requires a public image URL on the campaign; campaigns
  without one record a clear per-channel failure while other selected channels
  still publish.
- Google local posts do not expose a public post URL through the API, so the
  campaign records the post id and metrics may be empty.
- Replies to customers are not posted back to providers yet; the inbox records
  and triages mentions and raises in-app alerts.
- Email/push alert delivery is not built yet; negative mentions create in-app
  notifications only.
- Public content can contain personal data. Configurable retention and a
  delete/export path are needed before commercial launch.
- Provider app review, quota and API-tier limits can restrict real usage even
  when the OAuth flow is configured correctly.
