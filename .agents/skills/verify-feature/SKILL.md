---
name: verify-feature
description: How to prove a feature works. Use before reporting any task as done.
---
# Verify a feature

1. Write down the user flow and the expected result, including one failure case.
2. Add or update a Vitest test for the logic and a Playwright test for the flow.
3. Run `scripts/agent/heavy.sh scripts/agent/verify.sh`.
4. For UI, take screenshots at 360 px and 1440 px, light and dark. Read the browser console.
5. Report each check as passed, failed or not run, with the output that shows it.

A check you could not run (for example, a missing key) is "not run", never "passed".
Do not delete, skip or weaken a test to get a green result.
