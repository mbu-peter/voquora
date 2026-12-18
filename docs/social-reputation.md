# Social listening and reputation

The reputation module gives every workspace a single inbox for public mentions and
customer reviews. It is the foundation for later provider integrations and AI
analysis; it does not require any new environment variables or paid API access for
the first source.

## What works now

- **Bluesky public search.** A workspace can save a search for a brand, product or
  handle. Bluesky's public AppView is queried without an account, and no OAuth
  application or API key is needed.
- **Unified mentions inbox.** Bluesky posts and manually recorded reviews, comments
  and mentions share one model, one filterable list and one set of statuses:
  `new`, `reviewed`, `actioned` and `archived`.
- **Idempotent sync.** Each provider item has an external id. Syncing the same query
  again updates the existing row, preserves its workflow status, and never creates
  duplicates.
- **Manual reviews and mentions.** Reviews found on Google, Facebook, email or
  anywhere else can be recorded with author, rating, link and type. This keeps
  reputation tracking useful before other provider APIs are approved.
- **Explainable text analysis.** A small lexicon classifies each item as positive,
  neutral or negative (with simple negation handling such as "not recommend"), and
  extracts topic keywords. This is a deterministic first pass, not an LLM verdict.
- **Summary and filters.** The dashboard shows total, new, negative, positive and
  source counts, with filters by sentiment, status and free-text search.
- **Safety and isolation.** Public posts carrying Bluesky moderation labels such as
  porn, spam, hate or violence are skipped. All write and read endpoints are scoped
  to the active workspace, and only owners, admins and managers can change data.

## API

All workspace routes are under `/api/v1/reputation`.

- `GET /summary` — counts by status, sentiment and provider.
- `GET /sources` — saved listening searches.
- `POST /sources` — create a Bluesky search (`provider`, `name`, `query`).
- `PATCH /sources/{id}` — rename, change the query or pause/resume.
- `POST /sources/{id}/sync` — run a search now. Returns `fetched`, `added`,
  `updated` and the source state. Provider failures return `502` and are stored on
  the source as `last_error`.
- `GET /mentions` — filter by `sentiment`, `status`, `provider` and `q`; paginate
  with `limit` (maximum 100) and `offset`.
- `POST /mentions` — record a manual mention, review or comment.
- `PATCH /mentions/{id}` — set the workflow status.

## Data model

- `reputation_sources` stores a workspace-scoped saved search. The tuple
  `(organization_id, provider, query)` is unique.
- `reputation_mentions` stores normalized provider items. The tuple
  `(organization_id, provider, external_id)` is unique. `provider_data` holds
  provider-specific counters such as likes and replies. `topics` is a JSON list of
  keyword hints.
- Both tables are added by Alembic revision `e7a1c3d5f9b2`, which was tested on a
  fresh SQLite database with upgrade, downgrade and re-upgrade.

## Bluesky adapter

`apps/api/app/integrations/bluesky.py` calls
`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts` with `q`, `limit` and
`sort=latest`. It normalizes the post URI, author, text, timestamp and engagement
counts, builds a `bsky.app` permalink, and skips posts with sensitive moderation
labels.

Provider code is isolated behind the normalized mention shape. A new adapter needs
to return dictionaries with `external_id`, `kind`, `author_name`, `author_handle`,
`content`, `url`, `rating`, `published_at` and `provider_data`; the sync endpoint
handles deduplication, sentiment, topics and persistence. OAuth providers will also
need a token storage and refresh design before being added.

## What is intentionally not done yet

- **Automatic recurring sync.** This slice has "Sync now" only. A scheduled worker
  (cron/queue with retry, backoff and a per-workspace concurrency limit) is needed
  before telling customers that monitoring runs in the background.
- **OAuth review providers.** Google Business Profile, Meta (Instagram/Facebook),
  X, LinkedIn and Trustpilot require app review, business verification or paid
  access. Their availability and interface terms must be confirmed before coding.
- **Token storage and encryption.** Not needed for the public Bluesky search; a
  hard requirement for any OAuth provider.
- **Replies and alerts.** The inbox records and triages mentions but does not post
  replies or send notifications yet.
- **Advanced analysis.** Lexicon sentiment is English-centric and can misread
  sarcasm or mixed reviews. AI classification and recurring-problem clustering are
  Phase 3 in the [roadmap](roadmap.md).
- **Retention and deletion UI.** Public content can contain personal data. Add
  configurable retention and a delete/export path before commercial launch.
- **Scaling.** Each sync is currently a synchronous request capped at 50 posts.
  Move it to a background worker for wider use.

## Suggested next tickets

1. Add a scheduled sync job with cursor/last-seen tracking, retries and a visible
   run history.
2. Add OAuth connection scaffolding (encrypted tokens, refresh, disconnect) and
   start app-review requests for the chosen networks.
3. Add reputation alerts (new negative mention) and assignments.
4. Add CSV import for review exports and a deletion/retention path.
