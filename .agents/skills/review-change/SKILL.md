---
name: review-change
description: Independent code review of a task branch. Use when reviewing another worker's work.
---
# Review a change

Read only. Compare the branch with `v2.0.0`: `git diff v2.0.0...HEAD`.

Check in this order:
1. Does it meet the acceptance checks, and does the evidence show that?
2. Security: auth, organization isolation, input validation, secrets, money.
3. Bugs: errors, empty data, race conditions, broken callers.
4. Tests: would they fail if the feature broke? Were any removed or weakened?
5. UI: follows the `ui-system` skill.
6. Scope: no unrelated edits or unexplained dependencies.

Report findings as blocker, high, medium or low, each with file, line, problem and fix.
If there are none, say so.
