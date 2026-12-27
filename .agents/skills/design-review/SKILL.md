---
name: design-review
description: Independent visual review from screenshots. Use when reviewing another worker's design task.
---
# Design review

Read only. You did not build this. Open every screenshot and `report.json`, then the diff.

## Automatic fail
Sideways scroll, console error, unreadable or clipped text, contrast below 4.5:1, hex color
in TSX, invented claim, broken behaviour, removed or weakened test, unclear code licence.

## Score 1 to 5, with one sentence of evidence each
1. Hierarchy: the eye finds the main thing first.
2. Layout: grid, alignment and spacing are consistent.
3. System: matches `DESIGN.md` and the approved screenshots.
4. States: loading, empty, error, long content.
5. Responsive: designed for 390 px, not just squeezed.
6. Accessibility: focus, labels, targets, reduced motion.
7. Copy: plain, specific, true.
8. Character: looks like ClientSpace, not a template.

Pass needs no automatic fail and every score at least 4. Otherwise list fixes in order of
importance, each with screen, width, what is wrong and what it should be.
Do not pass work to be kind.
