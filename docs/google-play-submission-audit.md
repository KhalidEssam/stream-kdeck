# KDeck Android · Google Play submission audit

**20 December 2026 · HOLD production submission**

Scope is a first public phone release distributed broadly through Play. Reviewed the current working tree on top of `ab515fb`, including local changes, the desktop companion, web services, database schema, public pages and local Android artifacts. See the [phased fix plan](google-play-fix-plan.md) for owners, sequencing and acceptance tests.

**The first failure for a new user is access.** The app requires an existing account, desktop agent, QR pairing and a desktop license. The locally generated release bundle references a deployment missing the expected mobile route. The newer site has paused sales and offers no desktop downloads. Even a prepared reviewer account needs a way to exercise the paired features.

**Recommended launch model** — free Play download, a genuinely useful free local deck, and access to existing paid entitlements without Android checkout links. Google permits consumption-only apps, including paid companions. A free tier is a product decision. If a licensed-only launch is chosen, make the prerequisite explicit before install and still provide full reviewer access. Once offered for free, the same app cannot switch to a paid download. [Payments FAQ](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en) · [Pricing](https://support.google.com/googleplay/android-developer/answer/6334373?hl=en)

## Evidence and limits

Read-only public checks on 20 December. No sign-in, checkout, email, credential submission or real account deletion. The hostname in the local JavaScript bundle does not establish the environment configured in EAS.

| Check | [Cloudflare site](https://kdeck.rwaq.app/) | [Vercel site](https://kdeck-stream.vercel.app/) |
|---|---|---|
| Home | 200, purchases paused | 200, advertises free trial and required EGP 500 license, account creation and checkout |
| `/setup` | 200, Windows, macOS, iPhone and Android all unavailable | 200, download labels and purchase prompts. Installer validity unverified |
| `/privacy`, `/terms`, `/delete-account`, `/account-deletion` | All 404. Longer `/privacy-policy` and `/terms-of-service` also 404 | All 404, including links in the footer |
| GET `/api/mobile/session` | 405, consistent with a POST-only route | 404, incompatible with expected route at this path |

**Architecture** — `apps/mobile/index.js` loads `App.tsx` and `src/screens/DeckScreen.tsx`. Mobile session calls go directly to Next.js. Discovery finds the Electron agent on the LAN. The agent pairs, reports license state, executes commands and brokers AI and integrations. The web service uses Neon, Resend, Paymob and Gemini. Some desktop paths still support legacy Supabase. Deletion, consent and entitlement work spans all three apps.

## Release decisions

P0 means hold the affected release or disable the affected feature end to end. P1 means resolve before rollout or document why the risk does not apply. **Verify** means evidence is missing. These are triage decisions, not predictions of Google's review outcome.

| ID | Priority and basis | Finding and release condition |
|---|---|---|
| A1 | P0 · functionality | Pin the correct API, web and agent environment. Test a packaged clean install against one dataset and publish working, trusted companion downloads for every advertised OS. |
| A2 | P0 · payments | Two Android actions direct users to web purchases of functionality used on the phone. Remove steering for general distribution or implement an eligible payment path. |
| A3 | P0 · access | No working free onboarding or independent review path found. Choose and accurately describe access, and let reviewers reach every shipped feature reliably. |
| D1 | P0 · required | No working privacy policy found in-app or at checked URLs. Publish, link and reconcile with actual processing and Data safety. |
| D2 | P0 · account creation in scope | Android directs users to an account-creating checkout. Supply reachable in-app and outside-app deletion and actually delete associated data. |
| D3 | P0 · billing integrity if subscriptions exist | A local cancellation can succeed without stopping Paymob. Separate cancellation from pausing sales and verify external outcomes. |
| S1 | P0 · sensitive data | Desktop clipboard/context can leave the machine without the expected permission behavior. Raw content is logged. Fix or disable AI. |
| S2 | P0 · credentials | OBS passwords can enter cloud connection metadata. Keep secrets protected on the desktop and remediate historical records. |
| S3 | P0 if in scope · AI | Generated content reaches the phone or desktop clipboard. No in-app reporting path found. Resolve coverage and enforce safeguards or exclude generation. |
| R1 | P1 · remote control | Demonstrate informed pairing, revocation, safe command execution, screen-sharing visibility and secure transport. Hold any path that allows unintended control. |
| R2 | P1 · integrations | Default OAuth return scheme and Android registration differ. Verify every listed connector or hide it. |
| L1 | P1 · commercial terms | Broken or absent terms, stale setup guidance, inconsistent trial and pricing claims. Resolve before accepting customers. |
| B1 | P0 · artifact verification | Conflicting Expo projects, local debug signing and an unverified production bundle. Verify the actual upload before release. |
| B2 | P1 · Android platform | Minimize merged permissions, resolve device eligibility and validate native libraries, updates and release behavior. |
| C1 | Verify · Console | Developer eligibility, registration, declarations, listing, tester history, reviewer access and pre-launch results require Console evidence. |

## Access and commerce

**A1.** `apps/mobile/.env.example` and `apps/agent/.env.example` use Vercel. `apps/web/wrangler.jsonc` specifies Cloudflare and paused payments. The locally generated `apps/mobile/android/app/build/generated/assets/react/release/index.android.bundle` contained the Vercel host, both purchase labels and `/#pricing`, with no Cloudflare host found. `apps/mobile/src/lib/webBase.ts` only falls back to Metro during development. `src/lib/auth.ts` requires an HTTPS base in release. A GET cannot validate POST authentication. Confirm EAS environment, agent packaging, email links, provider callbacks and database identity together. [Play functionality policy](https://support.google.com/googleplay/android-developer/answer/9898783?hl=en)

**A2.** `apps/mobile/src/screens/LicenseGateScreen.tsx:31` opens pricing. `DeckScreen.tsx:1198–1209` sends exhausted users to AI Pro. `src/lib/webLinks.ts` supports overrides, pricing, dashboard upgrade and a browser-error purchase instruction. `apps/web/app/purchase-panel.tsx:54–82` creates a purchase session and Paymob order. No Play Billing dependency was found in `apps/mobile/package.json`. The license unlocks phone controls and credits fund phone-initiated AI. Treat both as digital benefits. A temporary pause or calling the product a desktop license does not resolve the links. Audit indirect links through legal, support, activation, authentication and fallback pages. Regional programs require separate eligibility and implementation review. [Payments FAQ](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en) · [US policy](https://support.google.com/googleplay/android-developer/answer/15582165?hl=en)

**A3.** `AuthScreen.tsx:90` asks for a licensed account. `apps/web/lib/auth/store.ts:79–94,122–127` creates new identities at checkout, while email codes require an existing identity. An abandoned checkout can leave an unlicensed account. `DeckScreen.tsx:856–914` gates the deck on sign-in, discovery, pairing and license. `apps/web/lib/agent.ts:15–42` activates with a key. Included credits on a paid plan do not constitute a free tier. Manual IP entry only replaces discovery. The invite in `apps/agent/src/websocket/pairing.service.ts` expires after 120 seconds. An emailed OTP, expired QR screenshot, private LAN address or video alone cannot provide repeatable access. [Reviewer access requirements](https://support.google.com/googleplay/android-developer/answer/15748846?hl=en)

## Privacy, terms and account lifecycle

**D1.** No policy access found in mobile authentication, pairing, license gate or settings, and no policy route or footer link in the current web app. Play requires a policy even for apps with no collection. Use a stable public HTTPS HTML page, available without sign-in, region restriction or visitor editing. Name KDeck and the listing entity, supply a monitored privacy contact, explain purposes, recipients, safeguards, retention and deletion. Keep the Console URL and in-app text consistent. Unexpected sensitive processing needs a separate in-context disclosure and affirmative choice before access. [User Data](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en) · [Disclosure guidance](https://support.google.com/googleplay/android-developer/answer/11150561?hl=en)

**D2.** Directing people outside the app to create an account counts. A prominent in-app link to a functional web request flow is acceptable. Provide that URL in Data safety too. Reassess applicability if all creation paths are removed, but keep deletion support for existing customers. [Deletion FAQ](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)

- `apps/web/app/dashboard/account/page.tsx` has a delete button. Its parent `dashboard/layout.tsx` calls `requireLicensed()` in `apps/web/lib/auth/session.ts`. Users without a license row can be redirected away. The mobile action list in `apps/web/app/api/mobile/[action]/route.ts` has no deletion action, and no mobile deletion link was found.
- `apps/web/app/api/dashboard/account/route.ts` attempts cancellation, revokes licenses, marks subscriptions cancelled, deletes sessions, clears password and sets `deleted_at`. It keeps the identity and unique email, which can also obstruct later registration. No account removal or broad purge is scheduled in `apps/web/app/api/cron/maintenance/route.ts`.
- `neon/auth.sql` and `neon/schema.sql` retain linked records including device identifiers, AI usage, installations, OAuth tokens, action runs and connection metadata. Some foreign keys cascade only on real deletion, others require explicit cleanup. Deactivation alone is insufficient. Separate and disclose any necessary retained billing, fraud or legal records with a reason and end date.
- `apps/mobile/src/lib/auth.ts` clears the session at logout. `src/services/phone-pairing.ts` stores separate account/desktop keys. Desktop trusts paired phones and caches license state. Define local cleanup, offline revocation and legacy-data handling. Never silently remove unrelated user files or desktop projects.

**D3.** `apps/web/lib/paymob-subscriptions.ts` returns normally when the provider ID or cancel URL template is absent. The caller can then report cancellation locally. `apps/web/proxy.ts` gates customer cancellation, purchase-session and all Paymob routes including webhooks while paused. `apps/web/app/api/paymob/subscription-webhook/route.ts` updates by payment references without an explicit deletion guard. Test retries, late events and missing configuration. Actual live subscription counts and provider configuration are unknown.

**L1.** Treat terms as a product and legal requirement for this business. A standalone ToS is not a universal Play submission field. Cover publisher and contact, eligibility, authority to control the computer, licensing and device limits, free limits, AI usage, acceptable use, third-party connections, renewal and cancellation, refunds, termination and deletion consequences. Have the operator approve applicable jurisdictions, consumer rights and retention. Correct the trial claim and `apps/web/app/setup/setup-client.tsx`, which omits QR approval and claims Android 10+ while the local native minimum is API 24.

## Sensitive features

**S1.** `apps/mobile/src/screens/DeckScreen.tsx:524–545` offers Deny, Allow Once and Always Allow. `apps/agent/src/context/context-assembler.service.ts:52–65` saves the returned scope. `consent-store.service.ts:32–51` grants by pack and provider, considers any saved grant valid, and does not consume a single-use grant. No production call to clear the session was found. Permanent grants persist to disk without account or phone scoping. The general reason text cannot guarantee that the user understands cloud transmission.

`apps/agent/src/command/command.service.ts:95–169` also reads the clipboard directly on fallback paths and logs raw prompts and assembled context. `apps/agent/src/ai/ai-router.service.ts` passes both to the backend. `apps/web/lib/ai.ts` sends them to Gemini and records per-user usage counts. Remove payload logging, close fallback paths and require explicit, revocable, purpose-specific choices. Inspect previous logs and backups under a controlled retention process.

**S2.** `apps/mobile/src/screens/PluginConnectionScreen.tsx:83–91` sends host, port and password. `apps/agent/src/websocket/ws.gateway.ts:505–521` tests OBS then passes that object to `apps/agent/src/integrations/connector.service.ts`. The API path in `apps/web/lib/agent.ts` stores the metadata as JSON in `neon/schema.sql:177–183` with no field-level protection evident. A masked input does not disclose cloud storage. Confirm whether any production records exist without printing secrets. Prefer desktop-only protected storage, a strict server allowlist and an explicit cleanup and rotation plan. This finding concerns the code path and does not establish a breach.

**S3.** `DeckScreen.tsx:489` displays results. Some actions write directly to the computer clipboard. The web AI function checks length, credit and provider success. No KDeck reporting action or dedicated moderation workflow was found. KDeck is a utility with generative tools. Confirm scope per enabled tool, including open-ended prompts and output destinations. For covered generation, prevent restricted content and accept reports inside the app. A mail link or default model settings alone are insufficient. Assess store-asset declarations separately. [AI content policy](https://support.google.com/googleplay/android-developer/answer/13985936?hl=en) · [Asset declarations](https://support.google.com/googleplay/android-developer/answer/17262077?hl=en)

**R1.** Existing protections include QR-based pairing, protected local keys, a paired message channel, desktop forget-all, a sharing tray indicator, lock and disconnect stops, phone background stop and a video-only WebRTC path. See `apps/agent/src/main.ts`, `src/streaming/screen-stream.service.ts`, `apps/mobile/src/hooks/useLiveStream.ts` and `src/services/live-session.ts`. Preserve these. Explain persistent control, monitor visibility, commands and how to disconnect on both screens. Test lock, lost phone, account changes, logout, deletion and stale offline claims. Require desktop-side authorization for sensitive actions, including shell, keystrokes, clipboard, cloud writes and remote packs. A mobile UI license gate is insufficient enforcement. [Device and Network Abuse](https://support.google.com/googleplay/android-developer/answer/16559646?hl=en)

`apps/mobile/plugins/with-android-cleartext.js` permits cleartext globally. `src/services/discovery.service.ts` accepts arbitrary manual hosts and a configured agent override. LAN transport uses `ws://` with application-layer protection. Do not infer plaintext payloads or certify full transit security from the scheme. Constrain destinations and exceptions, keep cloud paths HTTPS, review OBS remote hosts and test backup exclusions for SecureStore and cached addresses. Verify no remote configuration can silently change reviewed capabilities.

**R2.** `apps/agent/src/integrations/cloud-integration-client.service.ts:12` defaults to `kdeck://oauth/done`. The callback accepts it, while the local release manifest registers `exp+kdeck`. Polling could recover after manually reopening the app. Test return, cancellation, disconnect and provider revocation. Restrict browser starts and returns to approved destinations. The cloud executor has Twitch, GitHub and Spotify adapters. A provider configuration alone does not prove a working integration.

## Data safety working sheet

The [Phase 3 inventory](google-play-phase-3.md#data-safety-and-processor-worksheet) updates these original audit findings for free controls, held features and provider review.

Use this to prepare a declaration, then validate against both the uploaded build and production services. Play covers off-device data flows, including SDKs, across distributed versions. Assess service-provider and user-directed transfer exceptions individually. Ephemeral processing still needs evaluation in the form. Classify desktop-only collection separately from Android collection, and document both in the privacy notice. [Data safety instructions](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)

| Flow | Possible Play type and purpose | Evidence and remaining decision |
|---|---|---|
| Mobile login, email code, session | Email address, user IDs. Account management, security. Currently required | KDeck API, Neon, Resend for codes. SecureStore on phone. Verify edge IP logging, rate-limit records, support access and retention. Never log passwords, codes or session tokens. |
| Expo update checks before login | Device or other IDs. App functionality. Automatic when enabled | Installed `expo-eas-client` creates a stored UUID. `expo-updates` Android `FileDownloader.kt:900,1016` sends EAS-Client-ID. Confirm SDK version, diagnostics, retention and Expo's role. |
| Desktop activation, plans and usage | Desktop identifier, account IDs, purchases, interactions | `apps/agent/src/license/device-fingerprint.service.ts` derives a fingerprint from desktop MAC and hostname and supplies the device name. Paymob checkout is web-side. Determine which data Android transmits versus receives. Do not declare card entry based solely on a web checkout. |
| Camera, LAN controls and Live | QR input, paired identifiers, typed input, display and app metadata. Functionality | QR scan is local in reviewed code. No phone image upload or microphone capture found. Desktop supplies video. Assess unreadable end-to-end exchanges separately from any cloud forwarding, logs or reports. |
| AI actions | Other user-generated content, files/docs, messages or other categories according to actual providers. Optional | User input, clipboard, window, Git and project context may reach KDeck and Gemini. Confirm enabled providers, retention, model training terms and sharing basis. Logs defeat an assumption of memory-only use. |
| Connections and actions | User IDs, personal info, app interactions, user content, messages as applicable. Optional | Provider accounts, scopes, OAuth tokens, action parameters and run history, plus OBS metadata. Verify exact providers and revoke/delete behavior. Review provider-specific user data obligations. |
| Support, diagnostics and reports | Email, submitted text, diagnostics when sent | Inventory CDN, crash, support and future reporting tools. No obvious ad SDK, ad ID permission or independent analytics SDK seen in the inspected app. Verify transitive SDKs and release traffic. |

No basis for a blanket “no data collected” claim. For each row record trigger, required or optional, data type, purpose, collected/shared decision and rationale, storage, deletion, vendor role and evidence. Confirm encryption across all applicable paths before attesting. Keep the declaration, policy, prompts and support answers aligned.

## Android and Play Console

**B1.** Root `app.json` names `com.khalid.dev.controlsurfaceplatform` and a different EAS project. Root `eas.json` uses remote versioning and auto-increment. `apps/mobile/app.json` names `com.khalid.kdeck`, version 1.0.0 and runtime 1.4.0. `apps/mobile/eas.json` selects local versioning, production channel and app bundle without an explicit increment. Both ignore configurations exclude Android directories at their respective paths. Inspect the actual EAS archive and generated project. `apps/mobile/android/app/build.gradle:108–123` signs local release with debug credentials. This does not establish EAS signing. Confirm package ownership, upload key, Play App Signing and unused version code. [Package registration](https://support.google.com/googleplay/android-developer/answer/16984799?hl=en) · [Signing](https://support.google.com/googleplay/android-developer/answer/9842756?hl=en)

**B2.** Local release manifest merge succeeded. Target 36 meets the current phone floor, compile SDK 37, min 24, version code 1. The local manifest includes CAMERA, INTERNET, ACCESS_NETWORK_STATE, ACCESS_WIFI_STATE, CHANGE_WIFI_MULTICAST_STATE, NEARBY_WIFI_DEVICES with neverForLocation, VIBRATE, SYSTEM_ALERT_WINDOW, READ/WRITE_EXTERNAL_STORAGE capped at 32, USE_BIOMETRIC, USE_FINGERPRINT and an app-private receiver permission. Remove unnecessary overlay and storage access, justify remaining SDK permissions and test denied states. No RECORD_AUDIO, AD_ID, location, QUERY_ALL_PACKAGES, Android AccessibilityService or broad media access observed in that merge. Desktop input control does not imply Android accessibility use. The debug-only ACCESS_LOCAL_NETWORK entry was absent in release. Plan permission handling before targeting 37. [Target SDK](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) · [Sensitive permissions](https://support.google.com/googleplay/android-developer/answer/16558241?hl=en) · [Local network](https://developer.android.com/privacy-and-security/local-network-permission)

The existing arm64 debug APK passed `zipalign -c -P 16 4` and all 30 inspected native libraries had minimum LOAD alignment of 16 KB. Verify all release ABIs and Play-generated splits on 16 KB devices. Debug badging implied camera, Wi-Fi and portrait constraints. Check the production device catalog, tablet layout, QR eligibility and restore behavior. Expo updates run on launch and foreground. Verify channel isolation, native runtime compatibility, rollback and policy parity. [16 KB guidance](https://developer.android.com/guide/practices/page-sizes)

**C1.** No authenticated Play Console, EAS production configuration, signed upload bundle, device session or production database was inspected. Production eligibility and existing declarations are unknown. Use the [Console checklist](google-play-fix-plan.md#phase-5--play-console-and-rollout). No app submission, production mutation or purchase was performed.

## Reproducible checks

| Check | Result |
|---|---|
| `npm.cmd run typecheck -w apps/mobile` and `npm.cmd run typecheck -w apps/web` | Both passed on rerun. Initial mobile TS7031 in TrackpadScreen was absent after that file changed during review. Recheck the frozen commit. |
| `npm.cmd test -w apps/mobile -- --silent` | 84 passed in 10 suites |
| `npm.cmd test -w apps/agent -- --silent` | 351 passed in 45 suites |
| `node --test neon/migrate.test.mjs` and `npm.cmd run test:neon -w apps/web` | 8 and 6 passing Node test entries respectively, including parent suites. Temporary isolated PostgreSQL 16 with synthetic fixtures. No end-to-end erasure or live provider cancellation proof. |
| `apps/mobile/android` · `gradlew.bat :app:processReleaseMainManifest` with production NODE_ENV | Successful local merge and JS bundle. Inspect `app/build/intermediates/merged_manifest/release/processReleaseMainManifest/AndroidManifest.xml`. Repeat against the eventual EAS artifact. |
