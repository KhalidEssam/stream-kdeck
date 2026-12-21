# KDeck V3.5 — Effortless Control

**Status — product proposal for a future usability pilot.** The dates, feature order and success criteria are open for discussion. See [Live Trackpad](live-trackpad.md) for current controls and [remote access](remote-access.md) for connection requirements.

## Who this is for

Someone on the couch wants to play a video. A presenter wants the next slide. A person away from their desk wants to open a document. Each should be able to do that without knowing which monitor holds the window, setting up a workflow or memorizing a gesture.

Our working hypothesis is that people struggle to discover Live under Trackpad, understand where a tap will click, and hit small desktop targets. Test those assumptions before changing defaults for existing users.

## First experience

1. **Home** shows the paired PC by name, connection state and a clear way to change PCs. Show an explicit remote connection action when available, with guidance if the PC needs attention. Leave addresses and diagnostics in connection settings.
2. **Open Live** is one tap away. Start video on request. Keep any desktop snapshot optional and hide it when the phone is backgrounded or disconnected.
3. **Quick controls** offer Mouse, Keyboard, Open apps and Media, followed by recently used apps. Keep **Home**, **Live**, **Deck** and **More** easy to reach.
4. **Deck** retains custom tiles, shortcuts, integrations and workflows. Offer customization gradually in the same app. Preserve existing users' preferred controls and entry point.

## Live interactions

Offer touch-first controls for new Easy Mode users. Label the two choices **Tap what you see** and **Move the mouse**. Show a short hint about where a tap will land when the user changes modes.

| Intent | Proposed touch-first gesture | Visible alternative |
| --- | --- | --- |
| Click or open | Tap or double-tap | Click or Double-click |
| Open a context menu | Long press | Right-click |
| Move an item | Drag a dedicated handle | Start drag, then Drop or Cancel |
| Scroll a document | Swipe with two fingers | Scroll up or down |
| Inspect a detail | Pinch the preview | Zoom in, Zoom out, Fit |
| Enter text | Tap Keyboard | Keyboard with Copy and Paste |

The proposed long press conflicts with today's hold-to-drag gesture. Test the handle and explicit drag controls first. Preserve established trackpad gestures and avoid changing click behavior silently.

- **Zoom navigation** — In mouse mode, keep the cursor centered on the phone as it moves. Stop panning at the edges. Keep the image steady under a direct touch. Fit always returns to the whole display.
- **Precision magnifier** — Show a magnified target above the finger for small controls. Let people adjust before releasing to click and give them a way to cancel.
- **Floating dock** — Keep Keyboard, Mouse, Apps, Zoom and More within thumb reach. Expand into labeled actions including Switch monitor and Show desktop. Allow hiding and restoring the dock. Check landscape, large text, screen readers and keyboard overlap.

## Follow-up experiments

| Proposed phase | Experience | First test |
| --- | --- | --- |
| V3.5 | Home entry, touch controls, dock and magnifier | Open Live and click a small window control without coaching |
| V3.6 | Native app switcher with app names and optional previews | Pick an open window on a second monitor, focus it and show its display automatically |
| V3.7 | Controls for the active application | Offer browser navigation, media playback or slide controls using supported actions. Keep controls stable while a finger is down |
| V3.8 | App View alongside Desktop View | Fit one window to the phone. Verify touch mapping, dialogs, menus and a clear return to the full desktop |
| V4 | File transfer and clipboard | Share a selected document between devices with explicit approval |

## Usability pilot

Start with five people who rarely use remote desktop software. Give each the same paired PC and phone. Compare the current UI with a prototype, alternating which version people try first. Give them goals without naming the controls.

1. Play a YouTube video on the PC.
2. Raise its volume.
3. Open a new browser tab and search for something.
4. Switch to a window on another display.
5. Find and open a document.

Record unaided completion, time, incorrect taps, requests for help and the first place each person gets stuck. Repeat a task the next day to check recall. Use 90% unaided completion as a provisional target. Treat five participants as a way to find problems and validate the results with a larger group before rolling out new defaults.
