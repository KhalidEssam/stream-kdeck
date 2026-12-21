# KDeck UI and UX audit

## Verdict

The old homepage looked like a generic subscription storefront. A buyer saw two checkout forms, three metrics and six matching feature cards before seeing a single programmable key. The strongest parts of the product were already present on the phone. Context shortcuts, automatic discovery and customizable tiles gave KDeck a clear identity. The redesign puts those controls first.

**Baseline design health was 22/40. Technical health was 10/20.** Both are expert evaluations using the Impeccable rubrics. The release review below distinguishes observed behavior from untested workflows. No user interviews were conducted.

## Scope and method

The review covered public web pages, account and staff layouts, React Native screens and shared controls, and Electron activation and connection windows. A visual and source review and an independent Impeccable detector scan were compared with live browser checks. Signed-in pages and connected-device workflows received source review. Live checks covered the public site and Android sign-in. The review used synthetic examples for personas.

The baseline detector reported no primary findings and one advisory about `.hero-grid-bg` in `apps/web/app/globals.css:1340`. The empty grid layer had no reliable height. Manual review caught higher-impact issues missed by the scanner. The post-change detector returned an empty array. This scanner does not validate native assistive technology. Live overlays were unavailable in the installed CLI.

### Technical review

| Dimension | Baseline /4 | Evidence and response |
|---|---:|---|
| Accessibility | 2 | Auth placeholders measured 2.29 to 1. Native labels, contrast, focus and adjustable volume actions were revised. |
| Performance | 2 | The add button ran an 8-second timer and rearrange motion looped continuously. Removed the timer and limited movement. The web preview loads the player on demand and keeps a static fallback. No field performance data was available. |
| Responsive design | 2 | Six cramped tabs and unscrollable sheets. Pickers now scroll, settings and pairing have scroll containers, and table overflow stays local. |
| Theming | 2 | Repeated purple and gray values drifted across mobile screens and dialogs. Web variables, a native palette and shared desktop styles now follow the [brand guide](kdeck-brand.md). |
| Visual patterns | 2 | Metrics, duplicated checkout and repetitive cards displaced the product demo. Replaced with a preset preview, progressive disclosure and one form. |
| **Total** | **10/20** | **Acceptable, with significant work required at baseline** |

### Usability review

| Nielsen heuristic | Baseline /4 | Key observation |
|---|---:|---|
| Visibility of status | 3 | Connection and checkout progress were visible. The credit meter showed usage beside a remaining count. |
| Match with the real world | 2 | “Spam” and internal output modes obscured actions. |
| User control | 2 | Rearranging had Cancel. Pack selection lacked Back. |
| Consistency | 2 | A free trial promise led to a license-only setup guide. |
| Error prevention | 2 | Misleading renewal total and immediate removal of custom tiles. |
| Recognition | 2 | Unnamed trackpad and settings controls, indistinguishable navigation states. |
| Efficiency | 3 | Context shortcuts, discovery and reusable workflows are strengths. |
| Minimalism | 2 | A license form and three credit metrics competed with the product. |
| Recovery | 2 | Retry and manual connection existed, but downloads led nowhere. |
| Help | 2 | A guided tour and setup steps existed but the install path was incomplete. |
| **Total** | **22/40** | **Acceptable, with significant usability gaps** |

The baseline cognitive-load checklist failed four of eight checks. Single focus, chunking, sequence and choice count were weak. Recognition through tile labels, grouping by task, progressive disclosure of AI billing and visible connection feedback helped. In the original 1265 × 712 web view both hero actions were below the fold.

- **Jordan, first-time buyer** followed “Download free trial” into dead links. The guide now exposes availability before the install steps. Real release links are still needed.
- **Alex, power user** had to identify six compressed categories and could lose a custom workflow from the deck menu. The two pickers share scrollable tabs, and removal now asks for confirmation.
- **Sam, low-vision operator** encountered faint sign-in text and unlabeled controls. Persistent labels and selected states improve orientation. Verify custom tile colors and physical-device screen readers before claiming full coverage.

## Prioritized findings

Baseline locations refer to the source before this pass. Counts are one P0, four P1, four P2 and one P3.

| Priority | Original location | Impact and resolution |
|---|---|---|
| P0 | `apps/web/app/setup/setup-client.tsx:13–55,100–106` | Six anchors led nowhere. The setup view now accepts four public HTTPS destinations and displays Unavailable for missing ones. **Release still blocked for web downloads** until distribution URLs exist. |
| P1 | `apps/web/app/page.tsx:54`, `landing-client.tsx:162,232`, `purchase-panel.tsx:215` | Two forms lost selection and a one-time charge looked recurring. One form now separates first payment and renewal. Signed-in license holders get the upgrade path. |
| P1 | `apps/mobile/src/screens/AuthScreen.tsx:74–193,223–247`, `apps/web/app/globals.css:932,1229` | Low contrast obscured inputs, sign-in alternatives and hovered web buttons. Added visible labels and higher-contrast colors. |
| P1 | `apps/mobile/src/screens/DeckScreen.tsx:956–1017`, `AddTileScreen.tsx:113–128` | Small unnamed controls and truncated tabs blocked recognition. Added names, selected states, larger targets and shared scrolling tabs. |
| P1 | `apps/mobile/src/screens/DeckScreen.tsx:750–753`, `components/TileGrid.tsx:49–67` | Removal was immediate and edit mode changed hook order. Added confirmation to the tile menu and kept hooks unconditional. |
| P2 | `apps/mobile/src/screens/OnboardingScreen.tsx:100–132` | No back path and raw output codes. Added Back, selection counts and human-readable destinations. The guided tour waits for onboarding. |
| P2 | `apps/web/app/dashboard/page.tsx:6–41`, `dashboard-actions.tsx:13–17` | Meter and label disagreed. Copy could report success without writing. Meter now reports remaining credit and copy errors offer recovery. |
| P2 | `apps/mobile/src/components/PeekFab.tsx:62–80`, `AppTile.tsx:132–154` | Repeated motion distracted from live tasks. Removed the reminder loop and bounded edit feedback. |
| P2 | `apps/web/app/components/footer.tsx:12–23` | Resend led to a payment status page. Replaced with a license link. Removed links to absent Terms and Privacy pages. Publish verified policy destinations before restoring them. |
| P3 | `apps/agent/src/network/connection-info-dialog.ts:42–108` | Two copy actions for the same first address and a crowded fixed window. Each address now has a single copy control and feedback. |

## Release checks

Start the web app with `npm run web`. In another terminal run `npm run audit:ui -w web`. Chrome is the default. Set `KDECK_BROWSER` for a different installed Chromium channel and `KDECK_AUDIT_URL` for another local origin. The audit expects an anonymous session. It checks page loads, horizontal overflow, menu dismissal, preset switching, player loading, billing selection and axe results. It submits no forms.

| Check | Result |
|---|---|
| Production build and TypeScript | Web build passed. Web, mobile and desktop type checks passed. |
| Public web | Home, setup, login, staff login, checkout success and failure fit 320, 390, 768, 1024 and 1360 px. Axe returned zero violations at 390 and 1360 px and on expanded pricing. This is a sample, not certification. |
| Pricing | Local configuration displayed EGP 700 today and EGP 200 per month, or EGP 2,000 today and EGP 1,500 per year. No purchase was made. |
| Motion | Tested reduced-motion SVG fallback and dynamic Remotion player in Chrome. Presets are examples, not connected sessions. |
| Native | Android x86_64 debug build passed. Inspected code and password sign-in on a read-only emulator. 39 mobile tests and two agent connection-dialog tests passed. |
| Database | The separate Neon integration suite needs a local PostgreSQL test URL in `KDECK_TEST_URL`. It stopped before database setup because that variable was absent. |

### Remaining work in order

1. **P0 · /harden** Supply and exercise `KDECK_WINDOWS_URL`, `KDECK_MAC_URL`, `KDECK_IOS_URL` and `KDECK_ANDROID_URL` in the web environment. Check the actual install, key delivery and first pairing on each supported platform.
2. **P1 · /audit** Exercise authenticated license, staff, renewal and cancellation flows using test accounts and a payment sandbox. Verify the already-licensed account path when signing in during checkout. Confirm publication destinations for policies.
3. **P1 · /adapt** Check TalkBack, VoiceOver, large type, rotation, compact presets and bright custom artwork on paired devices. Test drag reordering, shortcut visibility, audio switching and recovery after disconnect.
4. **P2 · /polish** Validate desktop window scaling and keyboard navigation on Windows and macOS. Check remaining legacy icons and secondary sheets against the guide. Repeat the audit on the same fixtures before assigning a new heuristic score.
