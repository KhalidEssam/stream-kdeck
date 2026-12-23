# KDeck Web

Next.js App Router website and serverless API layer for the SaaS licensing cycle.

## Cloudflare Workers

The `kdeck-web` Worker handles `kdeck.rwaq.app/*` through the existing proxied
DNS record. Run these commands from the repository root with Wrangler signed in.

```sh
npm run build:worker --workspace apps/web
npm run deploy:worker --workspace apps/web
```

The deploy command rebuilds the Worker. Use the workspace scripts so the
build removes OpenNext's embedded dotenv defaults before deployment.
Keep the explicit `--config wrangler.jsonc` on the deploy step. This deploys
`worker.mjs` directly, including the `RemoteRoom` export and scheduled handler.
Automatic framework detection runs a separate OpenNext settings proxy that
cannot load the internal Durable Object. This app has no OpenNext cache to
populate or version mapping to publish. Revisit that if either is enabled.
Keep private settings in Worker secrets. Redeploying retains those secrets.
The current deployment uses `NEON_DATABASE_URL` with the restricted runtime
role, `KDECK_AUTH_SECRET`, `CRON_SECRET`, `RESEND_API_KEY`, `LICENSE_KEY_SECRET`,
`OAUTH_TOKEN_ENCRYPTION_KEY` and the GitHub and Spotify client IDs and secrets.
The Worker queries Neon over HTTP and sends real mail through Resend.

Phase 1B web commit `0b919d4` is deployed. Android production remains on hold. In this source tree, `KDECK_PAYMENTS_PAUSED=true`
blocks new purchase sessions and checkout. Cancellation and signed Paymob callbacks
remain reachable. The deployed Worker lacks the Paymob API key and HMAC secret. Supply and verify both before relying on provider reconciliation.
The [deletion runbook](../../docs/google-play-phase-1b.md) covers migration, secrets,
support escalation and verification. The deployed five-minute trigger calls deletion maintenance through `worker.mjs`. It leaves credit resets and general session expiry separate.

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

### Sign in with Google

The [KDeck Google Cloud project](https://console.cloud.google.com/auth/clients?project=kdeck-pcstream)
is in external testing. Google sign-in is for existing, active KDeck users.
Choose the Gmail or Google Workspace account matching the KDeck email.
The API verifies the Google signature, issuer, audience, expiry and email.
Web sign-in also checks a one-time browser nonce. The first successful
login binds the Google subject to the existing account UUID. Future logins
must match both. Email remains available for other addresses and password
setup. Google sessions have no staff privileges.

- For web development use `http://localhost:3000/login`. Register
  `http://localhost`, `http://localhost:3000` and `https://kdeck.rwaq.app`
  as JavaScript origins. Set `GOOGLE_WEB_CLIENT_ID` in `apps/web/.env.local`
  to the public KDeck Web ID in `wrangler.jsonc`. No client secret is needed.
- For Expo copy the two public Google IDs from the development profile in
  `apps/mobile/eas.json` to `apps/mobile/.env.local`. Rebuild the native
  development client for runtime 1.5.0. Expo Go lacks this native module.
  Use the same public IDs for any separately approved preview or release.
  The iOS scheme is derived from the iOS ID in `apps/mobile/app.config.js`.
  The Android client covers the local debug certificate for
  `com.khalid.kdeck`. Register any different EAS and Google Play signing
  certificates separately before testing builds signed with them.
- For existing databases, run `neon/google-signin.sql` once as schema
  owner. KDeck's staged database already has this change. Fresh databases
  receive the session scope and grant through `auth.sql` and `runtime.sql`.
- Run `npm run test:neon --workspace apps/web` with `KDECK_TEST_URL`
  pointing at disposable local PostgreSQL. Tests use synthetic Google
  credentials and locally generated signing keys.

## Payment routes

- `POST /api/paymob/create-order`
  - Creates a Paymob payment intention from `{ "plan": "desktop_license" }` using the signed-in account email.
  - For AI Pro plans, checks Neon `subscriptions` first and refuses duplicate active/past-due subscriptions for the same email.
  - Returns a hosted checkout URL.

- `POST /api/paymob/webhook?hmac=...`
  - Verifies Paymob HMAC-SHA512.
  - Requires an active identity and the server-side order binding. Unmatched payments go to support review.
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
  - Checks the current provider state before updating an existing subscription. Cancelled records stay closed.

The webhook derives the same license key for webhook retries using `LICENSE_KEY_SECRET`,
Paymob order id, email, and plan, while storing only `SHA-256(licenseKey)` in Neon.
