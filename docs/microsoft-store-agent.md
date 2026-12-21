# KDeck for Windows

The reserved display name is KDeck. The x64 package launches KDeck Agent as a desktop tray application. Updates come through Microsoft Store. The Store build skips the standalone updater and leaves Windows firewall consent to the user.

## Product identity

From [Partner Center](https://partner.microsoft.com/en-US/dashboard/products/9MX3TGMFXKW7/overview), open Product management → Product identity. Copy these values exactly into a local JSON file at `apps/agent/release/identity.json`.

| JSON key | Partner Center field |
| --- | --- |
| `name` | Package/Identity/Name |
| `publisher` | Package/Identity/Publisher, including CN= |
| `publisherDisplayName` | Package/Properties/PublisherDisplayName |

Do not use the Store ID or reserved display name as a substitute for the identity name. The identity file needs no account credentials or signing keys.

## Build the MSIX

Use Windows x64 with the Windows 10 or 11 SDK, Node 22.23 or later and the full workspace installation, including the optional sharp package. The initial 1.0.0 build is staged at `dist/kdeck-msix-1.0.0`. Its agent package version is 1.0.0 and the standalone publisher configuration is omitted. It contains the tested agent and shared sources, with no developer environment files.

For a subsequent build, use a fresh copy of the workspace without developer environment files, set the staged agent package version to the target release, and omit the standalone build.publish configuration. In that staging directory, set KDECK_API_URL and KDECK_WEB_URL to the release origin, KDECK_AGENT_UPDATES_DISABLED to 1 and CSC_IDENTITY_AUTO_DISCOVERY to false. Install the locked dependencies and run the following commands.

```powershell
npm.cmd run build --workspace=apps/agent
npm.cmd test --workspace=apps/agent
Set-Location apps/agent
node scripts/build-release.js --win --x64 --dir --channel preview --publish never
```

From the main repository root, run the packaging tool against the staged directory.

```powershell
node apps/agent/scripts/package-store.cjs --source dist/kdeck-msix-1.0.0/apps/agent/release/win-unpacked --identity apps/agent/release/identity.json
```

The tool packs with MakeAppx, unpacks to a separate folder and compares the SHA-256 digest of each file. Use the final MSIX under `apps/agent/release/store/<version>/` only after the comparison succeeds. The separate `--preflight` option replaces `--identity` for a local check with a dummy identity. Never upload a LOCAL_ONLY package. The script does not install, sign or submit the app. See [Microsoft's MSIX checklist](https://learn.microsoft.com/en-us/windows/apps/publish/store-readiness-checklist).

## Draft justification for runFullTrust

KDeck is a Windows desktop companion for the KDeck mobile app. It runs in the notification area and uses an Electron and Node.js process with native Windows modules. It needs desktop access to send keyboard and pointer input, control media and application volume, launch user-selected applications, and share a selected display with a paired phone. Users pair by scanning a short-lived QR code. Internet access to the desktop requires separate opt-in from the tray and a phone paired to the same account. Users can stop sharing, disable remote access, forget paired phones or quit from the tray. The agent does not request administrator privileges.

## Verification before public release

The first local preflight passed 391 agent tests and a 794-file package round trip. The extracted app passed loopback pairing, reconnect, forgetting a phone, QR rendering, mouse and audio module loading, and synthetic video across two displays. Store detection was simulated for the server test. LAN discovery, firewall changes and desktop activity polling were suppressed. A free profile logged a plugin refresh warning.

Check the signed Store installation on a clean Windows profile with an actual phone. Test the network permission prompt, LAN discovery, pairing, local controls, licensed activation, remote opt-in, Live, locking, quitting and uninstalling. Verify that a Store update retains the pairing. Keep Google Play production and public download links unchanged until release approval.
