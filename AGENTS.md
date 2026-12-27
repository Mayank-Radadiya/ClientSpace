# ClientSpace agent rules

Priority when instructions disagree: owner, then coordinator task, then this file, then skills.

## Commands
- Install: `bun install`
- Dev server: `scripts/agent/heavy.sh bun run dev` (stop it when done)
- Quality gate: `scripts/agent/heavy.sh scripts/agent/verify.sh`

## Layout
- `src/app`: routes only. `src/features/<name>/{components,server,hooks}`: feature code.
- `src/lib`, `src/db`, `src/components/ui`: shared code.
- Imports flow app -> features -> lib/db/ui. ESLint boundaries enforces this.

## Code
- Strict TypeScript, no new `any`. Validate all outside input with Zod.
- Match the naming of neighbouring files. Aim for files under 300 lines.
- Comment why, not what. Add a short doc comment to exported server functions.
- Format with Prettier.

## Data
- User data goes through `createDrizzleClient` / `withRLS`.
- Money is integer cents.
- Schema changes use `bun run db:generate`. Never run `db:push` on a shared database.

## Git
- Work only on your task branch, created from `v2.1.0`. Never touch `main`.
- Conventional commits. Add files by name, never `git add -A`. No `--force` or `--no-verify`.

## Machine
8 GB RAM. Heavy commands go through `heavy.sh`. Do not start sub-agents.

## Skills (read before you work)
- Screens, styles, animation: `.agents/skills/ui-system`
- Server, database, auth, payments, files: `.agents/skills/secure-backend`
- Before reporting done: `.agents/skills/verify-feature`
- Reviewing another worker: `.agents/skills/review-change`

## Report
What changed, commands run and their results, and anything you could not verify.

---

# AI Agent Protocol (Graphify)

This file also retains the workspace Graphify knowledge-graph protocol when `graphify-out/` and the local Graphify venv are available.

## 1. Graph-First Architecture

When available, consult the Graphify knowledge graph before executing codebase discovery, analysis, or coding work:
- **Pre-Analysis**: Read `graphify-out/GRAPH_REPORT.md` to identify "god nodes" (critical files) and community structures before suggesting changes.
- **Navigation**: If `graphify-out/wiki/index.md` exists, use it for navigation instead of reading raw directory listings or unknown files.
- **Querying**: Use the Graphify CLI for cross-module architectural discovery (prefer over `grep`):
  - Query: `/Users/aizen/Downloads/clientspace/.graphify-venv/bin/graphify query "<question>"`
  - Path: `/Users/aizen/Downloads/clientspace/.graphify-venv/bin/graphify path "<A>" "<B>"`
  - Explain: `/Users/aizen/Downloads/clientspace/.graphify-venv/bin/graphify explain "<concept>"`

## 2. Graph Synchronization

- **Post-Mutation**: After modifying code files (if the Graphify venv is installed), run:
  ```bash
  /Users/aizen/Downloads/clientspace/.graphify-venv/bin/graphify update .
  ```
- **Context Integrity**: Keep the graph current when the venv is available so the next session does not hit stale context.

## 3. Token Optimization

- **Constraint**: Do NOT read more than 3 files for "discovery" purposes if the graph can answer the question.
- **Validation**: Use `graphify query` results to justify why specific files are being read into context.

## Design run
- The approved `.agents/design/DESIGN.md` is the spec. Do not brainstorm or ask for design
  approval again, even if a plugin skill says to.
- No sub-agents. No plugin-managed worktrees. These lines override plugin skills.
- Change appearance, not behaviour. No invented claims.
- Read `.agents/skills/frontend-design`, `ui-system` and `section-design` before UI work.
