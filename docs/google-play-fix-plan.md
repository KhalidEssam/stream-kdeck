# KDeck · Google Play implementation plan

**20 December 2026 · Phase 1B web deployed, Phase 2 in local testing, Google Play production on hold.** Finding IDs refer to the [submission audit](google-play-submission-audit.md). Check off work only after attaching evidence to the release record. Owners below are roles.

## Launch choice

The approved launch model is a **free download with usable local controls**. Give new users a small deck with app launch, media controls and trackpad on a paired desktop. Offer a clearly labeled interactive practice deck without a computer. Keep license sign-in for existing paid features. Leave new sales out of the Android flow. No card, countdown or fabricated license should be needed for free use.

If the goal is to sell AI or digital unlocks inside Android, schedule a separate billing project before showing purchase controls. [Payments FAQ](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en)

**Order** — start Phase 0 immediately. Run privacy remediation and access work in parallel against a shared feature list. Stabilize data flows before signing off policy copy. Complete hardening and a release build before closed testing. Begin developer verification and tester recruitment at the start.

## Phase 0 — Establish a reproducible release

**Release engineer, web and product · A1, A2, B1, C1**

See the [Phase 0 implementation record](google-play-phase-0.md) for the current configuration, file map, test results and outstanding sign-offs. The original audit describes the pre-fix snapshot.

- [x] Record Egypt as the intended market and keep the Cloudflare candidate on hold. Add build and packaging checks.
- [x] Verify the EAS project ID and archive contents, inspect the isolated native prebuild and remove debug signing from release.
- [x] Remove Android pricing and upgrade links, add license recovery and verify the preview bundle.
- [x] Enforce temporary AI and OBS exclusions at the mobile, agent and API boundaries. Verify with synthetic tests.

The following original work items remain open until the full exit evidence is available.

- [ ] **First pull request — production configuration.** Choose the API domain after verifying which deployment owns real accounts, desktop keys and provider callbacks. Treat `https://kdeck.rwaq.app` as a candidate. Compare `apps/web/wrangler.jsonc`, `apps/agent/scripts/write-env.js`, both app `.env.example` files, `apps/mobile/src/lib/webBase.ts` and EAS production environment. Fail release builds on a missing/unapproved origin, HTTP, dev IP override or project mismatch. Do not embed secrets. Verify compatibility before redirecting or retiring older deployments.
- [ ] Document building from `apps/mobile`. Confirm package `com.khalid.kdeck` in Console before locking it. Reconcile root and mobile Expo/EAS configuration without destroying unrelated projects. Inspect the EAS archive, native generation, channel, runtime, upload certificate and version-code source. Prevent accidental debug-signed uploads.
- [ ] **Second pull request — Play purchase paths.** In `apps/mobile/src/screens/LicenseGateScreen.tsx`, `DeckScreen.tsx` and `src/lib/webLinks.ts`, remove plan and upgrade actions, browser-error directions and overrides from the Play experience. Replace them with access status, quota/reset information and existing-account recovery. Make setup, support, legal and deletion pages linked from Android free of checkout navigation.
- [ ] List enabled capabilities for each tier, supported desktop OS, countries, operator, support inbox and reviewer environment. Pause shipping AI and OBS credentials until Phase 1 passes. Enforce any exclusion in the app, agent, API, existing tiles/workflows and remote catalogs. Start Console verification and testing eligibility checks now.

**Exit evidence** — one versioned configuration record, a packaged synthetic account signing in and pairing against its matching agent, and screenshots of the license, quota, auth and error states with no purchase path. Verify code login, password, session restore and logout. A route returning 405 is insufficient.

## Phase 1 — Protect data and make deletion effective

**Backend, desktop, mobile and privacy owner · D2, D3, S1, S2, R1**

### 1A · Stop unnecessary collection

See the [Phase 1A implementation and recovery record](google-play-phase-1a.md). Phase 0 is checkpointed at `da6335a`. The AI and OBS exclusions remain in effect.

- [x] Route AI reads through scoped consent, confirm each cloud send and remove sensitive diagnostics. Test grants, denial, expiration and cancellation locally.
- [x] Store OBS settings on the desktop and refuse cloud reads and writes. Check Windows storage with a synthetic credential.
- [x] Exclude device settings from both future Neon import paths. Rehearse counts, rollback and comparison on disposable PostgreSQL.
- [ ] Verify paired devices, protected storage across supported systems, backups, exports and log retention. Review and remediate any existing records with the privacy owner.

Original acceptance criteria follow. Keep each open until the relevant release evidence is attached.

- [ ] Remove raw prompts, context, claims and sensitive error bodies from logs. In `apps/agent/src/command/command.service.ts` route all AI context reads through `src/context/context-assembler.service.ts`, including fallback and workflow actions. Show source, intended operation, cloud destination and purpose before reading or sending. Let the user decline and continue local controls. Prefer a scoped preview and redaction for file and clipboard context.
- [ ] In `apps/agent/src/context/consent-store.service.ts`, consume once grants within the requesting action, scope longer grants to the user, device, pack, provider and purpose, and expire them on relevant state changes. Add a permission review and revoke action. Invalidate ambiguous existing grants. Test two consecutive actions, two phones, another account, reconnect, deny, timeout and revoke.
- [ ] Keep OBS secrets in protected agent storage, reuse `apps/agent/src/license/secure-storage.service.ts` where appropriate, and reject secret-bearing metadata at `apps/web/lib/agent.ts`. Update `apps/agent/src/integrations/connector.service.ts` and `apps/mobile/src/screens/PluginConnectionScreen.tsx`. Test with synthetic values and prove the value never reaches cloud requests, logs, backups or exported settings.
- [ ] Inventory legacy data by counts only. Plan a reviewed migration to remove historical secret fields, revoke/rotate affected credentials where warranted, and address previous log copies. Determine impact and any communication obligations with the privacy owner. Use dry runs and a tested recovery plan before touching real records.

### 1B · One deletion service for every account

See the [Phase 1B implementation and operations record](google-play-phase-1b.md). Phase 1A is checkpointed at `e78676f`. Egypt remains the intended market. The web checkpoint is live on Cloudflare. Android production remains on hold.

- [x] Implement shared public, dashboard and Android deletion entry points with fresh email proof, explicit confirmation and a private receipt.
- [x] Implement immediate access revocation, retryable billing and OAuth cleanup, transactional purge and 90-day receipt retention. Rehearse on disposable PostgreSQL.
- [x] Add device cleanup, offline limits, scheduler configuration and count-only support alerts for `support@kdeck.rwaq.app`.
- [ ] Verify the deployed scheduler and alert path, real provider sandbox responses, legacy records, backup recovery and paired physical devices before release.

The original acceptance criteria remain open until the staging evidence is available.

- [ ] Refactor `apps/web/app/api/dashboard/account/route.ts` into one server-side workflow shared by the dashboard and a new public `apps/web/app/delete-account/page.tsx`. Allow initiation from outside the app with no license, pairing or reinstall. Offer verified recovery/support for users who cannot sign in. Protect requests with recent identity proof, explicit confirmation, scope checks, rate limiting and request forgery defenses. Never accept a target account ID as authority.
- [ ] Explain license loss, subscription consequences, data erased, exceptions, timing and support before confirmation. Persist one retryable request per account. Acknowledge receipt without claiming completion. Disable access, invalidate account/device sessions and challenges, and stop active paired capabilities as clients reconnect. Set a bounded offline policy.
- [ ] Fix `apps/web/proxy.ts`, `apps/web/lib/paymob-subscriptions.ts`, cancellation and webhook routes. Keep cancellation and authenticated provider callbacks available during sales pauses. Reconcile active and past-due plans, provider IDs, already-cancelled responses, retries and out-of-order webhooks. Mark uncertain billing pending and escalate to support. Never report stopped charges based on a local flag. Prevent a later payment event from recreating an erased profile.
- [ ] Define a table-by-table purge using `neon/auth.sql` and `neon/schema.sql`. Revoke external OAuth grants when supported before deleting tokens. Remove states, connection metadata, installations, runs, usage, device data, identifiers, identity/email and account. Handle non-cascading references explicitly. Isolate only justified retained fields, set expiry and document backup aging, restored-data re-deletion and legacy Supabase coverage. Separate external retries from database transactions. Track failures with minimal identifiers.
- [ ] Register retries and monitoring in the actual production scheduler. A route in `apps/web/app/api/cron/maintenance/route.ts` alone does not prove scheduling. Confirm completion or explain exceptions through a verified channel. Test that the old profile stays gone and any permitted new registration cannot inherit its data.
- [ ] Add a shared account/help entry to auth, discovery, QR, license and settings screens. Link directly to the public deletion flow. For app-initiated deletion and session invalidation, disconnect control/Live, forget indexed per-account pairing keys and clear private cached state. Reconcile desktop grants, tokens, local profiles and trusted phones on next contact. Give explicit offline cleanup instructions. Keep ordinary logout, unpairing, subscription cancellation and deletion distinct.

**Exit evidence** — new automated tests beside `apps/web/tests/neon.test.ts` and desktop/mobile suites, plus a staging walkthrough. Cover an abandoned checkout without a license, active and past-due subscribers, paid non-subscriber, duplicate request, provider outage, late webhook, OAuth-connected account, signed-out user, offline desktop, restored backup and control account that must remain untouched. Compare before/after row counts, rejected old sessions and provider receipts. Keep secrets out of evidence.

## Phase 2 — Make first use and review repeatable

**Product, desktop and mobile · A1, A3, R1**

The [Phase 2 implementation and reviewer guide](google-play-phase-2.md) records the chosen access model, tests and remaining release work.

- [x] Separate desktop-local and licensed identities. Limit local execution to fixed app launches, media keys and trackpad input. Exercise the boundary over a paired socket.
- [x] Add free controls, optional practice, existing-account login, camera recovery and a purchase-free setup page locally.
- [x] Rehearse ordinary password login and desktop activation for a non-staff review account on disposable PostgreSQL.
- [ ] Verify signed compatible installers, publish the updated guide, provision isolated reviewer access and complete the independent walkthrough.

The original acceptance criteria remain open until the release evidence is attached.

- [ ] Define shared capabilities in `packages/shared/src/schema.ts`. Treat pairing identity, account status and paid rights as separate checks. Introduce an explicit device-local free identity if launching accountless. Preserve QR approval, account matching for paid mode and isolated free/paid storage. Never let missing or stale claims silently unlock a paid deck.
- [ ] Apply capabilities in `apps/agent/src/main.ts`, `src/websocket/ws.gateway.ts`, `src/websocket/pairing.service.ts`, command handlers and cloud APIs. Stop forcing activation for a free desktop. Filter outgoing configuration and reject disallowed actions at execution, including nested workflows. Preserve existing paid licenses and test expiration and account switching.
- [ ] Update `apps/mobile/src/screens/DeckScreen.tsx`, `AuthScreen.tsx`, `PairingScreen.tsx`, `PairPhoneScreen.tsx` and `src/services/phone-pairing.ts`. Provide free and existing-account paths, graceful camera denial, retry, change account, help and an interactive practice deck. Replace development-build prompts with consumer guidance.
- [ ] Publish verified desktop installers and a purchase-free setup page. Explain local Wi-Fi, supported OS, QR, permissions, desktop control, stopping Live, forgotten phones, and firewall troubleshooting. Only promise supported downloads. Make trial and credit claims consistent across both deployments.
- [ ] Prepare reusable, location-independent reviewer credentials without personal email, expiring OTP, payment or staff access. Provide a resettable isolated desktop/test environment or reproducible supported pairing path with full access to each real feature. Supply static resource URLs for any required non-text access material. Keep real pairing invitations short-lived. Do not give reviewers control of a personal computer. A practice deck or video supplements real access.

**Exit evidence** — an independent tester on another network follows English instructions from a clean install without developer assistance. Record first free action if enabled, paid login, activation, pairing, denied camera, lost connection, Live, optional integrations, quota and deletion. Resolve any inaccessible feature before submission.

## Phase 3 — Finalize disclosures and sensitive features

**Privacy owner, product, web and mobile · D1, L1, S3, R1, R2**

[Phase 3 implementation and data inventory](google-play-phase-3.md) · The review drafts for Rwaq Falak, Egypt are live on the candidate domain. Provider verification, legal approval and device evidence remain open.

- [ ] Publish `apps/web/app/privacy/page.tsx`, `apps/web/app/terms/page.tsx` and the Phase 1 deletion page at a stable public origin. Link from `apps/web/app/components/footer.tsx`, onboarding, account screens, desktop setup and settings. Use a dedicated layout without upsells for Android destinations. Verify 200 responses, readable mobile HTML, correct language, working contact and no sign-in to read the policy or find deletion. Repair or retire stale links on both hosts.
- [ ] Complete the [data inventory](google-play-submission-audit.md#data-safety-working-sheet) with actual processing agreements, vendors, geographic scope, receipt of support requests, retention limits, deletion timeline, exception handling and version date. Explain desktop context, Live, controls, token storage, update identifiers and third-party actions. Review terms for enforceability in launch countries. Record acceptance where needed. Do not use blanket terms acceptance as sensitive-data consent.
- [ ] If AI ships, implement input and output safeguards, restrict unsafe actions, and provide in-app reporting for viewer and clipboard results without automatically attaching private prompts. Assign a moderation owner, review queue, response timing and regression tests. If unresolved, exclude generation and its marketing everywhere. Evaluate Twitch chat and other user publishing separately. If the experience falls under [UGC policy](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en), meet applicable terms acceptance, moderation, reporting and blocking obligations before enabling it.
- [ ] Align OAuth starts and callbacks in `apps/agent/src/integrations/cloud-integration-client.service.ts`, `apps/web/app/api/integrations/[slug]/oauth/callback/route.ts`, `apps/mobile/app.json` and `apps/mobile/src/screens/PluginConnectionScreen.tsx`. Use a verified return destination, minimal scopes and authoritative status checks. Test provider approval, refusal, revocation, expired tokens, wrong account, browser return and disconnect. Require meaningful confirmation for consequential writes.
- [ ] Prove desktop control remains visible and revocable. Test local lock, backgrounding, multiple displays, loss of Wi-Fi, second phone, forgotten pairing and remote-action limits. Keep pairing and screen sharing explicit. Review remote commands, dynamic packs and OTA updates against [device policy](https://support.google.com/googleplay/android-developer/answer/16559646?hl=en).

**Exit evidence** — reviewed policies, a feature-by-feature declaration worksheet, consent recordings, confirmed contact route, report handling test and signed-off list of enabled providers.

## Phase 4 — Verify the actual Android release

**Android and QA · B1, B2**

[Phase 4 release evidence and device matrix](google-play-phase-4.md) · Android version code 2, preview only. Play production remains on hold.

- [ ] Reconcile `apps/mobile/app.json`, `apps/mobile/plugins/with-android-cleartext.js`, `apps/mobile/android/app/src/main/AndroidManifest.xml` and generated native output. Remove unjustified permissions at their source. Check camera and Wi-Fi hardware filters, runtime denial, backup/restore rules, exported components, HTTPS and the paired LAN exception. Keep development defaults out of production.
- [ ] Freeze a source revision. Run the [audit checks](google-play-submission-audit.md#reproducible-checks), release lint and all new lifecycle tests. Produce a non-debuggable signed AAB with an unused, increasing version code. Archive its hash, package, target SDK, certificate fingerprint, permission diff, native symbols, mapping files where applicable and release notes. Keep private keys and credentials outside the repo.
- [ ] Inspect the uploaded bundle and Play-generated APKs. Verify target API at submission, Play App Signing, 64-bit support, 16 KB ELF and ZIP alignment for every included ABI, and launch on a 16 KB device. Inspect dependencies and Play SDK warnings. Confirm no ad ID, microphone, overlay or broad storage requirement unless specifically justified and declared.
- [ ] Test minimum supported Android, API 32, 33, 35, 36 and 37 where supported, a physical phone and large screen. Exercise camera denial/recovery, QR expiry, manual address, permission changes, network loss, process death, notification shade, orientation, edge-to-edge, back navigation, keyboard, TalkBack, larger fonts, dark theme, startup offline, old agent, update and reinstall. Verify Live ends and keys are not silently restored.
- [ ] Test production Expo update channel isolation, compatible runtime, failed download, restart, embedded rollback and migration. Confirm server flags and updates cannot restore removed checkout, data flows or unreviewed code. Validate in Play internal testing and clear crash, ANR, security, accessibility and pre-launch report findings.

**Exit evidence** — release artifact report and device matrix tied to the exact version code, with every critical path passing. The local Gradle manifest and debug APK checks in the audit are preliminary.

## Phase 5 — Play Console and rollout

**Account owner, release manager and support · C1**

Capture dated evidence from Console. All account-specific items are unverified.

| Check | Required evidence |
|---|---|
| Developer identity | Correct account type, verified contact and identity, organization details or personal device verification as applicable, package registration, signing ownership, accepted agreements and current policy status. Check [Android registration](https://support.google.com/googleplay/android-developer/answer/16984799?hl=en) and [trader declaration](https://support.google.com/googleplay/android-developer/answer/17594752?hl=en) including the 1 February 2027 deadline. |
| Distribution | Confirm price choice before publishing, countries, supported devices and languages, export/region obligations and merchant/tax setup if selling. Avoid advertising a trial that cannot be started. |
| Privacy and safety | Enter working privacy and deletion URLs. Complete Data safety including creation methods, deletion, collection, sharing, purposes, optionality, encryption and SDKs. Reconcile active tracks with policy text and actual traffic. |
| [App content](https://support.google.com/googleplay/android-developer/answer/9859455?hl=en) | Supply App access instructions, IARC rating, target audience, ads and advertising ID answers where prompted, [health](https://support.google.com/googleplay/android-developer/answer/14738291?hl=en), [financial features](https://support.google.com/googleplay/android-developer/answer/13849271?hl=en), government, news and other applicable declarations. No health, lending or ad functionality identified. Confirm against release. Assess child-directed use, Families rules, external content, chat, AI and unrestricted access honestly. Complete any sensitive permission forms triggered. |
| [Listing](https://support.google.com/googleplay/android-developer/answer/9859152?hl=en) and [assets](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en) | App name up to 30 characters, short description 80, full 4,000. Select accurate category/tags, support email and website. Provide 512 × 512 icon, 1024 × 500 feature graphic, at least two genuine screenshots and any device-specific assets. Remove private data, check brand rights and declare AI-generated assets as applicable. State companion, LAN, camera, account, free limits, AI and paid dependencies prominently. |
| Review access | Put reusable credentials only in Console's restricted App access fields. Give numbered English steps for practice, full pairing, paid tools, Live, permissions, optional integrations and deletion. Include a disposable deletion fixture with automatic replacement so the next review still works. Rehearse before every release. |
| [Testing eligibility](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) | For personal developer accounts created after 13 November 2023, maintain at least 12 continuously opted-in closed testers for the preceding 14 days, then apply for production access. Collect real engagement, feedback and fixes. Check Console for account-specific requirements. Internal testing alone does not satisfy that gate. |

**Go/no-go meeting** — release manager verifies all applicable P0s closed, exclusions enforced, remaining P1 risks explicitly owned, review credentials retested, required Console tasks complete and support staffed. Record the AAB version, backend revision, compatible agent builds, public URLs, declaration version and test evidence. Recheck policy dates on submission day.

**After approval** — use controlled publication and limited initial distribution where available. Monitor login, pairing, crashes, ANRs, unexpected charges, deletion backlog and safety reports without collecting prompts or credentials. Stop expansion on a critical regression. Disable affected cloud features safely, preserve cancellation and deletion, and issue a corrected build with a higher code. Use staged rollout for eligible updates.

## Optional later phase — Sell through Android

If Android purchases are required, move this work before launch. Use supported Google Play Billing or a separately validated regional program. Define non-consumable desktop access and recurring AI entitlements, existing web-customer mapping and duplicate purchase prevention. Implement server verification, acknowledgement, restore, pending purchases, renewals, cancellation, grace, refunds, revocation and reconciliation. Link customers to the correct subscription manager, explain deletion versus cancellation and test the entire lifecycle with license testers before displaying purchase offers. Maintain Paymob reconciliation separately.
