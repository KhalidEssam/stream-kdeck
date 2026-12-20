# KDeck · Phase 0 release record

**20 December 2026 · Egypt · Production on hold**

The [implementation plan](google-play-fix-plan.md) covers launch preparation. This record tracks local changes and the evidence still needed for A1, A2, B1 and C1. No production deployment, live account mutation, payment, EAS update or Play submission was performed.

## Release identity

| Setting | Decision and evidence |
|---|---|
| Distribution | Egypt (EG) only, as requested. Play Console targeting remains unverified. |
| Candidate API and website | `https://kdeck.rwaq.app` matches `apps/web/wrangler.jsonc`. The migration guide describes a staged Neon snapshot with real customer information. No cutover approval. Do not treat it as a disposable test database. |
| Mobile project | Run Expo and EAS from `apps/mobile`. EAS reported `@khalid.dev/kdeck` with project ID `e422608d-551d-4484-8c73-52706be9e0f6`. The separate root Expo project remains intact. Its package hook rejects root EAS builds. |
| Android | Candidate package `com.khalid.kdeck`, version 1.0.0, local version code 1, update runtime 1.4.0. Confirm Console ownership and next unused version code. Keep native and Expo versions synchronized. |
| Build profiles | Android preview uses internal APK, preview channel and preview environment. Production uses AAB, production channel and production environment. The EAS production project variable list returned empty. No EAS setting was changed. |
| Desktop | Target Windows x64 and macOS x64/arm64 as configured in `apps/agent/package.json`. Installer availability, signatures and actual operating-system support remain unverified. Explicit preview packages use the preview update channel. Normal distribution defaults to latest and is held. |
| Operator, support and review | Phase 1B confirmed `support@kdeck.rwaq.app`. Phase 3 confirmed Rwaq Falak as KDeck’s operator. Developer account type, account creation date, Play verification, tester eligibility and reviewer fixture are pending. The transactional email sender is not an approved support contact. |

## What ships in this candidate

| Access | Behavior |
|---|---|
| Signed out or unlicensed | Existing-account password or email-code sign-in, desktop discovery, pairing and activation as applicable. The inactive-license screen offers desktop activation, another desktop and account switching. There is no free entitlement or new-account flow yet. |
| Licensed | Existing local tiles, commands, shortcuts, compatible workflows, media, trackpad and Live remain. Cloud plugins depend on the deployed catalog and provider credentials. No new purchase path is provided. |
| AI Pro and other AI users | Existing paid records are unchanged. AI tools, prompts, automatic shortcut generation and AI credit promotion are paused. The quota notice provides reset guidance if enabled later. Do not launch to paying users until the service and billing implications are addressed. |
| OBS | Ordinary app launch remains available. OBS controls, local WebSocket plugin setup, device credential writes and credential retrieval are paused. Disconnect and uninstall remain available at the service level. Revisit local credential storage in Phase 1. |

The shared policy is global for this code revision. Mobile changes also apply to iOS. Agent and API restrictions apply to other clients using the updated services. Older installed binaries and live deployments have not been changed. A coordinated rollout is required.

## Implementation map

- `release/kdeck.json`, `release/validate.cjs` and `release/validate.test.cjs` define the candidate identity, production hold and checks. Unapproved origins, development overrides and mismatched project, channel, runtime or package fail validation. The hold prevents standard production builds even if the correct origin is supplied. It does not revoke publishing access or protect unrelated deployment commands.
- `apps/mobile/eas.json`, `app.json`, `package.json`, `metro.config.js`, `src/lib/webBase.ts`, `src/services/discovery.service.ts`, `src/types/env.d.ts` and `.env.example` separate LAN development from release settings. Root `package.json`, `.easignore` and `apps/mobile/.easignore` guard the build entry point and archive. `apps/mobile/android/app/build.gradle` and `apps/mobile/plugins/with-android-release-signing.js` remove debug credentials from direct and generated release configuration.
- `apps/agent/scripts/build-release.js`, `scripts/write-env.js`, `src/nestjs.ts`, `package.json` and `.env.example` validate the API and package allowlisted settings in `dist/packaged.env`. Packaging no longer overwrites the developer's `.env`. Verify the actual packaged app loads these values before release.
- `apps/mobile/src/screens/LicenseGateScreen.tsx` and `DeckScreen.tsx` replace checkout prompts and the old browser helper `src/lib/webLinks.ts` was removed. `apps/agent/src/license/activation-dialog.service.ts` points to the existing key email. At the Phase 0 checkpoint Android had no setup, support, policy or deletion links. Phase 1B adds support and deletion. Future destinations need purchase-free layouts.
- `packages/shared/src/release-policy.ts` and `index.ts` supply guards applied in `apps/mobile/src/services/websocket.service.ts`, `src/components/DeckNavigation.tsx`, `SettingsSheet.tsx`, `GuidedTour.tsx`, `src/screens/AddTileScreen.tsx`, `apps/agent/src/websocket/ws.gateway.ts`, `apps/web/app/api/agent/[action]/route.ts` and `apps/web/lib/agent.ts`. Hidden tiles stay on disk. Mixed workflows are rejected before execution. Raw AI prompt and context logging was removed from `apps/agent/src/command/command.service.ts`.
- `packages/shared/src/oauth-endpoints.ts`, `apps/mobile/src/lib/oauth.ts`, `src/screens/PluginConnectionScreen.tsx` and `apps/web/lib/integrations/oauth/providers.ts` restrict browser launches to a requested provider and its expected callback. `apps/agent/src/integrations/cloud-integration-client.service.ts`, `apps/web/app/api/integrations/[slug]/oauth/start/route.ts` and `callback/route.ts` use `apps/web/app/integration-result/page.tsx` for mobile returns and callback errors. Users return to the app manually and existing polling checks connection status.

## Reproducing local checks

Run these checks from the repository root in PowerShell. They do not publish an update or submit a build.

```powershell
node release/validate.test.cjs
npm.cmd run typecheck -w apps/mobile
npm.cmd run typecheck -w apps/web
npm.cmd run build -w apps/agent
npm.cmd test -w apps/mobile -- --silent
npm.cmd test -w apps/agent -- --silent
```

Run `npm.cmd run test:neon -w apps/web` only against a disposable localhost PostgreSQL cluster via `KDECK_TEST_URL`. The tests create and remove their own synthetic database. Do not use the staged database or real mail credentials.

For a local preview export, use a fresh PowerShell session from the repository root. Leave development, purchase and upgrade overrides unset. Do not publish this export.

```powershell
Set-Location apps/mobile
$env:EXPO_NO_DOTENV = '1'
$env:EXPO_PUBLIC_KDECK_WEB_URL = 'https://kdeck.rwaq.app'
$env:KDECK_BUILD_PROFILE = 'preview'
node ../../release/validate.cjs preview
node ../../node_modules/expo/bin/cli export --platform android --output-dir dist/phase-0
```

For managed builds use the mobile directory and the matching environment. Configure the approved public API origin in the selected EAS environment before requesting a build. The production check `npm.cmd run check:release` must fail during the hold. See [Expo monorepo guidance](https://docs.expo.dev/build-reference/build-with-monorepos/) and [EAS environments](https://docs.expo.dev/eas/environment-variables/usage/).

## Evidence and remaining release gates

- **Passed locally** — four configuration tests, mobile and web type checks, desktop TypeScript build, mobile and desktop suites, and seven web test entries including the parent suite on isolated PostgreSQL 16. Tests include code verification, password sign-in, restore, logout, paired WebSocket dispatch, catalog filtering, disabled actions, plugin URL validation and rejected credential writes.
- **Archive and signing** — local EAS inspection of both profiles found no native Android files. Production archive inspection confirmed the release configuration, shared policy, OAuth endpoints and signing plugin were included. Checked file patterns for environment and signing files were absent. Isolated Android prebuild retained the candidate package and removed release debug signing. No upload key or signed AAB was inspected.
- **Bundle** — local Android Hermes preview contained the Cloudflare candidate, license recovery and authorization check. The Vercel host, pricing route, dashboard upgrade route and previous purchase labels were absent. A separate Metro check rejected production and allowed preview.
- [ ] Confirm the production account database, authorized cutover, license compatibility, email sender and OAuth callbacks. Reconcile the legacy deployment without redirecting real users prematurely.
- [ ] Verify developer identity, package registration, Egypt targeting, tester requirements, upload certificate, version code and production channel in the appropriate consoles. Establish a monitored contact and reusable isolated review environment.
- [ ] Exercise a signed internal install and matching packaged desktop agent with an authorized synthetic account. Record screenshots of sign-in, invalid credentials, discovery, QR approval, license recovery, paid controls, blocked tools and provider return. Confirm code login, password, session restore, sign-out and account mismatch. The quota screen is intentionally unreachable while AI is paused.
- [ ] Attach evidence to the release record before approving a production build. Review the other phases before publication. Keep `productionApproved` false until approval and update the hold regression test alongside that decision.
