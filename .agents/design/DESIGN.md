# ClientSpace foundation and shells

The owner chose neutral working surfaces, Geist and a restrained blue action color. Apply this direction across the [route inventory](INVENTORY.md). Follow the [capability audit](BRIEF.md) and [reference boundaries](REFERENCES_V2.md).

## Tokens

Values are CSS declarations. Dark surface values are achromatic. Hex equivalents are approximate display references.

| Custom property                                     | Light                 | Dark                          |
| --------------------------------------------------- | --------------------- | ----------------------------- |
| `--background`                                      | `#ffffff`             | `oklch(0.14 0 0)` (~#090909)  |
| `--sidebar`                                         | `#f6f7f9`             | `oklch(0.165 0 0)` (~#0f0f0f) |
| `--card`                                            | `#ffffff`             | `oklch(0.185 0 0)` (~#131313) |
| `--popover`                                         | `#ffffff`             | `oklch(0.21 0 0)` (~#181818)  |
| `--muted`, `--secondary`, `--accent`                | `#f4f4f5`             | `oklch(0.245 0 0)` (~#202020) |
| `--border`                                          | `#e4e4e7`             | `oklch(1 0 0 / 0.08)`         |
| `--border-strong`                                   | `#c4c4cb`             | `oklch(1 0 0 / 0.14)`         |
| `--input`                                           | `#d4d4d8`             | `oklch(1 0 0 / 0.16)`         |
| `--foreground`                                      | `#09090b`             | `oklch(0.985 0 0)`            |
| `--muted-foreground`                                | `#52525b`             | `oklch(0.70 0 0)`             |
| `--primary` / `--primary-foreground`                | `#2563eb` / `#ffffff` | `#2563eb` / `#ffffff`         |
| `--accent-blue`, `--link`, `--ring`, selected chart | `#1d4ed8`             | `#60a5fa`                     |
| `--accent-blue-soft`                                | `rgb(29 78 216 / 7%)` | `rgb(96 165 250 / 10%)`       |
| `--control`                                         | `#737373`             | `#858585`                     |
| `--success` / `--success-soft`                      | `#065f46` / `#ecfdf5` | `#6ee7b7` / `#102b21`         |
| `--warning` / `--warning-soft`                      | `#854d0e` / `#fffbeb` | `#fcd34d` / `#302410`         |
| `--danger` / `--danger-soft`                        | `#be123c` / `#fff1f2` | `#fda4af` / `#35161e`         |
| `--info`                                            | `#075985`             | `#7dd3fc`                     |

Use a solid primary only for a principal action. Use link ink on neutral surfaces and an opaque ring for focus. Hairlines separate panels. Interactive boundaries that communicate state use control or ring. Text requires 4.5:1, controls 3:1. Keep status words beside dots, on soft pills. Emerald means paid, completed or approved. Amber means sent, in review or pending. Rose means overdue, declined, critical or failed. Zinc means draft, archived or not started. Use sky ink on neutral muted fill for on hold and information. Keep panels and sidebars neutral. Reserve blue for focus, key links, current icons and markers, unread counts and the selected chart series. Use the soft tint only on active navigation pills, selected rows or tabs, a key icon chip or a hover highlight. Portal actions and markers follow the organization brand.

Use `--shadow-control` on small raised controls, `--shadow-panel` on cards and `--shadow-popover` on floating surfaces. Dark surfaces get a fine inset top edge. Only interactive cards (`data-interactive="true"`) lift to `--shadow-lift` with a strong border. Use a 2 px focus outline with a 2 px offset or the equivalent `--shadow-focus`.

Use `--ease-out-quart` for controls (`--duration-fast`, 140 ms), overlays and sidebar movement (`--duration-base`, 200 ms), and progress (`--duration-slow`, 280 ms). Reserve `--ease-spring-snappy` for small switch movements. Transition explicit properties, use opacity and transforms for overlays, and show final states immediately with reduced motion.

Use Geist (`--font-geist-sans`) for all headings, numbers and UI. Use Geist Mono (`--font-geist-mono`) for IDs, codes and shortcuts like ⌘K. Enable tabular numerals for amounts, dates and counts. Set labels at 12 px, controls and rows at 14 px, page titles at 24 px semibold. Use sentence case. Cards use `--radius-panel: 0.625rem` (10 px), controls `--radius: 0.5rem` (8 px). Use 16–24 px gutters, compact Lucide icons and 44 px coarse hit areas.

## Layout and interaction

- **Landing.** A solo professional or team can assess the project-to-review handoff, then sign up or sign in. Use a sticky brand bar, centered message, one real product demonstration and a quiet multi-column footer. Keep navigation usable when collapsed. Omit proof, prices and trial claims without evidence. Check per-file limits against `PLAN_LIMITS`.
- **Workspace.** Owners switch organizations at the top of a 240 px rail. Group links under Overview, Workspace, Billing and Settings. Anchor account actions below. The header holds the collapse control, current location, page search, notifications and theme. Preserve accessible labels at 64 px. Use a drawer on phones. A failed search shows no matches and allows retry.
- **Dashboard and analytics.** Show real project health, revenue by currency, recent work and activity. Pair a broad report with a narrow attention list. Keep period controls near the title. Use gray series and one highlighted selection. Never manufacture changes or fill missing data.
- **Tables and Kanban.** Keep search and filters above the list. Align names and details left, amounts right. Keep pills intact and scroll wide data locally. Board lanes show status and real counts. Cards show the title, available owner and due date. Keep empty lanes legible.
- **Inbox.** Use navigation, thread list and conversation with composer. On narrow screens prioritize the selected conversation and a way back. Keep delivery failures visible.
- **Portal.** Clients see the sender before acting on Needs attention. Resolve organization name, logo, mark, favicon and `accent_color` / `accent_color_dark` on first paint. Use the brand for actions and a small active marker. Keep the canvas neutral, wrap long names in the drawer and preserve the conditional Starter “Powered by ClientSpace” footer, including hidden and custom-domain exceptions.
- **Auth and settings.** Use a single readable form column, visible labels, inline validation and one submit action. Keep recovery, pending and saved states clear. Keep settings navigation separate from the form.
- **Shared states.** Retain loading, empty, unavailable, retry and success distinctions. Preserve invoice, contract and file lifecycle branches and current steps. Stack on mobile. Check 360, 390, 768 and 1440 px, both themes, keyboard, reduced motion and long names. Avoid glows, gradients, decorative shimmer and document strips.
