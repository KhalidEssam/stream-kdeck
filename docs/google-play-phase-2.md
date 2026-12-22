# Phase 2 · Free controls and reviewer access

**Web checkpoint deployed · Egypt · Play production held**

The approved model lets people use a paired computer without creating an account. The existing licensed deck remains available by signing in. The [Phase 1B Cloudflare deployment](google-play-phase-1b.md) preceded this work. The setup page passed HTTP checks on Cloudflare. See the [deployment record](google-play-phase-3.md#release-boundary). Desktop and mobile distribution still require release verification.

## Access boundaries

| Path | How to enter | Available controls |
| --- | --- | --- |
| Practice | Choose **Try a practice deck** on the start screen. | Simulated app selection, three tracks, play, mute and volume. Nothing reaches a desktop. |
| Free | On a desktop without saved account credentials, choose **Free controls** on the phone. Approve the desktop QR pairing. | Files opens the home folder. Calculator launches the OS calculator. Media keys control playback, track selection, mute and volume. Trackpad allows mouse movement, clicks and scrolling. Matching V3.5 builds also support basic typing. |
| Existing license | Activate the desktop license in the tray. Sign in on the phone using the matching account and pair. | Existing custom deck, context shortcuts, keyboard, workflows, installed integrations, media sessions and Live subject to individual permissions. AI and OBS remain excluded. |
| Blocked | Stale license, mismatched identity, missing credentials or locked desktop. | No paid configuration or command execution. Unlock, revalidate, choose another desktop or switch account. |

The [shared policy](../packages/shared/src/schema.ts) defines allowed local messages and checks credentials separately from identity. [Desktop pairing](../apps/agent/src/websocket/pairing.service.ts) binds each trusted phone to an identity. A local identity derives from the desktop public key. Older trust lists without identity information require a fresh QR scan. The one-time code expires after two minutes. The desktop license remains intact.

The [gateway](../apps/agent/src/websocket/ws.gateway.ts) checks the active identity on each message. Local commands go to [fixed controls](../apps/agent/src/command/local-controls.ts), validated mouse input or individual typing events on compatible V3.5 builds. Local access excludes arbitrary paths, keyboard shortcuts, workflows, paid configuration, history, remote connections, Live and integrations. [Phone pairing](../apps/mobile/src/services/phone-pairing.ts) separates local and account keys. Free desktop address and trackpad preferences have distinct storage keys. Local pairing does not issue a server token. Forget all phones in the desktop tray to revoke remembered access.

## Local verification

- The [socket suite](../apps/agent/tests/ws.gateway.test.ts) uses loopback connections, one-time QR payloads and mocked system input. It covers app launch, media and mouse controls, refusal of nested commands, account mismatches, stale rights and cross-mode reuse. Real OS input and installed applications still need device tests.
- Mobile tests cover practice state and pairing key isolation. Type checks, desktop compilation and the Android Hermes export using the preview-aab profile passed. This export tests bundling only.
- [Browser checks](../apps/web/scripts/test-deletion-ui.mjs) covered the local setup page, purchase-link exclusion, deletion, accessibility and layout at 320 and 1024 pixels. They mocked account requests.
- [Database tests](../apps/web/tests/neon.test.ts) exercised reusable password sign-in, non-staff rights, ordinary license activation, local identity rejection and refusal to overwrite a review database. All data was synthetic.

## Preparing access for review

1. Use a resettable, isolated computer with an empty OS profile and no personal credentials, files or clipboard content. Keep a clean VM image for each reviewer. Provide a compatible signed desktop installer, or a supported isolated environment the reviewer can reach. The phone and agent need a network that permits local discovery or a direct LAN address.
2. The [fixture script](../apps/web/scripts/reviewer-fixture.ts) is for a local rehearsal. Start a fresh loopback PostgreSQL database named `kdeck_review_<suffix>` with the standard schema, auth and deletion migrations. Use only synthetic catalog data and an empty account table. Set server-only `KDECK_REVIEW_URL`, `KDECK_REVIEW_PASSWORD` and `KDECK_REVIEW_LICENSE` through a secret manager. The password needs at least 16 characters within bcrypt's 72-byte limit. The key uses the usual CS prefix and five groups of four random uppercase hexadecimal digits.
3. From `apps/web` run `node --import tsx scripts/seed-reviewer.ts`. This creates `reviewer@example.invalid` with ordinary password sign-in, a single unused license, no staff role and no subscription. It refuses hosted or populated databases. It never prints the password or license. Point the isolated test server and clients at each other. Restore a clean snapshot between test runs, then reseed with the same private credentials if required.
4. Before submission, provision a separate review identity accessible from the submitted build. Verify reusable password access, a resettable license binding and the approved test environment from another network. The synthetic fixture has no inbox. Use a separate controlled identity for deletion and email recovery testing. Supply login details and any static resource links privately in Play Console using [Google's app access guidance](https://support.google.com/googleplay/android-developer/answer/15748846?hl=en). Never publish credentials, a reusable QR code or access to a personal computer.
5. Verify signatures, architecture, version, download integrity, installation and first pairing before setting `KDECK_VERIFIED_WINDOWS_URL` or `KDECK_VERIFIED_MAC_URL`. The local Windows installers inspected predate free pairing. No compatible installer or reviewer secret was published.

## English walkthrough for an independent tester

1. Start with a clean install. Try the practice deck. Select Calculator, change tracks and lower the volume. Return to start.
2. Start an unactivated compatible agent, select Free controls and choose Pair a phone in the agent. Deny camera access once. Check recovery through Settings and return to scan a fresh code. Verify Files, Calculator, media keys and the trackpad. On V3.5, type into a focused test field and verify Backspace, Enter and Done. Lock the desktop, interrupt Wi-Fi and reconnect. Verify Forget all phones requires a new scan.
3. Use the isolated licensed desktop and the supplied credentials. Choose Sign in with an existing account, then password sign-in. Scan the desktop code. Check the custom deck, app launch, keyboard, integration permissions and Live approval. Stop sharing from the tray. Confirm a different account cannot use the same pairing.
4. Test desktop address entry when discovery fails. Verify disconnect, retry, sign-out, ordinary license recovery and account deletion with a disposable mailbox. Check that no Android destination offers checkout. Record supported versions, redacted screenshots and results. Resolve any inaccessible feature before submission.

The independent hardware walkthrough, signed downloads, hosted reviewer access, provider checks and Play Console entry remain open.
