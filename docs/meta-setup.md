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
