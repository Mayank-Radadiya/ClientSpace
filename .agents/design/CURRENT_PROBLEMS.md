# Landing page problems seen on main (c867ba2)

Rendered at 1440 and 390 px, with a fallback for the Google display font.
- Hero: a giant outlined "$1.8M" runs behind the headline and button.
- Sections carry document-style strips ("MRD-2026.01", "SHEET 1/1", "FILED FROM") that tell
  the visitor nothing.
- "How it works" looks like a server incident log, not client work.
- Small tracked monospace text is hard to read, especially on mobile.
- Hardcoded proof: "$1.8M", "41 studios online", studio names and testimonials.
  Replace with true content or remove.
- Pricing lists SSO and an SLA and offers a free trial. No SSO or subscription billing code
  was found. Ask the owner what is true.
- Landing plan names differ from the tiers in `src/config/plans.ts`.
- The "Service temporarily unavailable" page is unstyled plain text.

Signed-in pages were not reviewed. Phase 0 must capture and assess them.
