# KDeck brand guidelines

KDeck turns a phone into a desktop controller. A streamer should be able to find mute while watching another screen. An editor should know which app will receive a shortcut. A first-time buyer should understand what to install and what they will pay.

## Identity

The mark is a solid upright stroke and a lavender chevron. The negative space keeps the K legible on a small control. Use the 34 × 32 view box with clear space of at least a quarter of its height. Pair it with **KDeck** in bold mixed case. Keep the stroke and chevron proportions fixed. Use the single-color text foreground when color is unavailable.

The web and native marks live in `apps/web/app/components/brand.tsx` and `apps/mobile/src/components/Brand.tsx`. Desktop windows share `apps/agent/src/dialog-theme.ts`. The existing installed app icons and splash assets remain separate.

## Color and hierarchy

| Role | Value | Use |
|---|---|---|
| Canvas | `#0D0D13` | Main background for low-light desks |
| Panel | `#16161F` | Dialogs and grouped settings |
| Key | `#21212E` | Tappable hardware surfaces |
| Selected | `#332D4D` | Selected control with a lavender edge |
| Text | `#F5F4FC` | Labels and primary information |
| Body | `#C4C3D1` | Explanations and longer reading |
| Muted | `#ABAABA` | Secondary information that still needs to be readable |
| Violet | `#6546DE` | Primary action fill with light text |
| Lavender | `#B4A2FF` | Focus, links, selection and a single headline accent |
| Ready / pending / danger | `#61DBBC` / `#FFBC7C` / `#FF858F` | Pair each with a status word or explicit action |
| Input edge | `#737185` | Distinguish an editable field from the surrounding surface |

Check new combinations with a contrast calculator. Target at least 4.5 to 1 for normal type and 3 to 1 for large type and control boundaries. Keep text lavender on graphite when an accent is needed. Preserve custom tile colors and brand assets. Verify bright custom backgrounds separately.

Use the web variables in `apps/web/app/globals.css` and native palette in `apps/mobile/src/theme.ts`. Change the matching dialog values at the same time.

## Type, spacing and controls

- Use Barlow Condensed at weight 700 for large web titles and Figtree for body copy, navigation and controls. Public headlines can scale up to 6.5rem. Use 2.5rem for workspace titles, 1.625rem for panel headings and 1rem for body text.
- Keep native system fonts and text scaling. Use 26–30 pt entry titles, 16–20 pt section headings and 14–16 pt controls. Reserve smaller text for secondary tile legends. Provide full accessible names even when the visible label truncates.
- Work in 4 pt steps. Start with 8 between related controls, 16 inside a group and 24–32 between tasks. Give phone actions at least a 44 × 44 pt hit area. Keep a visible focus ring on web and desktop.
- A tile grid earns repetition because muscle memory matters. Use lists for configuration, a small set of tabs for modes and disclosure rows for longer explanations. Make selected, unavailable, busy and error states distinguishable without color.

## Artwork and motion

Draw a precise device silhouette with a beveled edge, shallow key travel, outline glyphs and a single active key. The signal lines trace the connection between phone and computer. Place them behind the product or between the brand and form, away from text. Keep work areas still.

On the homepage, the three illustrative presets share eight key positions. Each key demonstrates a possible mapping and never sends a desktop command. Activating one by touch, mouse or keyboard highlights the key and explains the outcome below the phone. Keep the explanation visible until the next selection.

The Remotion Player runs a 36-frame sequence at 30 fps. On a preset change, legends come in over 450 ms, then one key presses and releases. On a tap, only the selected key travels and illustrates its action. Use the same SVG for initial paint and reduced motion. Keep Remotion out of the native bundle.

The hero strings flow continuously behind the phone. Fade them before they reach the explanation, pause them offscreen and keep a pause control beside the presets. With reduced motion, show the still artwork and the selected outcome immediately.

Use short press feedback for native controls. Prefer a brief cue when entering edit mode. Avoid continuous wobble and recurring prompts. Respect reduced-motion preferences and preserve the state indicator when motion is disabled.

## Voice and flows

Use direct verbs, sentence case and specific recovery steps. Write “Enter the address shown in KDeck Agent” and “Search again.” A failed copy must offer manual copying. Show the one-time charge, subscription renewal amount and interval separately. Never hard-code a promotional discount, price or trial. Confirm destructive actions by naming the object and consequence.

See [the UI audit](kdeck-ui-audit.md) for the baseline, release checks and remaining work.
