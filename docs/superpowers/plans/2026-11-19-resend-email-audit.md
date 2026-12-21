# KDeck Resend email audit and implementation plan

**Status** • Audit findings recorded. Implementation batches are open.

**Goal** • A verified payment provisions the correct account once, and every intended license email has a recoverable, observable send record. Customers can retrieve their key from the dashboard as soon as the license is ready.

**Architecture** • The Paymob webhook verifies the payment and provisions the order through a Supabase Postgres transaction. That transaction writes an outbox row. Supabase Cron invokes a protected Next.js worker that reads the outbox and sends through Resend. A signed Resend webhook records delivery outcomes. Web magic links and mobile OTPs use Supabase Auth.

## Audit findings

| Priority | State | Current behavior | Batch |
| --- | --- | --- | --- |
| High | Browser return supplies checkout data | The return passes the query-string email and plan to provisioning. Paymob's transaction HMAC omits those fields. | 1 |
| High | Payment confirmed, email fails | Provisioning can commit before the Resend call fails. The webhook returns an error and the checkout page can tell a paid customer to try paying again. | 1, 2, 3 |
| High | First purchase callback repeats | The existing-license branch sends again. For AI Pro bundles it also upserts the subscription, which can reset credits and move the period end. | 2 |
| High | Upgrade email fails | The subscription is saved before the send. A replay finds the subscription and skips the failed notification. | 2, 3 |
| Medium | Dashboard resend | A missing key can return success, revoked keys can be selected, no server-side cooldown is enforced, and a network rejection can leave the button loading. | 4 |
| Medium | Resend accepts or rejects a submission | The app discards the provider message ID and treats provider failures uniformly. Delivery, bounce, and suppression are invisible to the app. | 3, 5 |
| Verify | Renewal, past-due, cancellation, and Auth | The subscription webhook updates state without sending license mail. Auth magic links and OTPs have their own sender and production SMTP still needs verification. | 0, 5, 6 |

The original review confirmed the duplicate first-purchase send, skipped upgrade retry, checkout failure redirect, and dashboard false success with local mocks. Capture these in versioned tests during implementation. Production Paymob payload variants, Resend limits, delivery metrics, and Supabase SMTP settings still need verification.

## Batch order

Run one batch per change set. Record the commit, verification results, and any follow-up before starting the next batch. Batches 2 and 3 can land behind a disabled outbox switch. Production cutover happens in Batch 6.

| Batch | Change | Depends on |
| --- | --- | --- |
| 0 | Baseline, fixtures, and test harness | — |
| 1 | Verified checkout data and customer payment states | 0 |
| 2 | Atomic provisioning and Supabase outbox | 1 |
| 3 | Scheduled worker, retries, and send idempotency | 2 |
| 4 | Dashboard resend and request limits | 2, 3 |
| 5 | Delivery tracking, Auth verification, and operations | 3 |
| 6 | Staging sign-off, production cutover, and rollback | 1–5 |

## Batch 0 — Baseline and test fixtures

- [ ] Record the deployed Paymob integration modes and callback routes, webhook response behavior, supported capture flow, and available transaction lookup credentials. Capture sanitized staging fixtures for desktop purchase, bundled monthly and yearly AI Pro, AI Pro upgrade, pending, declined, voided, refunded, renewal, cancellation, and past-due events. Include browser-return-first and webhook-first orderings.
- [ ] Verify which Paymob identifiers the checkout API returns and how they match the signed callback order ID. Check the transaction inquiry on staging if the create response lacks the signed order identifier. Inventory in-flight checkouts, existing orders with only a license or subscription, and licenses without Paymob derivation data. [Paymob transaction callbacks](https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/transaction-callbacks) · [Transaction inquiry](https://developers.paymob.com/paymob-docs/developers/transaction-inquiry-apis/transaction-inquiry/by-order-id-or-reference)
- [ ] Record Resend's verified sender, observed team limits, current failure and duplicate rates where measurable, and Supabase Cron, `pg_net`, Vault, and Auth SMTP availability. Use environment-specific test recipients or a mock transport during development. Review logs for exposed keys, email addresses, raw provider payloads, and credentials.
- [ ] Set up automated route and transport tests in `apps/web` and SQL integration tests against disposable Postgres or local Supabase for the transaction, queue, and permission checks. Use fixtures and a controlled clock for replay, lease expiry, and retry tests. Document the commands with the tests. Run `npm run typecheck --workspace web` on each code batch because the root test command only runs workspaces with a test script.

**Exit check** • Fixtures cover the documented production payment paths, failing cases can be reproduced with mocked providers, and the team can trace checkout, provisioning, and email by identifiers without exposing customer data.

## Batch 1 — Verified checkout and payment status

**Files** • [Create order](../../../apps/web/app/api/paymob/create-order/route.ts), [Paymob checkout client](../../../apps/web/lib/paymob.ts), [transaction processing](../../../apps/web/lib/paymob-processing.ts), [HMAC verification](../../../apps/web/lib/paymob-hmac.ts), [Paymob webhook](../../../apps/web/app/api/paymob/webhook/route.ts), [browser return](../../../apps/web/app/api/paymob/return/route.ts), and the checkout pages.

- [ ] Create a server-only checkout record using the authenticated buyer, normalized account email, selected plan, expected amount and currency, allowed payment method IDs, and merchant reference. Persist the record before creating the Paymob intention and bind it to provider identifiers from an authenticated response or inquiry. Store checkout pricing as a snapshot.
- [ ] On a payment webhook, match the verified transaction to that record and validate amount, currency, integration, and successful capture according to the supported Paymob flow. Use checkout-owned recipient and plan data for provisioning. Route unknown mappings, amount mismatches, and unsupported legacy callbacks to a reconciliation path with a sanitized reason. Define whether each outcome warrants a retryable response or an acknowledged review record.
- [ ] Give outstanding pre-change checkouts a temporary verified lookup path. Reconcile cases without a trustworthy buyer and order mapping before provisioning. Retire the compatibility path after the in-flight window has cleared.
- [ ] Make the browser return read-only. Render pending confirmation, confirmed payment with provisioning pending, license ready, and confirmed unsuccessful payment as distinct states. Provide refresh or bounded status polling while pending. Verify the session owns the checkout before displaying details. Show the signed-in customer a direct link to `/dashboard/license` once the key is available. Use a neutral status for expired, unknown, or unverified returns.
- [ ] Replace raw webhook error responses and checkout messages with stable codes and contextual copy. A confirmed payment followed by a provisioning or email error must display recovery information and the appropriate payment state.

**Exit check** • Both callback orderings lead to the correct account and plan. Query fields have no authority over provisioning or customer-visible success. Pending, unsuccessful, and paid-but-delayed payments display distinct states. A provider mail failure never produces the declined-payment prompt.

## Batch 2 — Atomic provisioning and Supabase queue

**Files** • [License provisioning](../../../apps/web/lib/licenses.ts), [transaction processing](../../../apps/web/lib/paymob-processing.ts), [license schema](../../../supabase/migrations/20260518000001_licenses.sql), [subscription schema](../../../supabase/migrations/20260518000002_subscriptions.sql), and new migrations under `supabase/migrations/`.

- [ ] Add a server-only `email_outbox` table that acts as both the queue and the notification record. Include a job UUID, unique business deduplication key, notification kind, checkout or request ID, user and license references, immutable send inputs and template version, status, attempt count, next-attempt time, lease token and expiry, first-submission time, provider message ID, and sanitized last error. Add a due-work index and a unique provider message ID index for non-null values. Lock down table and RPC access and verify the restrictions with anonymous and authenticated roles.
- [ ] Add a provisioning RPC that locks the checkout or applicable order and resolves the purchase once. In one transaction, insert or resolve the license and subscription, set checkout fulfillment state, and insert the outbox row. If Auth account creation is still required for legacy buyers, resolve it idempotently before calling the transaction. Keep subscription lifecycle updates distinct from checkout replay behavior.
- [ ] Create one automatically generated notification per canonical paid order and notification kind. For a first purchase, reference the newly provisioned license. For an AI Pro upgrade, reference the existing eligible license and use upgrade copy that explains the existing key. Preserve existing activation behavior. For keys without reproducible derivation data, link the customer to their dashboard or support without generating an unusable key.
- [ ] Use the original license order, plan, and normalized key derivation email to reproduce an existing key. Compare the derived key hash against the stored hash before sending. Keep plaintext license keys and rendered email bodies out of the queue and logs. Restrict access to any recipient data required to keep retries stable.
- [ ] Use a controlled order-level send mode during cutover so one order cannot be processed by both synchronous sending and the worker. Migrate with the worker disabled. Avoid mass-enqueueing historical orders because existing records contain no provider acceptance history. Reconcile known missed sends against available provider evidence before approving any targeted replay.

**Exit check** • Concurrent or sequential webhook replays produce one fulfillment and one outbox row. A transaction failure rolls both back. Replays preserve existing subscription credits, dates, and identifiers. Desktop, bundled AI Pro, and upgrade jobs reference the correct license and recipient. Prior licenses still activate and remain available through eligible dashboard accounts.

## Batch 3 — Worker and Resend submission

**Files** • [Resend transport](../../../apps/web/lib/mail.ts), [Vercel function config](../../../apps/web/vercel.json), a new internal worker route under `apps/web/app/api/internal/`, and a new Supabase scheduler migration or documented scheduler setup.

- [ ] Schedule a protected HTTPS POST to the worker using Supabase Cron and `pg_net`. Store a scoped worker credential in Supabase Vault and configure the matching server secret in Next.js. Use an initial one-minute schedule and a bounded batch that fits the deployment's runtime and Resend rate budget. Make scheduler failures and missed runs visible. [Supabase Cron](https://supabase.com/docs/guides/cron) · [Scheduling an HTTP job](https://supabase.com/docs/guides/cron/quickstart)
- [ ] Claim due jobs atomically using row locks with `SKIP LOCKED`. Give each claim a lease token and expiry, and require the token for completion or retry updates. Reclaim expired leases and budget each claim within its lease. Release the database transaction before making provider requests. Recheck revocation, account eligibility, and recipient validity before submission. [PostgreSQL row locking](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE)
- [ ] Use explicit submission states `queued`, `processing`, `retry_wait`, `accepted`, `failed`, `needs_review`, and `cancelled`. Treat `accepted` as provider submission. Keep delivery outcomes in a separate field. Persist acceptance and the Resend message ID together.
- [ ] Apply a finite request timeout and a team-aware send rate. Retry network errors, timeouts, retryable `5xx`, rate-limit `429` with `Retry-After`, and concurrent-idempotency conflicts with bounded backoff and jitter. Classify quota exhaustion, invalid sender or recipient, bad credentials, and incompatible idempotency payloads separately. Pause and alert on systemic configuration or quota failures so the queue can resume after correction. Start with a configurable six-attempt budget and an automatic retry horizon comfortably within Resend's 24-hour window. [Resend usage limits](https://resend.com/docs/api-reference/rate-limit) · [Resend error codes](https://resend.com/docs/api-reference/errors)
- [ ] Set the Resend `Idempotency-Key` from the outbox UUID and record the first attempted submission before the HTTP call. Rebuild the same payload from versioned inputs for all retries. Preserve referenced templates and key derivation inputs through the retry window. If the outcome is ambiguous as the window closes, stop automatic resubmission and reconcile against the provider record. [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)
- [ ] Require an explicit verified `EMAIL_FROM` and `RESEND_API_KEY` in production. Use structured logs with job ID, attempt, error classification, and provider ID when available. Replace the development fallback that logs the key with an explicit mock or controlled test transport.

**Exit check** • A worker crash after Resend accepts a request can be recovered using the same provider key. Overlapping workers and lease expiry preserve consistent job state. Tests cover timeout, `5xx`, `429`, quota and credential failures, a permanent recipient failure, and an expired ambiguous retry window. Checkout status stays correct during a simulated Resend outage.

## Batch 4 — Customer-requested resend

**Files** • [Dashboard resend API](../../../apps/web/app/api/dashboard/resend-key/route.ts), [dashboard data](../../../apps/web/lib/dashboard-data.ts), [license page](../../../apps/web/app/dashboard/license/page.tsx), [dashboard actions](../../../apps/web/app/dashboard/dashboard-actions.tsx), and [footer](../../../apps/web/app/components/footer.tsx).

- [ ] Share the dashboard reveal and resend eligibility rule. Select an eligible license owned by the authenticated account and require a verified recipient and reproducible key. Exclude revoked licenses and reflect unavailable legacy keys in the UI. Use a focused license lookup in the send endpoint.
- [ ] Insert through the outbox with a separate notification kind and a durable client request ID. Reuse the same request ID after an ambiguous client response and allocate a fresh one for a deliberate new request. Atomically enforce a per-account cooldown across concurrent tabs and instances. Begin with a configurable 60-second cooldown and an hourly cap. Coalesce an existing pending resend where appropriate.
- [ ] Return `202` for queued work, `429` with `Retry-After` for throttling, and an explicit unavailable or temporary failure result where applicable. Handle network rejection, malformed responses, and retryable errors in the button and always restore an actionable state. Use “Email queued” for a durable submission and retain reveal and copy as immediate recovery options. Point the footer action to the dashboard license page through the normal session flow.

**Exit check** • Test missing, revoked, active, unused, and legacy license cases, concurrent requests, double clicks, connection loss after enqueue, a deliberate resend after cooldown, and the user-facing response when sending is unavailable.

## Batch 5 — Delivery tracking, Auth, and support operations

**Files** • A new Resend webhook route under `apps/web/app/api/`, delivery event migrations, [web magic link route](../../../apps/web/app/api/auth/magic-link/route.ts), [mobile Auth screen](../../../apps/mobile/src/screens/AuthScreen.tsx), [web README](../../../apps/web/README.md), and [Supabase setup](../../../supabase/SETUP.md).

- [ ] Verify Resend signatures over the raw request body before trusting an event. Persist a unique webhook event ID and sanitized event metadata before acknowledging it. Correlate by Resend message ID. Retain unmatched events for reconciliation when a callback arrives before the worker saves the ID. Make duplicate and out-of-order processing safe. [Resend webhook verification](https://resend.com/docs/webhooks/verify-webhooks-requests) · [Retries and replays](https://resend.com/docs/webhooks/retries-and-replays)
- [ ] Track submitted, delayed, delivered, bounced, suppressed, failed, and complained outcomes with provider timestamps. Keep the event history and prevent old events from overwriting newer terminal outcomes. Let Resend handle delayed delivery. For bounces and suppression, surface a support path and avoid repeated automatic sends to the same address. [Resend event types](https://resend.com/docs/webhooks/event-types)
- [ ] Add operator visibility for queue depth, oldest due job, accepted and delivered counts, failed and ambiguous jobs, webhook validation or persistence errors, and scheduler health. Start with an alert for due work older than five minutes under normal conditions and immediate alerts for systemic sender failures. Document how to look up an order and provider message, verify delivery, and safely replay a failed job. Use an audited new send request when a deliberate re-send is appropriate. Set retention for event and job detail while preserving order-level deduplication history.
- [ ] Verify custom Supabase Auth SMTP with staging recipients outside the project team. Test web magic-link redirects, mobile OTP delivery and expiry, and Auth cooldowns independently of the license queue. Document which provider handles Auth verification. [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
- [ ] Verify renewal, past-due, and cancellation paths against fixtures. Capture any desired billing notices as follow-up product requirements with their own event types. Keep the current subscription updates covered by regression checks.

**Exit check** • Support can distinguish pending, provider-accepted, delivered, and failed email. Event replay and early webhook arrival reconcile correctly. Staging confirms outbound delivery for both web magic links and mobile OTPs.

## Batch 6 — Release and recovery

- [ ] Deploy additive schema, checkout status handling, worker route, and signed delivery webhook to staging. Enable the worker and verify desktop, AI Pro bundle, upgrade, and dashboard resend with sandbox payments and controlled recipients. Record one order, one entitlement change, one automatic email job, and the corresponding provider and delivery events for each purchase flow.
- [ ] Simulate a Resend outage, concurrent callbacks, worker downtime, and a callback for an in-flight pre-change checkout. Confirm customers can retrieve keys when entitled, a backlog drains within the configured rate, and no historical orders are bulk-emailed.
- [ ] In production, verify secrets, sender, scheduler, and webhook configuration first. Apply migrations, deploy the compatible code, and enable outbox jobs and dispatch in a controlled cutover. Use smoke-check orders and inspect due-job age, duplicate attempts, paid but unfulfilled orders, and provider errors during the first monitoring window.
- [ ] If submission is unsafe, pause dispatch and keep durable enqueueing active. Keep checkout status and dashboard key access available. Preserve leases and deduplication history, reconcile ambiguous provider submissions, and resume dispatch with the existing job IDs after fixing the cause. If order provisioning itself is unsafe, pause new checkout creation and reconcile payments already in flight through the verified path.
- [ ] Update the web README and Supabase setup instructions with required configuration, deployment order, on-call replay procedure, and production verification commands. Remove the transitional synchronous send path after the backlog and in-flight checkout windows are clear.

**Release gate** • A confirmed purchase stays confirmed through a Resend outage. Each order produces at most one automatic notification job. License provisioning and durable enqueueing succeed or fail together. Replaying a completed order preserves its entitlements. Customers can recover through the dashboard, and support can identify the state of any email created after cutover.
