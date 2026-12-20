# KDeck · Phase 1B account deletion

**Egypt · Web checkpoint deployed · Android production on hold**

Phase 1A is committed at `e78676f`. The [fix plan](google-play-fix-plan.md) tracks the release gates. The [public deletion page](https://kdeck.rwaq.app/delete-account) is live. Verify delivery and end-to-end deletion with a controlled test identity before entering the URL in Play Console. The operator confirmed `support@kdeck.rwaq.app` and 90 days for deletion receipts and billing reconciliation. Phase 3 confirmed Rwaq Falak as operator. Backup and log retention and the deletion completion target remain pending.

## Cloudflare checkpoint

Commit `0b919d4` was built with OpenNext and deployed to `kdeck-web` as version `b1cfdb71-74ba-485c-94b2-262cc80af6ed`. The previous version was `e8f97832-763d-4e20-8cb1-44f0bf111d49`. Wrangler confirmed the domain route and five-minute deletion trigger. The schema owner rehearsed the additive migration and rolled it back before applying it. The runtime role then confirmed that the deletion schema exists. No manual account deletion was performed.

External smoke tests returned HTTP 200 for login and deletion, 401 for unauthenticated maintenance, 503 for paused checkout and 404 for a synthetic unknown receipt. The deployment lacks `PAYMOB_API_KEY` and `PAYMOB_HMAC_SECRET`. Cancellation cannot be confirmed for subscribers until configured and reconciled. Keep sales paused. Verify scheduled execution, controlled mail delivery, provider responses and alert handling before release.

## What users can do

The [standalone page](../apps/web/app/delete-account/page.tsx) works without login, purchase, installation or pairing. Dashboard Account and Android sign-in, discovery, QR, license and settings link to this flow. It has no checkout navigation. Android warns that continuing signs out this phone and forgets indexed desktops even if the website is abandoned. Signing out alone, forgetting a phone and cancelling a subscription remain separate actions.

The [API](../apps/web/lib/deletion-request.ts) checks browser origin and JSON, refuses authorization headers and conflicting signed-in identities, and accepts no caller-selected account ID. The public email response is generic. A dedicated eight-digit code expires after ten minutes. Limits are four sends and six checks per email per ten minutes, plus 60 requests per trusted edge IP when supplied. Confirming the permanent deletion checkbox and code returns HTTP 202. Repeating the proof within its validity retrieves the same receipt.

A private receipt link uses a random fragment. Keep it out of tickets, analytics and screenshots. Status is fetched by POST without caching. Pending users see unresolved billing, provider or cleanup issues. A completed receipt confirms active account removal and identifies any remaining manual disconnection. Save the link before closing the page. If the email or receipt is unavailable, contact support.

Support must verify ownership through a previously established channel or a reviewed recovery process before assisting. Never request passwords, codes, license keys or full payment details. A support session or a claim of ownership by email cannot authorize deletion. Restore verified access and direct the user through fresh proof. Escalate unresolved cases to the privacy owner. Approve and rehearse the assisted path before release.

## Data and retention

[Database functions](../neon/deletion.sql) handle confirmation and finalization atomically in separate transactions. The [worker](../apps/web/lib/deletion-worker.ts) performs external work between them. Pending accounts remain disabled and retain the records needed to finish processing. A provider outage can delay final removal beyond the retry window.

| Tables in kdeck | Action |
| --- | --- |
| identities, accounts | Mark deleted and clear the password immediately. Finally delete the account, email, staff role, sign-in subject and identity. |
| sessions, challenges, integration_oauth_states | Delete at confirmation across account, Google, support, staff and desktop scopes. |
| licenses | Revoke immediately and clear device name and fingerprint. Delete the key hash, plan, quotas and license at finalization. |
| subscriptions, subscription_checks | Verify cancellation remotely for every plan, including past-due or locally cancelled subscriptions. Delete both tables' matching rows with the account. |
| user_cloud_connection_tokens | Attempt supported external revocations, retain encrypted credentials for failed retries and delete successful rows. Where no endpoint is configured, remove local credentials and flag manual disconnection on the receipt. |
| user_plugin_installs, user_device_connections, user_cloud_connections | Delete explicitly before removing the account because their foreign keys do not cascade. |
| ai_usage_log, integration_action_runs | Cascade on account removal. |
| checkout_orders | Bind order, account, amount, currency and plan server-side. Delete on purge or after 90 days from checkout. |
| deletion_codes, attempts | Consume the code on confirmation. Expire temporary proof and rate-limit keys after ten minutes. |
| deletions | Keep one pending job per account. Clear its account reference on completion. Expire the private receipt, timestamps, attempt count and exception flags 90 days after completion. |
| billing_receipts | Retain a hashed order reference and review timestamps for reconciliation for 90 days. Treat references as pseudonymous. An unmatched successful callback triggers support review without provisioning a buyer. |
| device_erasure | Keep a digest of a revoked desktop session for 90 days from confirmation to deliver a cleanup notice. This is a local policy choice aligned with the receipt window. |
| platform_config, packs, pack_tools, integration_plugins, integration_tools | Shared configuration and catalog remain unchanged. |

The scheduled sweep physically removes expired rows. Verify scheduler health and sweep lag. A completed receipt is inaccessible after its deadline even if the sweep is late. Third-party transactions, independent backups, exports and files created outside KDeck need separate handling.

## Billing, providers and operations

1. Keep sales paused. [Checkout](../apps/web/lib/paymob.ts) binds the intention order before returning the checkout URL. Authenticated callbacks and standalone cancellation remain available. Match legacy orders and the two missing subscription IDs recorded in the [migration guide](../neon/README.md) with Paymob before cutover. Never assign a payment by matching email alone.
2. [Cancellation](../apps/web/lib/paymob-subscriptions.ts) reads the subscription and checks provider ID and owner. A lost or duplicate response requires a read-back. Missing references, mismatched owners and unknown states stay pending. Verify late charges with Paymob, cancel or refund through authorized billing operations, and communicate through a verified channel. An old payment cannot attach to a new registration.
3. The [OAuth helper](../apps/web/lib/integrations/oauth/revoke.ts) covers GitHub, Notion, Kick, Linear, Slack, TikTok, Twitch and YouTube. Spotify needs manual removal. Test each enabled provider with disposable credentials and verify remote disconnection, including already-revoked grants.
4. Run [deletion.sql](../neon/deletion.sql) once on an existing auth schema and apply [runtime.sql](../neon/runtime.sql) in the same owner transaction. Fresh migration scripts include the schema. Verify authentication migrations separately, including Google scope if enabled. Use a restricted runtime login. Rehearse on isolated data first.
5. Configure the candidate origin, restricted Neon connection, auth and cron secrets, Resend sender and key, Paymob API key and callback HMAC secret, OAuth encryption key and enabled provider credentials including the Kick secret. Keep secrets out of source, logs and client builds. In staging, route email only to controlled inboxes.
6. [Wrangler](../apps/web/wrangler.jsonc) selects [worker.mjs](../apps/web/worker.mjs). Its five-minute trigger calls the protected maintenance route through the Worker self-binding with the deletion scope. It also expires rate limits and leaves general credit resets and session maintenance separate. One invocation claims one job for ten minutes. Concurrent workers skip locked jobs and finalization checks the lease. Retry delay grows from ten minutes to six hours. Verify capacity against expected traffic and monitor missed invocations independently. Avoid running a duplicate Vercel schedule.
7. Three attempts or 24 hours pending trigger review. Unmatched successful payments also trigger review. Resend alerts contain counts only. Failed sends are retried. A failed scheduled invocation or overdue count needs investigation even if no message arrived. Review restricted queue status, reconcile against provider records, fix the underlying issue and let the worker retry. Never force completion by deleting tokens or changing a local cancellation flag.

## Devices and recovery

The candidate clients revalidate about once per minute and on foreground or resume. A provisional 15-minute offline window limits control after the last successful check. A network failure does not erase desktop files. A confirmed deletion response (HTTP 410) stops Live and controls, revokes permissions, forgets phones and clears the current agent's credentials, OBS secrets, history, deck, context and media profile. These local profiles are shared within an OS user directory. Verify shared-PC behavior before shipping. An ordinary unauthorized response does not authorize erasing a desktop profile.

Reconnect devices during the notice window. For older pairings without an index, clear KDeck storage in Android Settings. If a desktop stayed offline, changed accounts or missed its notice, quit the agent, check for shared decks and remove the appropriate KDeck user data directory. Verify offline, expired-notice and shared-device cases on physical hardware. Legacy Supabase clients do not implement these guarantees.

Keep the paused Supabase source isolated. Before cutover, reconcile writes, pending requests and earlier soft deletions across both systems, including authentication, storage, logs and third-party grants. Retire old credentials and jobs. An owner must separately authorize any remediation of live data.

Record the actual backup, log and processor lifetimes and verify expiry with the operators. The 90-day receipt decision does not establish backup lifetime. Restore into quarantine with outbound calls, sign-in and jobs disabled. Compare restored UUIDs to a trusted current account inventory and pending queue, including legacy sources. Never reconcile by reusable email. Remove previously deleted records again and reapply pending blocks, invalidations and expiry before opening access. Validate control accounts and previous session rejection. A completed receipt no longer identifies a user. If an authoritative inventory or deletion history is unavailable, keep the restore isolated. Rehearse this procedure and approve the recovery evidence before release.

For rollback, stop intake and scheduling, preserve pending jobs and revocations, and fix forward against the migrated schema. Never roll back to code that grants access to disabled identities or recreates buyers. Completed provider cancellations and committed erasures cannot be undone by an application rollback.

## Verification record

- Disposable PostgreSQL 16 and mocked providers covered signed-out unlicensed, licensed non-subscriber, active and past-due accounts, scope and origin restrictions, rate limits, expired proofs, duplicate requests, token rejection, OAuth and payment failures, retry leases, support alert retry, retention, re-registration and a separate control account. A transaction with a temporary restricted role proved the grants, wrong-lease denial, final purge and rollback.
- Run `node --test neon/migrate.test.mjs` and `npm run test:neon -w apps/web` only with `KDECK_TEST_URL` pointing at disposable loopback PostgreSQL. Run `node --test apps/web/tests/maintenance.test.mjs release/validate.test.cjs` for the mocked scheduler and release gates.
- With local Next running at localhost port 3000, `node apps/web/scripts/test-deletion-ui.mjs` passed in Chrome at 320 and 1024 pixels. It intercepts API calls and checks explicit confirmation, private receipt reload, pending charges, completion, overflow and automated accessibility.
- On staging repeat the full flow with test mail, signed provider callbacks, OAuth grants, a paired phone and desktop during Live, an offline desktop and a restored backup. Confirm retries after provider failure, old credentials rejected, no inherited data after registration, support delivery and eventual expiry. Compare row counts for the test account and a control before confirmation, after disabling and after completion. Save only redacted results. The web deployment smoke tests above do not verify real billing or physical devices.

See [Google Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en), Paymob [authentication](https://developers.paymob.com/paymob-docs/developers/authentication-request-generate-auth-token-1), [intentions](https://developers.paymob.com/paymob-docs/intention-apis/create-intention), [subscription details](https://developers.paymob.com/paymob-docs/developers/subscription/subscription-actions/list-subscription-details) and [cancellation](https://developers.paymob.com/paymob-docs/developers/subscription/subscription-actions/cancel-subscription), [Kick OAuth](https://docs.kick.com/getting-started/generating-tokens-oauth2-flow) and [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/).
