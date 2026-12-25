# Phase 1 — Current Authentication Journeys discussion

The [phase context](01-CONTEXT.md) is the input for planning. This log records the options presented during discussion.

**Date** 2026-12-25

## Test environment and test accounts

### Which environment should Phase 1 plan to use for browser checks?

| Option | Selected |
|---|---|
| An existing isolated non-production environment | Yes |
| The local app with isolated local services |  |
| Static review for now, with runtime checks recorded as blocked |  |

### How should Phase 1 handle signup and returning-user accounts?

| Option | Selected |
|---|---|
| Use a fresh signup account and a separate designated returning-user account | Yes |
| Use one disposable account through signup, onboarding, login, and recovery |  |

### How should Phase 1 get verification codes and password reset emails?

| Option | Selected |
|---|---|
| Use the environment’s email capture tool, if available | Yes |
| Use dedicated test inboxes accessible to the tester |  |
| Check the app’s response and record email delivery as blocked |  |

### How should Phase 1 proceed if an environment, account, or email capture prerequisite is unavailable?

| Option | Selected |
|---|---|
| Continue independent checks and mark each affected result blocked | Yes |
| Finish the static review and wait to start browser checks until all prerequisites are available |  |

The user approved writing the phase context. No other discussion areas were selected.
