# Connecting Facebook and Instagram

Voquora reads comments and ratings, posts for you, tracks followers and engagement, and replies to comments.
Everything below happens in **developers.facebook.com** and your `.env`.

## 1. Create the app
1. My Apps, then **Create App**. Choose the **Business** type.
2. Add the products **Facebook Login** and **Webhooks**.
   If your dashboard offers only "Facebook Login for Business", it uses a configuration ID instead of scopes
   and needs a small code change. Tell us before continuing.

## 2. Basic settings
From **Settings, Basic** copy the **App ID** and **App Secret** into `META_APP_ID` and `META_APP_SECRET`.
Fill in these too (Meta requires them before the app can go Live):

| Field | Value |
|---|---|
| Privacy Policy URL | your public privacy policy |
| Data deletion request URL | `{API_PUBLIC_URL}/api/v1/meta/data-deletion` |
| Deauthorize callback URL | `{API_PUBLIC_URL}/api/v1/meta/deauthorize` |

## 3. Login redirect
**Facebook Login, Settings, Valid OAuth Redirect URIs**:
`{API_PUBLIC_URL}/api/v1/reputation/oauth/meta/callback`

## 4. Webhooks (real-time comments)
Set `META_WEBHOOK_VERIFY_TOKEN` to any secret text you choose, restart the API, then:
- **Webhooks, Page**: callback `{API_PUBLIC_URL}/api/v1/meta/webhook`, verify token as above, subscribe to `feed` and `ratings`.
- **Webhooks, Instagram** (optional): same callback, subscribe to `comments` and `mentions`.

Voquora subscribes each connected Page to your app automatically. Without webhooks everything still works,
with comments checked every 15 minutes instead.
Meta must be able to reach your API, so webhooks need a public HTTPS address (use a tunnel such as ngrok when testing locally).

## 5. Development mode and going Live
- **Development mode:** only people with a role on the app (admin, developer, tester) can connect, and only Pages they manage.
  Instagram must be a **Business or Creator** account linked to a Facebook Page.
- **Live mode** for other people's accounts needs **Business Verification** and **App Review** with Advanced Access to:
  `pages_show_list`, `pages_read_engagement`, `pages_read_user_content`, `pages_manage_posts`,
  `instagram_basic`, `instagram_manage_comments`, `instagram_content_publish`.
- To reply to Facebook comments also get **`pages_manage_engagement`** approved, then set `META_FEATURES=engage` and reconnect.
  Do not enable it earlier: asking for an unapproved permission makes the login dialog fail.

## 6. What this does not cover
- **Reach and impressions:** Meta has been retiring these Insights metrics in stages, so Voquora reports followers,
  reactions, comments and shares from posts instead. Page Insights also needs a Page with 100+ likes.
- **Messenger, Instagram DMs and WhatsApp:** separate permissions, review and messaging-window rules. Not included yet.

## 7. Checking it works
Reputation & social, then **Check now** on a connection. It asks Meta whether the token is valid,
which permissions were really granted, and when data access ends.

## 8. Posting and images
- **Instagram downloads your image from the internet.** It fetches it from `API_PUBLIC_URL`, so that address must be public HTTPS.
  On `localhost` Facebook posts and scheduling work, but Instagram posts cannot. To test locally, run a tunnel
  (for example `ngrok http 8000`) and set `API_PUBLIC_URL` to the https address it gives you.
- **Instagram accepts JPEG only.** Voquora converts every upload to JPEG and shrinks anything wider than 1,440 px.
- **Image shape:** Instagram feed images must be between 4:5 (portrait) and 1.91:1 (landscape). Voquora checks this before sending.
- **Instagram captions** allow 2,200 characters and 30 hashtags, and links in them are not clickable.
- **Rate limits:** Meta limits how often an Instagram account can publish through the API. Failed posts keep Meta's reason and can be retried.
- Uploaded images are stored in `MEDIA_DIR` (default `apps/api/media`, git-ignored). Back it up, or move it to object storage when you run more than one server.
