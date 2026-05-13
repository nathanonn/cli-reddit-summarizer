# CLI Reddit Summarizer Goals Plan

This plan converts `/home/pi/Dev/reddit-summarizer` from an Express/TypeScript server into an AI-agent-friendly Node.js CLI in this repository.

## Proposed Goal Slices

1. `goals/reddit-cli-mvp` - Scaffold the TypeScript CLI and implement the MVP command surface: `collect`, `collect-all`, `logs list`, `logs read`, and `health`. Reuse the server project's Reddit client, filtering, rate-limit, config, and JSON log behavior as read-only source references. Use env-based Reddit credentials and an existing refresh token; do not implement interactive OAuth login in this slice.

2. `goals/reddit-cli-auth` - Add `auth login`, `auth status`, and `auth logout` commands using Reddit OAuth Authorization Code flow with a temporary localhost callback server. Store refresh tokens safely, never print token values, and support machine-readable auth status.

3. `goals/reddit-cli-config-polish` - Add persistent non-secret config ergonomics if needed, such as a project config file loader, richer `config` inspection commands, import/export helpers, and migration of server docs to CLI-first usage.

## First Slice

Generate and run the first slice:

```text
/goal Complete goals/reddit-cli-mvp/GOAL.md. Use goals/reddit-cli-mvp/VERIFY.md as the verification contract. Update goals/reddit-cli-mvp/PROGRESS.md continuously. Treat uncertainty as incomplete.
```
