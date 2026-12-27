---
name: section-design
description: Procedure for designing one section of one page. Use for every section, one at a time.
---
# Design one section

1. Read `DESIGN.md`, this page in `INVENTORY.md`, and the approved screenshots.
2. Write a short brief: who is here, their job, the real data shown, states, primary action.
3. Pick 2 or 3 references (`REFERENCES.md`, then 21st search). Choose one and say why.
4. If you take code: check the licence and record it in `.agents/design/SOURCES.md` with the
   link. Rewrite it with our tokens and components. Do not add its extra packages without the
   coordinator's approval.
5. Build only this section. Use real content from the app, never lorem ipsum.
6. Screenshot it, open the images and look. Fix hierarchy, alignment and spacing first.
7. Commit: `design(<page>): <section>`. Then start the next section.

After the last section, look at the whole page: does it read as one design?

    scripts/agent/heavy.sh node scripts/agent/screenshot.mjs --label <task> \
      --serve "<server command>" --base http://localhost:3100 / /login

For signed-in pages add `--state <playwright storage state file>`.
