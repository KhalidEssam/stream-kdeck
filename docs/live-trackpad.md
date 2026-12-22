# Live Trackpad

Install the matching desktop agent and a new mobile build (Expo runtime 1.4.0). Older clients cannot pair or send input. The Android debug APK uses Metro. Run `npm run mobile` from the repository root for development, and `npm run agent` in a second terminal.

## Open the project before pairing

The terminal QR launches the KDeck development build. Expo Go cannot open its `exp+kdeck://` link. The QR inside the desktop agent is a private pairing code. Only scan it on the **Pair this phone** screen in KDeck.

1. On Android, install `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk` for a compatible device. Launch **KDeck** and choose **Enter URL manually**. Enter `http://<PC LAN IP>:8081`, using the actual Metro port if different.
2. To choose a launcher from either phone, visit `http://<PC LAN IP>:8081/_expo/loading` in the phone browser. Choose **Development Build** if the matching KDeck app is installed. **Expo Go** can preview the project with a compatible SDK, but cannot run Live.
3. Sign in to KDeck. If discovery is unavailable, use **Connect manually** with the agent address, usually `<PC LAN IP>:3001`. This is separate from Metro. When the app asks to pair, point its scanner at the desktop agent.

## iPhone development

Live requires a KDeck iOS binary built with WebRTC. Expo Go and older development builds without WebRTC can launch the app, but tapping Live will show a build requirement. Pairing still requires native crypto and camera support. Reloading JavaScript cannot add native modules.

On a Mac with Xcode, run `npm run ios --workspace=apps/mobile -- --device` from the repository root to compile locally for a connected iPhone. Alternatively, from `apps/mobile`, use `eas build --platform ios --profile development` for an Expo cloud build. Install the signed build on the registered iPhone, start Metro with `npm run mobile` at the repository root and open the project in KDeck.

## Pair a phone

1. Sign in on the phone and connect both devices to the same local network. Use the same KDeck account if the agent is activated.
2. The agent displays a QR code on startup when no phones are paired. Use **Refresh QR** to replace it or choose **Pair a phone** from the tray to reopen it. If discovery fails, enter an address from the same window on the phone.
3. Allow camera access and scan the QR code inside KDeck. Each code grants control and screen access to one device, expires after two minutes and is invalidated when the window closes. Keep the code private.
4. To remove access, choose **Forget all phones** in the tray. This disconnects active clients. Every phone must pair again.

## Use Live

On a licensed V3.5 phone, tap **Live** on Home or Deck. You can also open **Trackpad** from the Deck menu and tap **Live**. The primary display appears first. Only one paired phone can view a screen at a time. By default, swiping moves the existing cursor and tapping clicks at its current position. The keyboard stays available throughout.

Tap **Direct touch** below the preview, or the finger icon in fullscreen, to click what you see. Violet indicates that it is on. Tap twice to double-click, swipe to position the pointer, or hold for half a second and drag. A two-finger tap right-clicks between your fingers. A parallel two-finger swipe scrolls at that point. Pinch zoom still changes the phone preview. Tapping the black margins does nothing.

Direct touch follows display switches, including while rotated. Tap the same control to return to relative trackpad movement. Ending Live resets this choice. The control appears only with an updated agent that supports Direct touch.

- **Fullscreen** opens automatically when you turn the phone sideways with auto-rotation enabled. The expand icon requests landscape even with Android rotation locked. Controls collapse after five seconds. Tap the three dots to bring them back. The arrow collapses them manually. Tap the shrink icon or press Android Back to leave fullscreen. A swipe from the system edge brings back Android’s bars temporarily.
- **Zoom** by pinching with two fingers. In trackpad mode, the preview follows the PC cursor as you swipe or move a physical mouse. It stops panning at the display edges, and any axis that fits stays centered. With Direct touch or an older agent, move the center of the pinch to reposition the image manually. Tap **Fit** to reset, opening the three dots first if needed. Zoom ranges from 1× to 4× and affects only your phone. Two fingers moving together still scroll the PC, and a two-finger tap still right-clicks.
- **Follow cursor** is on by default each time you start Live with multiple available displays. Move the cursor across a shared edge using the trackpad or your PC mouse. The preview follows the cursor onto the new display, resets zoom and keeps the same video connection. The cursor stays where it crossed. If the cursor is already on a secondary display when Live opens, the preview follows it there. A brief movement across the edge and back is ignored.
- **Pin a display** by opening the numbered monitor icon and turning off **Follow cursor**. Choose a display by name and resolution. A manual switch briefly reconnects video and resets zoom. Once connected, the cursor moves to the center of the selected display unless it is already there or you are dragging. If automatic capture fails, the original display stays selected and you can try enabling **Follow cursor** again. If you plug in or disconnect a monitor, restart Live to refresh the list.

On Android, install the V2 development APK over the existing KDeck debug build to get native landscape and immersive system bars. Older clients still have a full-window layout and can rotate with the OS. Metro reloads cannot add the native view.

The tray icon gains a red dot during capture. To end video, tap **Stop**, select **Home** or **Deck**, background the app, or select **Stop sharing screen** in the tray. Android Back leaves fullscreen first, then closes Live. Locking or suspending the PC stops capture. Video does not resume automatically. Stopping video leaves a paired phone's input controls available. Use **Forget all phones** to revoke those controls.

If the deck connects but video fails, check screen-recording permissions on macOS and make sure the network allows direct peer traffic. The LAN WebRTC configuration has no relay or STUN server. See [remote access](remote-access.md) for the hosted pilot. A firewall or Wi-Fi client isolation can block video separately from the deck connection. The agent cancels a stalled handshake after 20 seconds or a missing heartbeat after 12 seconds.

## Implementation and checks

- `packages/shared/src/paired-channel.ts` uses TweetNaCl authenticated boxes over the existing LAN WebSocket. Discovery and the initial public handshake remain visible. Device keys are stored using Electron safeStorage and Expo SecureStore. Each direction uses a fresh random nonce prefix per connection and an ordered counter. The QR code pins the desktop public key and provides the one-time invitation. Device trust is separate from account matching.
- `apps/agent/src/websocket/pairing.service.ts` authenticates the socket before the gateway publishes deck state or accepts commands. `apps/agent/src/streaming/screen-stream.service.ts` owns the capture window. Its isolated renderer sends video only, with a maximum of 1280 × 720 and 30 fps. No screen frames go through NestJS.
- `apps/mobile/src/services/live-session.ts` receives WebRTC video. `apps/mobile/src/screens/TrackpadScreen.tsx` retains the gesture responder above a non-interactive video view.
- After `npm run build --workspace=apps/agent`, run `npx electron apps/agent/scripts/test-live.cjs` to check protected storage and receive a frame from a synthetic window in Electron. This uses a temporary profile.
- For a physical-device check, verify QR pairing, restart both apps, test a two-monitor PC with its primary display second in the device list, and exercise tap, double tap, right click, scroll, hold-drag, double-tap selection, sensitivity and rotation with Live off and on. In fullscreen, pinch toward a corner, lift one finger first, then tap **Fit**. Verify there was no mouse click or scroll. Switch to a second display and back. Open the keyboard, type mixed-case text, punctuation and spaces, then dismiss it and confirm the cursor still moves. Test lock, network loss, backgrounding, tray stop and revocation.
