---
name: ui-system
description: ClientSpace visual design rules. Use for any change to a screen, component, style or animation.
---
# UI system

`.agents/design/DESIGN.md` is the law once the owner has approved a direction. It wins over
references and your own taste. If it does not cover a case, ask the coordinator to extend it.

## Two surfaces
- Marketing: expressive. One memorable element per page; keep the rest quiet.
- App and portal: calm, dense, fast. No decorative backgrounds or marketing effects.

## Always
- Tokens only. No hex colors in TSX.
- Reuse shared components. Never make a second button, card, table or dialog.
- One type pairing, one icon set (lucide), one animation library (`motion`).
- Every screen: loading, empty, error and success states. Long names, 0 rows, 1000 rows.
- 390, 768 and 1440 px, light and dark, keyboard, visible focus, contrast 4.5:1, reduced motion.
- The portal respects the organization's brand color.
- Keep `LifecycleRail` for invoice, contract and file status; restyle it if the direction needs.
- Change appearance, not behaviour.

## Never
Fake numbers, logos or quotes. Giant watermark text behind content. Document-style header
strips and serial codes. Tracked all-caps labels above headings. Gradient blobs. Glow shadows.
Fade-up on every section. Rows of identical cards where a table or list reads better.
