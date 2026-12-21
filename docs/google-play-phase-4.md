# Phase 4 · KDeck Android release evidence

**20 December 2026 · Egypt · Preview only · Production remains on hold**

**Scope** · This report covers the direct EAS preview package `com.khalid.kdeck`. The separate [Play internal configuration](google-play-internal.md) uses `com.kdeck.app` and runtime `1.6.0-play`. Even with matching version codes, the preview evidence cannot certify that build. Keep their evidence directories separate and pass `--play-internal` when verifying the internal package.

## Build identity

| Item | Evidence |
| --- | --- |
| App | KDeck 1.0.0, `com.khalid.kdeck`, version code **2**. Owner confirmed no prior Play uploads. Check all tracks again before upload. |
| Candidate | [kdeck.rwaq.app](https://kdeck.rwaq.app) · [Phase 3 deployment and disclosure status](google-play-phase-3.md) |
| EAS | [Preview build](https://expo.dev/accounts/khalid.dev/projects/kdeck/builds/8b784fd1-b6aa-455a-9015-ef7d934e3703) · profile `preview-aab`, environment and channel `preview`, store distribution, managed upload signing |
| Source | Isolated Git snapshot `aabbdfb0b2ededd011c1ca237bee91d375878cbd` from the mobile and shared worktree after web commit `a64c815`. Includes concurrent Live and remote work. The snapshot is separate from the main branch. Rebuild after changing shipped code. |
| Source archive | Local `.kdeck-play-evidence/2/source-final.zip` · SHA-256 `e8ba60e74230212aefe84add1c8864ef3afef22bbf4ff8741deae9c955486b41`. This identifies the frozen local inputs. EAS applies archive exclusions and generates Android through prebuild. |
| Runtime | `1.6.0` isolates the native networking and manifest changes from `1.5.1`. Older installs need a new binary. No OTA was published by this audit. The preview branch already hosts updates for multiple runtimes, including 1.6.0 and 1.6.0-play. |

## Android changes

- Pin code 2 in the release contract, Expo and Gradle. [Build checks](../release/validate.cjs) require the expected project, origin, runtime, channel and Google web client. Mask both legacy checkout overrides in the preview profile. Production remains disabled in [the release contract](../release/kdeck.json).
- The [config plugin](../apps/mobile/plugins/with-android-cleartext.js) writes the same policy to generated and checked-in Android. Limit the development scheme and unrestricted HTTP to debug variants. Disable [automatic backup](https://developer.android.com/identity/data/autobackup) and exclude app data from legacy backup, cloud backup and device transfer. Test actual restore on supported devices.
- [Network security configuration](https://developer.android.com/privacy-and-security/security-config) denies cleartext by default. The release [WebSocket client](../apps/mobile/plugins/KDeckLan.kt) maps eligible local destinations to reserved names under `lan.kdeck.invalid` after checking the resolved address. Only the WebSocket resolver can translate those names back into private or link-local addresses. Local traffic uses the paired protocol over WS. The network exception does not itself encrypt traffic or authenticate a desktop. HTTPS and remote WSS still require TLS. Test real discovery, address changes, connection loss, guest networks and remote relay before rollout.
- Keep camera optional for QR pairing and make camera, autofocus, Wi-Fi and portrait filters optional. Internet and network state support connectivity, Wi-Fi state and multicast support discovery. Keep the signature-protected internal receiver permission. Compared with the [earlier merge](google-play-submission-audit.md), remove overlay, broad read/write storage, vibration, biometric, fingerprint and nearby Wi-Fi permissions. Exclude microphone and advertising ID too.
- Local Gradle used compile SDK 37. Check [target SDK requirements](https://developer.android.com/google/play/requirements/target-sdk) on submission day. Reassess [local network permission](https://developer.android.com/privacy-and-security/local-network-permission) before targeting API 37. Exercise denial and recovery for both discovery and manual connections.

## Artifact checks

EAS finished successfully. The signature, bundletool validation, project and preview channel checks passed. The manifest matched the local merge on package, code, min SDK 24, target SDK 36, permissions, feature filters, backup references and exported components. The launcher is public. Google sign-in revocation and ProfileInstaller are permission-guarded. No debug flag or custom intent route was present. The embedded JavaScript includes the candidate origin and the checked legacy host, pricing, upgrade and Paymob API strings were absent. This static check cannot prove every runtime destination.

| Artifact | Result |
| --- | --- |
| `KDeck-2-preview.aab` | 98,690,819 bytes · SHA-256 `258d81ae41505641a03682423da94edf347c2339c2a126c8dcd9e4046abdb885` |
| Signing certificate SHA-256 | `33:1F:BF:3E:31:15:FF:06:EC:64:43:E2:DD:E1:E2:3C:FF:E7:4C:9B:C1:9D:44:71:77:87:AB:71:99:A0:29:44` · Play signing remains unverified |
| Diagnostics | AAB contains 60 native debug symbol entries and the obfuscation map. Retain the AAB, extracted `mapping.txt`, `signed-report.json`, `manifest.xml`, `local-manifest.xml`, `lint.txt`, `dependencies.txt` and EAS metadata. |
| Native packaging | Bundle requests 16 KB alignment. All 12 native splits produced locally by bundletool 1.18.3 passed `zipalign -c -P 16 4`. Local splits use a disposable QA certificate. Obtain Play-generated splits separately. |
| ELF inspection | All 29 arm64-v8a and 29 x86_64 libraries met 16 KB alignment. [Android's compatibility instructions](https://developer.android.com/guide/practices/page-sizes) call out these two 64-bit ABIs. The wider project check with `--all-abis` remains open. 19 of 29 libraries on each of armeabi-v7a and x86 have 4 KB alignment. Review those dependencies and 32-bit device coverage before changing ABI support. |

The local Android release manifest, Kotlin compilation and lint passed. Lint recorded 0 errors and 34 warnings. Two storage warnings point to permission removal directives. The remaining warnings cover resource naming, launcher icons, private and unused resources, manifest order, the back callback attribute and newer dependency versions. Review the saved lint report when updating these dependencies.

The offline release dependency report includes React Native 0.88.2, Play Services Auth 21.4.0, OkHttp 4.9.2 and Jitsi WebRTC 155.0.1. WebRTC resolves from the range `155.+`. Recheck the resolved version on rebuild. The report had no unresolved entries and no match for Play Billing, Google Mobile Ads or Firebase Analytics. This local dependency report does not establish what traffic SDKs send.

Mobile and web typechecks passed. Mobile passed 139 tests, desktop passed 387, and the release contract and Android plugin passed 8. The temporary PostgreSQL migration run passed 9 test entries. Account, Google sign-in and server lifecycle checks passed 17. These runs used the shared checkout with concurrent work. The archived mobile and shared files matched those sources after line-ending normalization at initial verification time. A later release test run after the separate internal profile was added passed 10 checks.

## Device matrix

| Environment | Observations |
| --- | --- |
| API 35 x86_64 · 16 KB | Confirmed `getconf PAGE_SIZE` returned 16384. The locally generated EAS splits cold-launched successfully. Deferred an update prompt and confirmed Files and Next changed the practice state to Files, track 2. The app cold-started again with Wi-Fi and cellular off. No crash buffer entries observed. The exact OTA ID loaded after restart was not established. |
| API 36.1 x86_64 · 4 KB | Cold launch showed free, practice and sign-in options plus policy, deletion, setup and support links. Practice calculator and playback changed state. Manual entry via keyboard reached the scan prompt using an isolated loopback WebSocket fixture. Two denials led to the Settings link. After granting permission there, Android reported access granted but the app still showed the denial. This preview needs a rebuild. No real pairing, camera frames or desktop commands were used. |
| API 37 x86_64 · 4 KB | Launched and reopened offline after force-stop. Practice worked offline. Android Back from practice returned to the launcher. In landscape with simulated tablet density, dark mode and 150% font, the practice deck still responded, the notification shade dismissed and the deletion link was reachable by scrolling. No crash buffer entries observed. |
| Pending | API 24, 32 and 33, physical phone and tablet, TalkBack, actual QR scanning and expiry, end-to-end free and paid controls, old agent behavior, Live teardown, OTA recovery, restore, lost connections and actual Play-generated builds. |

### Changes after the frozen build

The pairing screen now refreshes camera permission when returning to the foreground without asking again. Android Back from the practice deck returns to the start screen. These changes are outside the EAS snapshot. Mobile typecheck and 140 tests passed, including a new Settings return test. After uninstalling the preview splits on the API 35 emulator, a fresh local x86_64 release APK passed both paths. Two permission denials led to Settings. Granting permission and returning showed the scanner, and Android's camera service recorded a connection from KDeck. Back from practice returned to the KDeck start screen. This test used a simulated camera and a loopback fixture. No QR was scanned.

Local evidence is under `API35/qa-*` alongside `API35/local-qa.apk` (SHA-256 `6345553ab32ecdb3f70067cdefb03f01d1f553cf6cf28be9380622dd0854f398`). This diagnostic APK was built with the preview configuration, minification disabled, a disposable local signing key and the later working tree. Rebuild and repeat both paths on the intended Play package before clearing the issue.

## Reproduction

1. Use Node with workspace dependencies installed. Run `node --test release/android.test.cjs release/validate.test.cjs`, `npm.cmd run typecheck -w apps/mobile` and `npm.cmd test -w apps/mobile -- --silent`. Repeat the [cross-app checks](google-play-submission-audit.md#reproducible-checks) with synthetic local databases.
2. Set NODE_ENV to production, set KDECK_BUILD_PROFILE to preview-aab and load the preview-aab environment values from `apps/mobile/eas.json` for the current process. Run `gradlew.bat :app:processReleaseMainManifest :app:compileReleaseKotlin :app:lintRelease :app:dependencies --configuration releaseRuntimeClasspath` from `apps/mobile/android`. Compare a clean Expo prebuild in a disposable checkout. Keep native changes in the plugin and checked-in project synchronized.
3. From the repository root, run `python release/verify-android.py --manifest apps/mobile/android/app/build/intermediates/merged_manifest/release/processReleaseMainManifest/AndroidManifest.xml`. For the actual bundle, use Python 3.10+, a JDK and Android build tools on PATH. Use [bundletool](https://developer.android.com/tools/bundletool) to generate a default split set with a disposable QA signing key kept out of source control. Keep production credentials separate.
4. Run `python release/verify-android.py --bundle <preview.aab> --bundletool <bundletool.jar> --apks <test.apks>`. Save the generated manifest and report alongside the bundle. Compare the certificate to the managed upload certificate, then verify the separate Play App Signing certificate and OAuth registrations in Console. Follow the [16 KB guidance](https://developer.android.com/guide/practices/page-sizes) on the actual Play-delivered splits.
5. Keep bundles, screenshots, source archives and logs in private evidence storage. Local evidence under `.kdeck-play-evidence/2/` is ignored by Git. Copy approved evidence to the release archive before removing that directory.

## Release notes for review

Try KDeck with the practice deck, or pair a trusted desktop for free local app launch, media and trackpad controls. Existing account holders can sign in. Camera access is requested when scanning a desktop pairing code.

## Remaining release gates

- Obtain provider and legal approval for both public policy drafts. Resolve log and backup retention, deletion timing, support delivery and other outstanding [Phase 3 gates](google-play-phase-3.md). Verify any remaining legacy endpoints. Recheck all disclosure and consent flows against the shipped binary.
- On an isolated release test channel, verify incompatible updates are ignored, failed downloads recover, restart uses the expected bundle and embedded rollback works. Confirm flags and OTA updates cannot reintroduce checkout, expand data collection or enable held actions. Verify a real update from an older runtime, account session handling and local pairing migration.
- Before Play distribution, review the final dependency graph and Play SDK warnings, device catalog, Play App Signing, split alignment and internal testing results. Resolve pre-launch crash, ANR, accessibility and security findings. Re-run these checks against the production profile when authorized. This preview uses the preview update channel.
