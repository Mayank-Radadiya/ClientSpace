---
name: ui-system
description: ClientSpace visual design rules. Use for any change to a screen, component, style or animation.
---
# UI system

Users are freelancers and agencies, and their clients in the portal. Every screen should show
what needs attention and let the user act on it. Quality bar: calm, dense, fast, precise.

## Fix the base first
`globals.css` defines font variables several times and points to fonts that are never loaded.
Keep Geist for UI and Geist Mono for IDs. Use `tabular-nums` for money and dates.
Keep one `:root` token block and one `.dark` block. No hex colors in TSX.

## Color tokens (color means status or action, never decoration)
| Token   | Light   | Dark    |
|---------|---------|---------|
| bg      | #F6F7F9 | #141414 |
| surface | #FFFFFF | #1C1C1E |
| text    | #151821 | #E8E8EA |
| muted   | #565D70 | #A2A2AC |
| line    | #E3E6ED | #2C2C31 |
| accent  | #2A52D6 | #93A2FF |
| success | #11704A | #4CC28C |
| warning | #8A5800 | #E2A94A |
| danger  | #B02A24 | #F47F76 |

Text on an accent fill is white in light and #141414 in dark. Keep contrast at 4.5:1 or more.

## Shape and type
Sizes 12, 13, 14 (body), 16, 20, 28. Weights 400, 500, 600. 4 px spacing grid.
Radius 6 for controls, 10 for panels. Shadows only on floating layers.
Prefer tables and lists over grids of identical cards.

## Signature element: the lifecycle rail
One compact stepper, used on list rows and detail pages, built from real schema statuses:
- Invoice: draft, sent, paid (overdue shown in danger color)
- Contract: draft, sent, viewed, signed (declined or expired end the rail)
- File: pending_review, then approved or changes_requested

## Motion (library: `motion`)
Hover and press 120 ms, popover 180 ms, drawer 260 ms, easing (0.2, 0.8, 0.2, 1).
Animate transform and opacity only. Motion answers a user action. No looping decoration in
the app. Respect reduced motion. One small celebration: contract signed or invoice paid.

## Every screen
Skeleton shaped like the content, empty state with the next action, error with retry,
success feedback through `sonner` (replace `goey-toast`). Works at 360 px and 1440 px.
Visible focus ring, labelled inputs, focus kept inside dialogs.
The portal uses the organization's brand color, falling back to accent if contrast fails.

## Copy
Sentence case. Buttons say what happens ("Send invoice"). Errors say how to fix them.

## Avoid
Gradient washes, glow shadows, glass blur everywhere, all-caps labels above headings,
fade-up animation on every section.
