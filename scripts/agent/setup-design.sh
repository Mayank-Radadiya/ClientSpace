#!/usr/bin/env bash
# One-time setup for the design run. The owner runs this from the repo root, on main.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
branch="v2.1.0"
skills_commit="719bc4d770751e89b8937629f83a2f87bcdef070"

[ "$(git branch --show-current)" = "main" ] || { echo "Run this on main." >&2; exit 1; }
if git show-ref --verify --quiet "refs/heads/$branch"; then
  echo "$branch already exists. Nothing done." >&2
  exit 1
fi
git switch -c "$branch"

# Anthropic's frontend-design skill (Apache 2.0), pinned to a reviewed commit.
tmp="$(mktemp -d)"
git -C "$tmp" init -q
git -C "$tmp" fetch -q --depth 1 https://github.com/anthropics/skills.git "$skills_commit"
git -C "$tmp" checkout -q FETCH_HEAD
rm -rf .agents/skills/frontend-design
cp -R "$tmp/skills/frontend-design" .agents/skills/frontend-design
rm -rf "$tmp"

# Point the existing rules and CI at the new integration branch.
sed -i.bak 's/v2\.0\.0/v2.1.0/g' AGENTS.md .agents/skills/review-change/SKILL.md
sed -i.bak 's/branches: \[v2\.0\.0\]/branches: [main, v2.1.0]/' .github/workflows/ci.yml
rm AGENTS.md.bak .agents/skills/review-change/SKILL.md.bak .github/workflows/ci.yml.bak

if ! grep -q '^## Design run' AGENTS.md; then
  cat >> AGENTS.md << 'RULES'

## Design run
- The approved `.agents/design/DESIGN.md` is the spec. Do not brainstorm or ask for design
  approval again, even if a plugin skill says to.
- No sub-agents. No plugin-managed worktrees. These lines override plugin skills.
- Change appearance, not behaviour. No invented claims.
- Read `.agents/skills/frontend-design`, `ui-system` and `section-design` before UI work.
RULES
fi
grep -qx '.design-shots/' .gitignore || printf '\n.design-shots/\n' >> .gitignore

# .gitignore hides .agents/* by default, so allow the design files explicitly.
if ! grep -qx '!.agents/design/' .gitignore; then
  {
    echo '!.agents/DESIGN_MASTER_PROMPT.md'
    for dir in design skills/frontend-design skills/section-design skills/design-review; do
      printf '!.agents/%s/\n!.agents/%s/**\n' "$dir" "$dir"
    done
  } >> .gitignore
fi

git config core.hooksPath .githooks
git add .gitignore AGENTS.md .github/workflows/ci.yml \
  .agents/DESIGN_MASTER_PROMPT.md .agents/design scripts/agent/screenshot.mjs \
  scripts/agent/setup-design.sh .agents/skills/frontend-design .agents/skills/ui-system \
  .agents/skills/section-design .agents/skills/design-review .agents/skills/review-change
git commit -m "chore(design): add design run kit"

echo "Done. Next: git push -u origin $branch"
