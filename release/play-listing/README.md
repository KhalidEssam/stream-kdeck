# KDeck Play listing

This package covers Android `com.kdeck.app`, version 1.0.0 (2), runtime `1.6.0-play`. The default listing is English (United Kingdom). The app is a free download in Tools. KDeck’s public support contacts are [the website](https://kdeck.rwaq.app) and support@kdeck.rwaq.app.

## Artwork

- `icon.png` is the existing 512 × 512 KDeck icon from `apps/web/public/kdeck-512.png`.
- `feature.svg` is the editable artwork. `feature.png` is the 1024 × 500 RGB export. The controls illustrate local features.
- `01-practice.png` and `02-start.png` are unedited 1080 × 2400 captures of the Android preview interface from the API 35 and 36 test runs. They contain no account or pairing details. Recapture them if the Play interface changes.

## Play Console status

Play Console lists the default store listing, content rating questionnaire and Data safety form under changes awaiting submission. Only internal testing is active. The IARC summary showed ESRB Everyone, PEGI 3 and IARC Generic 3+. The existing target audience is 16 and older. Content ratings and target audience are separate settings.

## Data safety evidence

The CSV follows KDeck’s exported Play Console questionnaire. Check the [Google Play definitions](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) and the [disclosure worksheet](../../docs/google-play-phase-3.md) when features, providers or update settings change.

| Collection | When it happens | Evidence |
| --- | --- | --- |
| Name, email address and user IDs | Optional account use, including provider profile names | Mobile login, Google identity matching and Spotify account connection |
| App interactions | Optional connected actions | KDeck records action type, time and outcome |
| Crash logs and diagnostics | Automatic update checks can report a previous fatal error or failed update | Expo Updates Android FileDownloader request headers |
| Device or other IDs | Automatic updates and device security | EAS client ID, network abuse prevention and optional remote device identification |

These entries reflect the operator's confirmation that provider processing and user-directed transfers are the only external uses. QR scanning stays on the phone. The paired control channel encrypts command payloads between devices. Android sends authentication requests over HTTPS. The signed Android bundle has an existing-account login, and the separate web checkout is paused. Recheck sign-up paths before enabling checkout.

The [deletion page](https://kdeck.rwaq.app/delete-account) requires email proof and confirmation. It deletes the whole account. The optional Play question for deleting selected data while retaining the account is blank. The [privacy policy](https://kdeck.rwaq.app/privacy) and [terms](https://kdeck.rwaq.app/terms) took effect on 21 December 2026. Check retention and support delivery before a public submission.
