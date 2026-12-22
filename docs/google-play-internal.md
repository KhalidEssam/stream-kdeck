# KDeck Google Play internal test

Use the [KDeck internal track](https://play.google.com/console/u/0/developers/8487535644024278087/app/4973307334206845375/tracks/internal-testing?releaseType=defaultReleases) and the one-person **KDeck Internal** list. Keep the other apps’ tester lists unselected. Production stays on hold.

| Distribution | Android package | Build profile | Update runtime | Update command |
| --- | --- | --- | --- | --- |
| Play internal testing | `com.kdeck.app` | `play-internal` | Base runtime plus `-play` | `npm run update:play-internal` |
| Direct EAS APK | `com.khalid.kdeck` | `preview` | Base runtime | `npm run update:preview` |

Both variants use the EAS project `@khalid.dev/kdeck`, environment and channel `preview`, and the hosted KDeck API. The two Android packages can coexist and have separate local sessions. The iOS bundle identifier stays unchanged.

## Desktop setup links

The [Play internal update for runtime 1.6.0-play](https://expo.dev/accounts/khalid.dev/projects/kdeck/updates/46b4833b-1b97-4898-9f4e-242db60cc815) opens [the companion guide](https://kdeck.rwaq.app/app/setup) from **Desktop setup guide**. This route includes the installer, pairing instructions, support and policy links. The [public website guide](https://kdeck.rwaq.app/setup) uses the same content with the website navbar and footer.

Check the companion route with `node apps/web/scripts/check-play-pages.mjs --candidate`. On a Play test phone, confirm the installed update opens `/app/setup` before reviewing the in-app experience. Older bundles can still open `/setup` until the OTA takes effect. The direct APK uses a separate runtime.

## Build and update

From the repository root, run `node --test release/validate.test.cjs release/android.test.cjs` and the mobile tests. For each subsequent Play bundle, increment the Android version code in the release configuration, Expo app configuration and Gradle. Bump the base runtime when the native interface changes.

Run these commands separately from `apps/mobile` when a new build or an OTA update is intended.

```sh
eas build --platform android --profile play-internal
npm run update:play-internal -- --message "Describe the tested change"
```

The update command publishes JavaScript and assets immediately to compatible Android installs. Check that EAS reports the `preview` branch and the expected `-play` runtime. A new build embeds its own bundle and may already be newer than the last OTA update.

Before uploading an AAB to the internal track, run the following from the repository root with a local copy of bundletool and the JDK on PATH. The verifier writes a manifest and report next to the bundle.

```sh
python release/verify-android.py --play-internal --bundle <bundle.aab> --bundletool <bundletool.jar>
```

## Internal build 2

The [EAS build for 1.0.0 (2)](https://expo.dev/accounts/khalid.dev/projects/kdeck/builds/4ce268a7-4c63-4079-b78a-4ece42f98531) uses Android runtime `1.6.0-play`. The [Android preview update](https://expo.dev/accounts/khalid.dev/projects/kdeck/updates/35eb3538-7017-4d95-82b5-27abcbd53a31) was published after the embedded bundle to test delivery with the same app code. Expect the same interface after restart.

## Device check

1. Join the internal test using the selected Play account. Install from Google Play and open the Play copy of KDeck.
2. Choose Google sign-in with the Gmail already linked to KDeck. Reopen the app and confirm the session persists. Sign out and verify that the separate password test account works.
3. Open the app online. If **Update ready** appears, choose **Restart** and check that the session persists. A downloaded update can also take effect on the next cold start.

Google Cloud project `kdeck-pcstream` uses **KDeck Android Play** with the classical app signing certificate from Play Console and **KDeck Web** as the server audience. If the Play signing key changes, recheck the Android OAuth registration. The EAS upload certificate has a separate role in authenticating the bundle upload.
