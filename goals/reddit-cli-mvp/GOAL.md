# GOAL.md - Reddit Summarizer CLI MVP

## 1. Objective

Build a new TypeScript CLI in this repository that converts the behavior of `/home/pi/Dev/reddit-summarizer` into an AI-agent-friendly command-line tool. The CLI must collect high-signal Reddit posts, apply engagement thresholds, persist structured JSON logs, read logs, and check Reddit connectivity without starting an Express server.

By the end of this goal, the repository should support:

- A runnable `reddit-summarizer` CLI binary backed by TypeScript source and npm scripts.
- Commands for collecting Reddit posts, collecting configured subreddits, listing logs, reading logs, and checking health.
- Agent-safe I/O: `--json`, stdout/stderr separation, meaningful exit codes, structured errors, non-interactive behavior, and `--dry-run` for mutating collection commands.

## 2. Background

The existing server at `/home/pi/Dev/reddit-summarizer` is an Express/TypeScript app that authenticates with Reddit OAuth, fetches recent posts and top comments, filters posts using score/comment thresholds, and stores JSON logs at `logs/{subreddit}/{YYYY-MM-DD}.json`.

Relevant existing behavior:

- `/home/pi/Dev/reddit-summarizer/src/services/reddit.ts` contains token refresh, Reddit API fetching, comment fetching, OR filtering, pagination, and rate-limit handling.
- `/home/pi/Dev/reddit-summarizer/src/services/storage.ts` contains JSON log write/read/list and deduplication behavior.
- `/home/pi/Dev/reddit-summarizer/src/config.ts` contains config and env validation patterns.
- `/home/pi/Dev/reddit-summarizer/src/routes/api.ts` defines existing API behavior for collect, collect-all, logs, and health.

Problem / opportunity:

- The server shape is awkward for AI agents because it requires a running process and HTTP calls. A CLI gives agents direct, deterministic commands with parseable output and clear exit codes.

## 3. Source of Truth

/goal must treat these as the authoritative references:

- `goals/reddit-cli-mvp/GOAL.md`
- `goals/reddit-cli-mvp/VERIFY.md`
- `/home/pi/Dev/reddit-summarizer/README.md`
- `/home/pi/Dev/reddit-summarizer/src/config.ts`
- `/home/pi/Dev/reddit-summarizer/src/services/reddit.ts`
- `/home/pi/Dev/reddit-summarizer/src/services/storage.ts`
- `/home/pi/Dev/reddit-summarizer/src/routes/api.ts`
- `/home/pi/Dev/reddit-summarizer/src/types.ts`

If anything conflicts, follow this priority order:

1. This `GOAL.md`
2. `goals/reddit-cli-mvp/VERIFY.md`
3. Existing server behavior in `/home/pi/Dev/reddit-summarizer`
4. New repository conventions created by this goal
5. Older README or notes

Do not edit `/home/pi/Dev/reddit-summarizer`. It is a read-only reference for this goal.

## 4. Scope

### In scope

- Scaffold a new TypeScript CLI project in this repository.
- Create package metadata, npm scripts, binary entry point, TypeScript config, `.env.example`, `.gitignore`, README, `AGENTS.md`, and `CLAUDE.md`.
- Implement the commands `collect`, `collect-all`, `logs list`, `logs read`, and `health`.
- Support command-line flags for subreddits, engagement thresholds, lookback hours, comments per post, output mode, and machine-readable output.
- Preserve the existing server's Reddit collection behavior: OAuth refresh token use, User-Agent header, pagination cap, top-level comment extraction, OR threshold filtering, rate-limit handling, and JSON log persistence.
- `--json` flag on every command for machine-parseable output.
- `--dry-run` on mutating collection commands to preview without calling Reddit or writing logs.
- Input validation and meaningful error messages.
- Add tests inside `tests/` using Vitest and mocked Reddit interactions where practical.
- Update `README.md` with usage examples.

### Out of scope

- Interactive Reddit OAuth login, token storage commands, or browser consent flow. That is planned for `goals/reddit-cli-auth`.
- Running or preserving the Express server in this repository.
- GUI or web interface.
- Daemon or watch mode.
- Windows-specific behavior.
- npm publishing, Homebrew formula, apt package, or other platform packaging.
- Editing `/home/pi/Dev/reddit-summarizer`.

## 5. Allowed Files / Areas

/goal may edit:

- `src/**`
- `bin/**`
- `tests/**`
- `package.json`
- `package-lock.json` if dependencies change intentionally
- `tsconfig.json`
- `README.md`
- `AGENTS.md`
- `CLAUDE.md`
- `.env.example`
- `.gitignore`
- `config.example.json`
- `goals/reddit-cli-mvp/PROGRESS.md`

/goal should avoid editing:

- `.codex/**`
- `.agents/**`
- `node_modules/`
- `dist/`
- `.env`
- `logs/` except test-created temporary logs that are cleaned up or isolated under test temp directories
- `/home/pi/Dev/reddit-summarizer/**`

## 6. User Stories

### US-001 - Scaffold a CLI Project

As a developer,
I want a standard Node.js TypeScript CLI project,
so that the Reddit summarizer can run as a command instead of a server.

Acceptance criteria:

- [ ] AC-001.1 - `package.json` defines package name `cli-reddit-summarizer`, binary `reddit-summarizer`, Node >= 18, and scripts for `build`, `typecheck`, and `test`.
- [ ] AC-001.2 - `bin/reddit-summarizer.js` invokes compiled CLI code from `dist/`, and source lives under `src/` with no Express server dependency.
- [ ] AC-001.3 - `node bin/reddit-summarizer.js --help`, `--version`, and no-args behavior are documented, deterministic, and do not hang in non-interactive shells.

### US-002 - Collect High-Signal Reddit Posts

As an AI agent,
I want to collect filtered Reddit posts with explicit flags,
so that I can retrieve high-signal content without manually scrolling feeds or operating a server.

Acceptance criteria:

- [ ] AC-002.1 - `collect --subreddit <name>` fetches recent posts for one subreddit, applies thresholds, optionally fetches comments, and returns a summary in human mode or JSON with `--json`.
- [ ] AC-002.2 - `collect-all` processes every configured subreddit sequentially, continues after per-subreddit failures, and returns status for each subreddit.
- [ ] AC-002.3 - `--min-score`, `--min-comments`, `--hours`, and `--comments-per-post` override defaults for the current run, with validation for subreddit names, non-negative thresholds, and hours 1-168.
- [ ] AC-002.4 - `--output log|response|both` controls whether posts are written to `logs/`, emitted in stdout, or both; log files deduplicate by post id and keep the higher score.
- [ ] AC-002.5 - `collect` and `collect-all` support `--dry-run`, which validates inputs and shows the planned operation without refreshing tokens, calling Reddit, or writing log files.

### US-003 - Inspect Logs and Health

As an AI agent,
I want read-only commands for stored logs and Reddit connectivity,
so that I can inspect prior runs and verify credentials before collecting.

Acceptance criteria:

- [ ] AC-003.1 - `logs list [--subreddit <name>]` lists available log files with subreddit, date, path, and post count in human mode or JSON with `--json`.
- [ ] AC-003.2 - `logs read <subreddit> <date>` validates inputs and prints the stored post array in JSON mode or a readable summary in human mode.
- [ ] AC-003.3 - `health` refreshes the Reddit access token, calls Reddit identity, reports rate-limit metadata when available, and exits 0 only when credentials and connectivity are valid.

### US-004 - Agent-Safe CLI Behavior

As an AI agent,
I want predictable process output and failures,
so that I can call the tool safely from automation.

Acceptance criteria:

- [ ] AC-004.1 - Every command supports `--json`; when present, stdout contains only valid JSON and diagnostics go to stderr.
- [ ] AC-004.2 - Exit codes are meaningful: 0 success, 1 user/runtime/input error, 2 CLI usage error.
- [ ] AC-004.3 - Structured JSON errors use `{ "error": "CODE", "message": "...", "suggestion": "..." }` on stderr when `--json` is active, and secrets are never printed.
- [ ] AC-004.4 - Tests cover CLI-visible behavior, JSON output validity, dry-run behavior, logs behavior, config validation, and mocked Reddit collection paths.

## 7. Business / Functional Rules

- BR-001 - Valid subreddit names must match `^[a-zA-Z0-9_]{1,21}$`.
- BR-002 - Configured subreddit lists must contain 1-10 unique subreddit names when a list is required.
- BR-003 - Thresholds must be non-negative integers.
- BR-004 - `--hours` must be a number from 1 to 168 inclusive.
- BR-005 - Filtering uses OR logic: include a post when `score >= minScore` OR `numComments >= minComments`.
- BR-006 - Fetch posts from `https://oauth.reddit.com/r/{subreddit}/new` with `limit=100`, paginate with `after`, and stop after posts fall outside the lookback window, no `after` remains, or 10 pages have been fetched.
- BR-007 - Fetch top-level comments from `https://oauth.reddit.com/comments/{postId}` using `sort=top` and the configured `commentsPerPost` limit.
- BR-008 - Use `User-Agent: reddit-summarizer/1.0 by <REDDIT_USERNAME>` for Reddit requests.
- BR-009 - Refresh access tokens from `REDDIT_REFRESH_TOKEN` using `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET`.
- BR-010 - `REDDIT_REDIRECT_URI` is not required for this MVP because interactive OAuth login is out of scope.
- BR-011 - `collect-all` must return per-subreddit result objects and continue after one subreddit fails. If every subreddit fails during real collection, the command exits 1.
- BR-012 - JSON logs live at `logs/{subreddit}/{YYYY-MM-DD}.json` using the collection date in UTC.
- BR-013 - Log writes merge with existing files, deduplicate by post id, and keep the version with the higher score.
- BR-014 - stdout is for data output only. Diagnostics, progress, warnings, and errors go to stderr.
- BR-015 - When `--json` is passed, stdout must contain only valid JSON. Human-friendly formatting, color, spinners, and progress output are suppressed.
- BR-016 - Exit code 0 on success, exit code 1 on user/runtime/input error, exit code 2 on CLI usage error.
- BR-017 - Mutating collection commands must support `--dry-run` to preview the operation without executing. Read-only commands do not need `--dry-run`.
- BR-018 - Never log or print secrets, including client secrets, refresh tokens, access tokens, or `.env` values.

### CLI Contract

| Command | Input | Output stdout | Side effects | Exit codes |
|---------|-------|---------------|--------------|------------|
| `reddit-summarizer collect --subreddit <name>` | Flags, env credentials, optional config | Human summary by default | Calls Reddit; may write `logs/` | 0 success, 1 error, 2 usage |
| `reddit-summarizer collect --subreddit <name> --json` | Same input | JSON collect result; includes posts only when `--output response|both` | Calls Reddit; may write `logs/` | 0 success, 1 error, 2 usage |
| `reddit-summarizer collect --subreddit <name> --dry-run --json` | Flags and optional config | JSON preview of planned collection | None | 0 success, 1 validation error, 2 usage |
| `reddit-summarizer collect-all` | Config or `REDDIT_SUBREDDITS`, env credentials | Human per-subreddit summary | Calls Reddit sequentially; may write `logs/` | 0 some/all success, 1 all failed, 2 usage |
| `reddit-summarizer collect-all --json` | Same input | JSON array of per-subreddit results | Calls Reddit sequentially; may write `logs/` | 0 some/all success, 1 all failed, 2 usage |
| `reddit-summarizer collect-all --dry-run --json` | Config or `REDDIT_SUBREDDITS` | JSON preview of planned subreddits and thresholds | None | 0 success, 1 validation error, 2 usage |
| `reddit-summarizer logs list` | Optional `--subreddit` | Human list of log metadata | Reads `logs/` | 0 success, 1 error, 2 usage |
| `reddit-summarizer logs list --json` | Optional `--subreddit` | JSON array of log metadata | Reads `logs/` | 0 success, 1 error, 2 usage |
| `reddit-summarizer logs read <subreddit> <date>` | Subreddit and `YYYY-MM-DD` | Human readable post summary | Reads one log file | 0 success, 1 missing file/error, 2 usage |
| `reddit-summarizer logs read <subreddit> <date> --json` | Same input | JSON array of posts | Reads one log file | 0 success, 1 missing file/error, 2 usage |
| `reddit-summarizer health` | Env credentials | Human connectivity status | Calls Reddit token and identity endpoints | 0 healthy, 1 unhealthy, 2 usage |
| `reddit-summarizer health --json` | Env credentials | JSON health object | Calls Reddit token and identity endpoints | 0 healthy, 1 unhealthy, 2 usage |

## 8. Technical Constraints

- TC-001 - Must use TypeScript.
- TC-002 - Must use ESM with `"type": "module"` in `package.json`.
- TC-003 - Must target Node.js >= 18.0.0.
- TC-004 - Must use `commander` for argument parsing.
- TC-005 - Must use `axios` or a compatible existing HTTP client for Reddit API calls.
- TC-006 - Must use `dotenv` to load `.env` when present.
- TC-007 - Must use Vitest for tests.
- TC-008 - Must compile with `tsc --strict` without errors.
- TC-009 - Must not block on stdin when running non-interactively (`!process.stdin.isTTY`).
- TC-010 - Must not start an Express server or bind an HTTP port in this MVP.
- TC-011 - No new runtime dependencies beyond `commander`, `axios`, and `dotenv` without documenting the reason in `PROGRESS.md`.
- TC-012 - Tests must not require real Reddit credentials or external network access; use mocks or dependency injection.

## 9. Error Handling

/goal must handle:

- Missing or invalid configuration.
- Missing Reddit credentials for commands that call Reddit.
- Invalid command-line arguments.
- Invalid subreddit names, invalid dates, invalid thresholds, invalid hours, and invalid output modes.
- Missing log files.
- Network/API failures.
- Reddit auth failures.
- Reddit 403, 404, 429, and 5xx responses.
- Filesystem permission errors when reading or writing logs.
- Corrupted JSON log files.

Expected behavior:

- Errors produce a message to stderr and exit with code 1, except CLI usage errors exit 2.
- When `--json` is active, errors use structured format on stderr:
  ```json
  { "error": "CODE", "message": "...", "suggestion": "..." }
  ```
- No stack traces in production output unless `--debug` or `DEBUG` is set.
- Individual `collect-all` subreddit failures produce per-entry error results and warnings to stderr but do not abort the remaining subreddits.
- 429/rate-limit failures include retry timing when available.

## 10. Security / Permission Requirements

- Environment variables containing secrets must never appear in stdout, stderr, logs, README examples with real values, or JSON output.
- `.env` must be listed in `.gitignore`.
- File paths from the user are resolved relative to cwd.
- Log reads must validate subreddit and date before constructing the file path.
- Input arguments are validated for type and range before use.
- No shell execution of user-provided strings.
- `health --json` and errors may report whether a credential is configured, but must not report the credential value.

## 11. Data / Migration Requirements

No database migration is required. This MVP uses the existing JSON log model:

- Directory: `logs/{subreddit}/`
- File: `{YYYY-MM-DD}.json`, using collection date in UTC
- Content: array of post objects with comments
- Merge behavior: deduplicate by post id and keep the higher-score version

The current repository is greenfield, so there is no prior local data schema to migrate.

## 12. Documentation Requirements

/goal must update or create:

- [ ] `README.md` with install, config, env vars, and usage examples for every MVP command.
- [ ] `.env.example` with required Reddit env vars and optional config env vars.
- [ ] `config.example.json` showing subreddit defaults and per-subreddit thresholds.
- [ ] `AGENTS.md` with stack, conventions, canonical commands, and agent-safe CLI notes.
- [ ] `CLAUDE.md` with concise behavioral guidance for AI agents using the CLI.
- [ ] Inline comments only where the reason is non-obvious.

## 13. Definition of Done

The goal is complete only when:

- [ ] Every acceptance criterion is implemented.
- [ ] Every required verification command in `goals/reddit-cli-mvp/VERIFY.md` passes or has a documented external blocker.
- [ ] New or changed behavior has tests where practical.
- [ ] README and examples are updated.
- [ ] `goals/reddit-cli-mvp/PROGRESS.md` contains final evidence.
- [ ] /goal has performed a completion audit mapping each AC to evidence.

## 14. Completion Audit Format

Before marking the goal complete, /goal must update `goals/reddit-cli-mvp/PROGRESS.md` with this table:

| Requirement | Evidence | Status |
| ----------- | -------- | ------ |
| AC-001.1 | file / test / command output | Pass / Fail / Blocked |
| AC-001.2 | file / test / command output | Pass / Fail / Blocked |
| AC-001.3 | file / test / command output | Pass / Fail / Blocked |
| AC-002.1 | file / test / command output | Pass / Fail / Blocked |
| AC-002.2 | file / test / command output | Pass / Fail / Blocked |
| AC-002.3 | file / test / command output | Pass / Fail / Blocked |
| AC-002.4 | file / test / command output | Pass / Fail / Blocked |
| AC-002.5 | file / test / command output | Pass / Fail / Blocked |
| AC-003.1 | file / test / command output | Pass / Fail / Blocked |
| AC-003.2 | file / test / command output | Pass / Fail / Blocked |
| AC-003.3 | file / test / command output | Pass / Fail / Blocked |
| AC-004.1 | file / test / command output | Pass / Fail / Blocked |
| AC-004.2 | file / test / command output | Pass / Fail / Blocked |
| AC-004.3 | file / test / command output | Pass / Fail / Blocked |
| AC-004.4 | file / test / command output | Pass / Fail / Blocked |

## 15. Stop Conditions

/goal must stop and ask for human review if:

- A required architectural decision is ambiguous.
- Real Reddit API credentials are required to verify behavior beyond optional manual checks.
- Tests fail for reasons unrelated to this goal.
- The implementation requires touching out-of-scope files.
- The implementation starts turning back into a long-running server rather than a CLI.
- The source server behavior is internally contradictory and the conflict affects command output or data schema.

## 16. Notes for Future Goals

- Add `auth login`, `auth status`, and `auth logout` in `goals/reddit-cli-auth`.
- Consider persistent config-file discovery and config inspection commands in `goals/reddit-cli-config-polish`.
