# WISDOM BOT

Production-ready WhatsApp Business Cloud API automation server and admin dashboard built with **Node.js**, **Express.js**, and **React**.

## Features

- Official Meta WhatsApp Cloud API integration (`graph.facebook.com`).
- Public webhook endpoints:
  - `GET /webhook` — Meta webhook verification challenge (`hub.mode`, `hub.verify_token`, `hub.challenge`).
  - `POST /webhook` — Incoming WhatsApp text messages plus delivery/read/failed status events.
  - `GET /health` — Public health check endpoint.
- Timing-safe HMAC-SHA256 webhook signature validation via `X-Hub-Signature-256` (`META_APP_SECRET`).
- Built-in automated replies (Greeting, Help, About, Contact, Unknown fallback) plus custom keyword rules editable from the dashboard.
- Protected admin dashboard with password hashing (`scrypt`), in-memory bearer sessions, live metrics, searchable conversation history, manual reply sender, webhook test simulator, and activity logs.

## 1. Configure Environment Variables

Set these variables in your hosting platform (or local `.env` based on `.env.example`):

- `WHATSAPP_ACCESS_TOKEN` — Meta permanent or temporary System User access token.
- `WHATSAPP_PHONE_NUMBER_ID` — Phone Number ID from Meta Developers > WhatsApp > API Setup.
- `WHATSAPP_VERIFY_TOKEN` — Any strong secret string you choose (used during webhook verification).
- `META_APP_SECRET` — Your Meta App Secret (recommended to validate `X-Hub-Signature-256` signatures).
- `GRAPH_API_VERSION` — Meta Graph API version (default: `v22.0`).
- `ADMIN_PASSWORD` — Password protecting the admin dashboard.
- `APP_URL` — Public HTTPS URL of your deployed app (e.g., `https://your-app.example.com`).
- `PORT` — Listening port provided by your hosting platform (default: `3000`).

Never commit `.env` or expose any tokens in frontend code.

## 2. Publish the Application

```bash
npm install
npm run build
npm start
```

`npm run build` compiles the frontend into `dist/` and bundles `server.js` for standard Node hosting. `npm start` runs the Express server listening on `process.env.PORT || 3000`.

## 3. Obtain the Public Webhook URL

Once deployed over HTTPS, your webhook callback URL is:

```
https://<your-public-domain>/webhook
```

This exact URL is displayed prominently on the Overview and Webhook & Test screens of the admin dashboard.

## 4. Connect the Webhook to Meta Developers

1. Open [Meta for Developers](https://developers.facebook.com/) and select your app.
2. Navigate to **WhatsApp → Configuration**.
3. Under **Webhook**, click **Edit**.
4. Enter your public HTTPS callback URL: `https://<your-public-domain>/webhook`.
5. Enter the exact value of `WHATSAPP_VERIFY_TOKEN` in **Verify token**.
6. Click **Verify and save**.

## 5. Subscribe to WhatsApp Message Events

1. On the same **WhatsApp → Configuration** page, open **Webhook fields**.
2. Click **Manage**.
3. Subscribe to **`messages`**. This sends incoming WhatsApp messages and outbound status callbacks (`sent`, `delivered`, `read`, `failed`) to `POST /webhook`.

## 6. Test Incoming and Outgoing WhatsApp Messages

1. Sign in to the WISDOM BOT admin dashboard.
2. Click **Check API** on the Overview screen to verify your Meta credentials against `graph.facebook.com`.
3. Optionally use **Webhook & Test** to simulate incoming messages (`Hello`, `Help`, `About`, `Contact`) safely.
4. Send a real WhatsApp message from your test phone number to your WhatsApp Business number and confirm the automatic reply arrives and appears under **Conversations**.
