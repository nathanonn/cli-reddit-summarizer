# GOAL.md - Reddit Summarizer CLI Auth

## 1. Objective

Add Reddit OAuth authentication commands to the existing TypeScript CLI so users can obtain, inspect, and clear a Reddit refresh token without running the old Express server or manually copying token values from a web page.

By the end of this goal, the repository should support:

- `auth login`, `auth status`, and `auth logout` under `node bin/reddit-summarizer.js`.
- Reddit OAuth Authorization Code flow using a temporary loopback callback server.
- Safe local refresh-token storage using the existing `.env` / dotenv model, with no token values printed to stdout, stderr, logs, docs, or JSON output.
- Agent-safe behavior for auth commands: `--json`, stdout/stderr separation, deterministic exit codes, structured errors, non-interactive execution, and `--dry-run` for mutating auth commands.

## 2. Background

`goals/reddit-cli-mvp` intentionally required an existing `REDDIT_REFRESH_TOKEN` and kept interactive OAuth out of scope. The next planned slice in `goals-plan.md` is `goals/reddit-cli-auth`: add login/status/logout commands using Reddit OAuth with a localhost callback server.

Relevant existing behavior:

- `src/cli.ts` already defines the Commander CLI, global `--json`, structured error handling, and the MVP commands.
- `src/config.ts` loads `.env` with dotenv, reads `config.json`, and validates live Reddit credentials for collection and health checks.
- `src/reddit.ts` refreshes Reddit access tokens from `REDDIT_REFRESH_TOKEN`, calls `https://www.reddit.com/api/v1/access_token`, and uses `https://oauth.reddit.com/api/v1/me` for health.
- `/home/pi/Dev/reddit-summarizer/src/routes/auth.ts` shows the old Express OAuth flow. It is a read-only reference only; do not copy its unsafe token display behavior into the CLI.
- Reddit OAuth docs define the Authorization Code flow, permanent refresh tokens, token refresh, and revocation endpoints at `https://github.com/reddit-archive/reddit/wiki/oauth2`.

Problem / opportunity:

- Users currently need to obtain a refresh token outside this CLI. A CLI-native OAuth flow removes that manual step while preserving machine-readable behavior for agents.

## 3. Source of Truth

/goal must treat these as the authoritative references:

- `goals/reddit-cli-auth/GOAL.md`
- `goals/reddit-cli-auth/VERIFY.md`
- `goals-plan.md`
- `AGENTS.md`
- `CLAUDE.md`
- `README.md`
- `package.json`
- Existing source files under `src/`, especially `src/cli.ts`, `src/config.ts`, `src/reddit.ts`, `src/errors.ts`, `src/output.ts`, and `src/types.ts`
- Existing tests under `tests/`
- `/home/pi/Dev/reddit-summarizer/src/routes/auth.ts` as a read-only behavioral reference
- Reddit OAuth docs: `https://github.com/reddit-archive/reddit/wiki/oauth2`

If anything conflicts, follow this priority order:

1. This `GOAL.md`
2. `goals/reddit-cli-auth/VERIFY.md`
3. `AGENTS.md` and `CLAUDE.md`
4. Existing CLI code conventions from the MVP
5. Reddit OAuth docs
6. The read-only Express reference project
7. README / older docs

Do not edit `/home/pi/Dev/reddit-summarizer`. It is a read-only reference for this goal.

## 4. Scope

### In scope

- Add an `auth` command group with `login`, `status`, and `logout` subcommands.
- Implement Reddit OAuth Authorization Code flow:
  - authorize endpoint: `https://www.reddit.com/api/v1/authorize`
  - token endpoint: `https://www.reddit.com/api/v1/access_token`
  - optional revoke endpoint: `https://www.reddit.com/api/v1/revoke_token`
  - resource API host: `https://oauth.reddit.com`
- Request `duration=permanent` and scopes `identity read`.
- Start a temporary Node.js `http` loopback callback server for `auth login`.
- Validate the OAuth `state` parameter with a cryptographically random, one-time value.
- Exchange authorization codes for access/refresh tokens using form-encoded POST data and HTTP Basic Auth with `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET`.
- Store `REDDIT_REFRESH_TOKEN` locally in `.env` and update `REDDIT_USERNAME` from the authenticated Reddit identity when available.
- Preserve existing `.env` comments and unrelated entries where practical; never write tokens to `README.md`, `PROGRESS.md`, test artifacts, or console output.
- Add `REDDIT_REDIRECT_URI` to `.env.example` and README setup docs.
- Add or update tests inside `tests/` using Vitest and mocked Reddit/browser interactions.
- Support `--json` for every auth subcommand.
- Support `--dry-run` for mutating auth commands: `auth login` and `auth logout`.
- Keep stdout reserved for command data. Diagnostics, authorization URLs, browser-open notices, warnings, and errors go to stderr.
- Update `README.md` with auth usage examples.

### Out of scope

- Replacing Reddit with another OAuth provider.
- SQLite, encrypted token database, OS keychain integration, or global XDG config storage.
- Persisting access tokens across CLI invocations. Access tokens may remain cached only in process, as the MVP already does.
- PKCE unless Reddit requires it for the selected app type.
- GUI or web interface beyond the short local callback success/error page.
- Running or preserving the Express server in this repository.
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
- `config.example.json` if auth docs need cross-reference
- `goals/reddit-cli-auth/PROGRESS.md`

/goal should avoid editing:

- `.codex/**`
- `.agents/**`
- `node_modules/`
- `dist/`
- `.env` except local manual testing; do not commit it
- `logs/` except isolated test temp directories
- `goals/reddit-cli-mvp/**` unless only adding cross-reference notes requested by this goal
- `/home/pi/Dev/reddit-summarizer/**`

## 6. User Stories

### US-001 - Auth Command Surface

As a CLI user,
I want auth commands in the same `reddit-summarizer` binary,
so that authentication setup does not require a separate server or manual refresh-token copy flow.

Acceptance criteria:

- [ ] AC-001.1 - `node bin/reddit-summarizer.js auth --help` lists `login`, `status`, and `logout`.
- [ ] AC-001.2 - `auth login --help`, `auth status --help`, and `auth logout --help` document their flags, exit behavior, and auth storage behavior.
- [ ] AC-001.3 - Every auth subcommand honors the global `--json` flag and keeps stdout machine-parseable when it is present.
- [ ] AC-001.4 - Auth commands do not prompt for stdin and do not hang indefinitely in non-interactive shells; `auth login` uses a documented timeout.

### US-002 - OAuth Login

As a developer,
I want `auth login` to perform Reddit OAuth Authorization Code flow,
so that the CLI can obtain a refresh token using a registered Reddit app and local callback URL.

Acceptance criteria:

- [ ] AC-002.1 - `auth login` validates `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, and `REDDIT_REDIRECT_URI` or equivalent flags before starting the flow.
- [ ] AC-002.2 - The generated authorization URL uses `response_type=code`, `duration=permanent`, scopes `identity read`, the configured redirect URI, and a cryptographically random one-time `state`.
- [ ] AC-002.3 - The temporary callback server binds only to loopback hosts (`localhost`, `127.0.0.1`, or `::1`), accepts only the configured callback path, validates returned `state`, handles Reddit `error` query values, and shuts down after callback or timeout.
- [ ] AC-002.4 - On callback success, the CLI exchanges `code` for tokens at `https://www.reddit.com/api/v1/access_token` using `grant_type=authorization_code`, matching `redirect_uri`, `application/x-www-form-urlencoded`, and HTTP Basic Auth.
- [ ] AC-002.5 - On login success, the CLI verifies identity using the received access token, stores the refresh token in `.env`, stores or updates `REDDIT_USERNAME` from the verified identity, and prints only redacted metadata.
- [ ] AC-002.6 - `auth login --dry-run --json` validates configuration and prints a JSON preview containing the authorization URL, redirect URI, scopes, duration, timeout, and planned side effects without opening a browser, binding a server, exchanging tokens, or writing `.env`.

### US-003 - Auth Status and Logout

As an AI agent,
I want redacted status and deterministic logout behavior,
so that I can inspect and clear local auth state safely.

Acceptance criteria:

- [ ] AC-003.1 - `auth status` reports whether a local refresh token is configured, where it was found (`environment` or `.env`), whether client id/secret/redirect URI are configured, and the known username if present.
- [ ] AC-003.2 - `auth status --json` writes one JSON object to stdout with redacted metadata only. It exits `0` when authenticated and `1` when no refresh token is configured.
- [ ] AC-003.3 - `auth logout` removes the locally stored `REDDIT_REFRESH_TOKEN` from `.env`, clears any in-process access-token cache, preserves unrelated `.env` entries, and exits `0` even when no local token was present.
- [ ] AC-003.4 - `auth logout --dry-run --json` reports what would be cleared without modifying `.env`, clearing caches, or calling Reddit.
- [ ] AC-003.5 - `auth logout --revoke` posts the refresh token to `https://www.reddit.com/api/v1/revoke_token` with `token_type_hint=refresh_token` before clearing local state. Revocation failures produce structured errors and must not print the token.
- [ ] AC-003.6 - Existing `collect`, `collect-all`, and `health` commands continue to work with `REDDIT_REFRESH_TOKEN` from the environment or from `.env` after a successful login.

### US-004 - Agent-Safe Auth Behavior and Tests

As an AI agent,
I want auth commands to have predictable output and tests,
so that I can run them safely in automation.

Acceptance criteria:

- [ ] AC-004.1 - JSON success output for auth commands is valid JSON on stdout, while diagnostics, authorization URLs, browser-launch messages, and warnings go to stderr.
- [ ] AC-004.2 - JSON errors use `{ "error": "CODE", "message": "...", "suggestion": "..." }` on stderr and exit with code `1` for runtime/config/auth errors or `2` for usage errors.
- [ ] AC-004.3 - No command output, error, test fixture, README example, progress entry, or callback HTML includes a real refresh token, access token, client secret, or `.env` value.
- [ ] AC-004.4 - Vitest coverage includes auth URL generation, state validation, token exchange request shape, `.env` read/write behavior, status exit codes, logout dry-run, revoke request shape, and CLI-visible JSON behavior.
- [ ] AC-004.5 - `npm run build`, `npm run typecheck`, and `npm test` pass before this goal is complete.

## 7. Business / Functional Rules

- BR-001 - Reddit auth uses Authorization Code flow, not implicit flow or password grant.
- BR-002 - `auth login` requests scopes `identity read` and `duration=permanent` so Reddit can return a refresh token.
- BR-003 - `REDDIT_REDIRECT_URI` must match the redirect URI registered for the Reddit app. The default documented value is `http://127.0.0.1:8910/callback`.
- BR-004 - Redirect URIs accepted by the CLI must use `http` and a loopback hostname only: `localhost`, `127.0.0.1`, or `::1`.
- BR-005 - The callback server must listen only for the configured hostname, port, and path from `REDDIT_REDIRECT_URI`.
- BR-006 - The callback server timeout defaults to 120 seconds and is configurable with a validated flag such as `--timeout-seconds <n>`.
- BR-007 - OAuth `state` must be generated with `crypto.randomBytes`, stored only in memory, validated exactly once, and invalidated after callback or timeout.
- BR-008 - Login success stores only the refresh token and derived username in `.env`. Access tokens are not persisted across CLI invocations.
- BR-009 - `.env` remains the Tier 1 token store for this goal because the MVP already uses dotenv and `.env` is gitignored.
- BR-010 - `auth status` must not call Reddit by default. Live credential verification remains the job of `health`.
- BR-011 - `auth logout` clears local auth state by default. `auth logout --revoke` additionally calls Reddit's revoke endpoint.
- BR-012 - The CLI must never print, log, or write to tracked files any secret value: client secret, refresh token, access token, authorization code, or `.env` value.
- BR-013 - The callback success/error HTML must not include token values or authorization codes.
- BR-014 - stdout is for command data only. Diagnostics, progress, warnings, authorization URLs, browser-launch messages, and errors go to stderr.
- BR-015 - When `--json` is passed, stdout must contain only valid JSON. Human-friendly formatting, color, spinners, and progress output are suppressed.
- BR-016 - Exit code `0` on success, exit code `1` on user/runtime/input/auth error, exit code `2` on CLI usage error.
- BR-017 - Mutating auth commands support `--dry-run`: `auth login --dry-run` and `auth logout --dry-run`.
- BR-018 - Existing MVP commands must keep their current behavior unless changes are required to consume the newly stored token safely.

### CLI Contract

| Command | Input | Output stdout | Side effects | Exit codes |
| --- | --- | --- | --- | --- |
| `reddit-summarizer auth login` | `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, `REDDIT_REDIRECT_URI`; optional `--timeout-seconds`, `--no-open` | Human success summary with username and storage location; no secrets | Opens browser when possible, binds loopback callback server, exchanges code, calls identity endpoint, writes `.env` | 0 success, 1 config/auth/network/timeout error, 2 usage |
| `reddit-summarizer auth login --json` | Same input | JSON metadata: `{ "authenticated": true, "username": "...", "stored": true, "storage": ".env", "scopes": ["identity","read"] }`; no secrets | Same as login | 0 success, 1 error, 2 usage |
| `reddit-summarizer auth login --dry-run --json` | Same input | JSON preview containing authorization URL, redirect URI, scopes, duration, timeout, and planned side effects; no secrets | None | 0 success, 1 validation error, 2 usage |
| `reddit-summarizer auth status` | Current environment and `.env` | Human auth status metadata; no secrets | Reads env and `.env` | 0 authenticated, 1 not authenticated, 2 usage |
| `reddit-summarizer auth status --json` | Current environment and `.env` | JSON auth status metadata; no secrets | Reads env and `.env` | 0 authenticated, 1 not authenticated, 2 usage |
| `reddit-summarizer auth logout` | Current `.env` and in-process token cache | Human confirmation; no secrets | Removes local `REDDIT_REFRESH_TOKEN` from `.env`, clears cache | 0 success, 1 filesystem error, 2 usage |
| `reddit-summarizer auth logout --json` | Same input | JSON logout result: cleared flag, storage location, revoked false unless requested; no secrets | Same as logout | 0 success, 1 error, 2 usage |
| `reddit-summarizer auth logout --dry-run --json` | Same input | JSON preview of local auth entries that would be cleared; no values | None | 0 success, 1 filesystem error, 2 usage |
| `reddit-summarizer auth logout --revoke --json` | Client credentials and local refresh token | JSON logout result with `revoked: true` when Reddit accepted revocation; no secrets | Calls revoke endpoint, removes local token, clears cache | 0 success, 1 auth/network/filesystem error, 2 usage |

## 8. Technical Constraints

- TC-001 - Must use TypeScript.
- TC-002 - Must use ESM with `"type": "module"` in `package.json`.
- TC-003 - Must target Node.js >= 18.0.0.
- TC-004 - Must use `commander` for argument parsing.
- TC-005 - Must use `axios` or the existing HTTP client pattern for Reddit token, identity, and revoke requests.
- TC-006 - Must use `dotenv` for `.env` loading.
- TC-007 - Must use Vitest for tests.
- TC-008 - Must compile with `tsc --strict` without errors.
- TC-009 - Must not start Express or add any server framework. The callback server uses Node.js built-in `http`.
- TC-010 - Must use Node.js built-in `crypto` for state generation.
- TC-011 - Browser opening may add the `open` npm package. If added, document the dependency reason in `PROGRESS.md` and update `package-lock.json`.
- TC-012 - If browser opening fails, the CLI must print the authorization URL to stderr and continue waiting for the callback until timeout.
- TC-013 - Tests must not require real Reddit credentials, browser availability, or external network access.
- TC-014 - No SQLite, OS keychain, or encryption dependency is required for this goal.
- TC-015 - Do not use shell execution with user-provided strings.

## 9. Error Handling

/goal must handle:

- Missing `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, or `REDDIT_REDIRECT_URI`.
- Invalid redirect URI scheme, host, port, or path.
- Port already in use for the callback server.
- Browser open failure.
- Callback timeout.
- Callback request with missing, invalid, expired, or mismatched `state`.
- Callback request with Reddit `error` query value such as `access_denied` or `invalid_scope`.
- Callback request missing `code`.
- Token exchange failure, including 400, 401, 403, 429, and 5xx responses.
- Identity verification failure after login.
- Missing `refresh_token` in a successful token response.
- Revocation failure for `auth logout --revoke`.
- Missing `.env` file, malformed `.env` lines, duplicate auth entries, and filesystem permission errors.
- Existing token only provided by process environment and not writable to `.env`.
- Invalid numeric flags such as timeout.

Expected behavior:

- Errors produce a message to stderr and exit with code `1`, except CLI usage errors exit `2`.
- When `--json` is active, errors use structured format on stderr:
  ```json
  { "error": "CODE", "message": "...", "suggestion": "..." }
  ```
- No stack traces in production output unless `--debug` or `DEBUG` is set.
- `auth status --json` may write a redacted unauthenticated status object to stdout and exit `1`; this is command data, not a structured error.
- `auth logout` exits `0` when no local token exists, because the desired local logged-out state is already true.
- Secrets are redacted from all error messages, debug messages, callback HTML, and test snapshots.

## 10. Security / Permission Requirements

- `.env` must remain in `.gitignore`.
- If `.env` is created by the CLI, write it with owner-only permissions where the platform supports it.
- Existing `.env` comments and unrelated variables should be preserved where practical.
- The CLI must never print refresh tokens, access tokens, authorization codes, or client secrets.
- `auth status` shows metadata only: authenticated true/false, username when known, storage source, redirect URI presence, and credential presence. It never shows values for secrets.
- OAuth `state` must be cryptographically random and one-time use.
- The local redirect server must bind only to loopback and shut down after callback or timeout.
- Callback responses must not include token values or authorization codes.
- Input arguments are validated for type and range before use.
- No shell execution of user-provided strings.
- README examples must use placeholder credentials only.

## 11. Data / Migration Requirements

No database migration is required.

Auth storage for this goal is `.env` in the project root:

- Existing required live credential variables remain `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, `REDDIT_USERNAME`, and `REDDIT_REFRESH_TOKEN`.
- `REDDIT_REDIRECT_URI` becomes required for `auth login`.
- `auth login` may create `.env` if it does not exist, but it must not commit or print it.
- `auth login` updates or adds `REDDIT_REFRESH_TOKEN` and `REDDIT_USERNAME`.
- `auth logout` removes or blanks only local refresh-token state, preserving unrelated variables.
- Existing manually supplied `REDDIT_REFRESH_TOKEN` values remain supported.

## 12. Documentation Requirements

/goal must update:

- [ ] `README.md` setup section with Reddit app redirect URI guidance.
- [ ] `README.md` command examples for `auth login`, `auth login --dry-run --json`, `auth status --json`, `auth logout --dry-run --json`, and `auth logout --revoke`.
- [ ] `.env.example` with `REDDIT_REDIRECT_URI=http://127.0.0.1:8910/callback` and comments explaining that `REDDIT_REFRESH_TOKEN` can be generated by `auth login`.
- [ ] `CLAUDE.md` or `AGENTS.md` only if needed to document the no-secret-output auth rule.

Documentation must not include real tokens, client secrets, authorization codes, or user-specific `.env` values.

## 13. Testing Requirements

/goal must add or update Vitest tests covering:

- Auth command help output and command registration.
- Authorization URL construction with expected Reddit parameters and no secret leakage.
- Redirect URI validation for allowed loopback hosts and rejected non-loopback hosts.
- OAuth state generation and validation, including mismatch and one-time-use behavior.
- Token exchange request shape with form-encoded body and HTTP Basic Auth.
- Identity verification after login using the received access token.
- `.env` read/update/remove behavior with comments and unrelated entries preserved.
- `auth status --json` exit code `0` when a token is present and `1` when absent.
- `auth logout --dry-run --json` with no `.env` mutation.
- `auth logout --revoke` request shape without printing token values.
- Structured JSON errors on stderr for missing config and invalid redirect URI.
- Non-interactive behavior using `tests/helpers.ts` style child process execution.

Tests must use fake token strings and mocked HTTP/browser interactions only. They must not call real Reddit, open a real browser, depend on real credentials, or write to the repository `.env`.

## 14. Verification Requirements

Before marking this goal complete, /goal must run:

```bash
npm install
npm run build
npm run typecheck
npm test
```

Also run the binary smoke and functional checks in `goals/reddit-cli-auth/VERIFY.md`, or document any external blocker in `goals/reddit-cli-auth/PROGRESS.md`.

## 15. Completion Criteria

This goal is complete only when:

- All acceptance criteria above are implemented.
- All required verification commands pass.
- Auth commands are documented.
- Tests cover the OAuth and token-storage behavior without real Reddit credentials.
- `goals/reddit-cli-auth/PROGRESS.md` contains final evidence for commands run, functional checks, exit codes, integration checks, files changed, and remaining risks.

## 16. Notes for /goal

- Prefer small focused modules, for example `src/auth.ts` for OAuth flow helpers and `src/tokenStore.ts` for `.env` token persistence, if that matches the final implementation shape.
- Keep `src/cli.ts` readable by moving non-trivial auth work out of the command action handlers.
- Preserve the MVP behavior of `collect`, `collect-all`, `logs`, and `health`.
- Treat uncertainty as incomplete. If Reddit app type or redirect URI behavior cannot be verified with docs or tests, record the gap in `PROGRESS.md`.
