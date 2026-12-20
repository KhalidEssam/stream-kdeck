# KDeck Web

Next.js App Router website and serverless API layer for the SaaS licensing cycle.

## Local setup

1. For a new checkout, copy `.env.example` to `.env.local`. Keep existing local secrets.
2. Fill the Paymob, Neon, Resend and authentication values from the [migration guide](../../neon/README.md).
3. Check the database target before starting. Use synthetic data for local sign-in and billing tests. Run from the repo root

```bash
npm run web
```

`PAYMOB_CARD_INTEGRATION_ID` must be copied from Paymob Dashboard under
Developers -> Payment Integrations. It must belong to the same Paymob
account/mode as `PAYMOB_SECRET_KEY`. A test key with a live integration id, or
the sample value from `.env.example`, will make Paymob return a 404.

## Authentication

The server uses the restricted Neon role for data and session storage. Web
users start at `/login`, mobile users request a code through `/api/mobile/code`
and desktop clients activate through `/api/agent/activate`. Imported users
must verify their email before setting a password. Staff use `/admin/login`
after password setup. Keep all database and email credentials server-side.

## Payment routes

- `POST /api/paymob/create-order`
  - Creates a Paymob payment intention from `{ "plan": "desktop_license" }` using the signed-in account email.
  - For AI Pro plans, checks Neon `subscriptions` first and refuses duplicate active/past-due subscriptions for the same email.
  - Returns a hosted checkout URL.

- `POST /api/paymob/webhook?hmac=...`
  - Verifies Paymob HMAC-SHA512.
  - Provisions the KDeck identity.
  - Inserts the `licenses` row.
  - Sends the deterministic license key by email.

- `GET /api/paymob/return?...&hmac=...`
  - Browser return URL for Paymob hosted checkout.
  - Verifies Paymob HMAC-SHA512.
  - Provisions idempotently, then redirects to a clean success/failure page.
  - Useful during local/ngrok testing; production should still rely on the webhook
    as the source of truth.

- `POST /api/paymob/subscription-webhook?hmac=...`
  - Verifies Paymob HMAC-SHA512.
  - Updates existing `subscriptions` rows for renewal/cancel/past-due events.

The webhook derives the same license key for webhook retries using `LICENSE_KEY_SECRET`,
Paymob order id, email, and plan, while storing only `SHA-256(licenseKey)` in Neon.
