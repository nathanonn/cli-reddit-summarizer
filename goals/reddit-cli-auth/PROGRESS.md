# PROGRESS.md - Reddit Summarizer CLI Auth

## Current Status

Status: Complete

## Summary

Reddit OAuth auth commands are implemented and verified. The CLI now supports `auth login`, `auth status`, and `auth logout` with loopback Authorization Code login, `.env` refresh-token storage, redacted status/logout output, structured JSON errors, dry-run behavior, and focused Vitest coverage.

## Completed Work

- [x] Auth command surface implemented
- [x] OAuth login flow implemented
- [x] Token storage/status/logout implemented
- [x] Agent-safe output and errors implemented
- [x] Tests added or updated
- [x] Documentation updated
- [x] Verification commands pass
- [x] Final evidence recorded

## Remaining Work

- [x] AC-001.1 - Auth command group lists login/status/logout
- [x] AC-001.2 - Auth subcommand help documents flags and storage behavior
- [x] AC-001.3 - Auth commands honor global `--json`
- [x] AC-001.4 - Auth commands are non-interactive and bounded by timeout
- [x] AC-002.1 - Login validates client id, client secret, and redirect URI
- [x] AC-002.2 - Login builds correct Reddit authorization URL
- [x] AC-002.3 - Callback server validates loopback URI, path, state, errors, and timeout
- [x] AC-002.4 - Login exchanges authorization code with Reddit token endpoint
- [x] AC-002.5 - Login verifies identity and stores refresh token without printing secrets
- [x] AC-002.6 - Login dry-run previews without side effects
- [x] AC-003.1 - Status reports redacted local auth metadata
- [x] AC-003.2 - Status JSON exits 0 authenticated and 1 unauthenticated
- [x] AC-003.3 - Logout clears local refresh token and cache
- [x] AC-003.4 - Logout dry-run previews without side effects
- [x] AC-003.5 - Logout revoke posts to Reddit revoke endpoint
- [x] AC-003.6 - Existing collect/collect-all/health still work with stored token
- [x] AC-004.1 - Auth JSON success output keeps stdout valid
- [x] AC-004.2 - Auth JSON errors are structured on stderr
- [x] AC-004.3 - Secrets never appear in outputs, docs, fixtures, or callback HTML
- [x] AC-004.4 - Vitest covers auth flow, state, token store, status, logout, revoke, and JSON behavior
- [x] AC-004.5 - Build, typecheck, and tests pass

## Commands Run

| Command | Result | Notes |
| --- | --- | --- |
| `rg --files goals/reddit-cli-auth src bin test tests .` | Failed | `rg` is not installed in this workspace; using `find` and targeted reads instead. |
| `sed -n '1,260p' goals/reddit-cli-auth/GOAL.md` | Passed | Reviewed goal requirements. |
| `sed -n '1,260p' goals/reddit-cli-auth/VERIFY.md` | Passed | Reviewed verification contract. |
| `sed -n '1,260p' goals/reddit-cli-auth/PROGRESS.md` | Passed | Reviewed current progress state. |
| `find . -maxdepth 3 -type f -not -path './node_modules/*' -not -path './dist/*' -print` | Passed | Listed tracked work areas for inspection. |
| `npm run typecheck` | Failed | First implementation pass had TypeScript narrowing/options-type issues; fixes applied in `src/auth.ts` and `src/cli.ts`. |
| `npm run typecheck` | Passed | Auth implementation compiles under `tsc --strict` after initial fixes. |
| `npm run typecheck` | Passed | Auth tests and CLI test additions compile. |
| `npm run build` | Passed | Built updated `dist/` for child-process CLI tests. |
| `npx vitest run tests/auth.test.ts` | Failed | Sandbox blocked loopback `listen` with `EPERM`; rerunning with escalated host permissions because callback-server verification requires localhost binding. |
| `npx vitest run tests/auth.test.ts` | Failed | Escalated run exposed slow callback-server close behavior; adjusted server resolution/close sequencing. |
| `npm run typecheck` | Passed | Callback server close-sequencing change compiles. |
| `npx vitest run tests/auth.test.ts` | Passed | 12 auth unit tests passed with loopback binding available. |
| `npm run build` | Passed | Rebuilt after callback-server source change. |
| `npx vitest run tests/cli.test.ts` | Failed | Unknown auth flag emitted Commander plain text before JSON; CLI output handling adjusted to suppress Commander stderr when `--json` is present. |
| `npm run typecheck` | Passed | Commander JSON stderr suppression compiles. |
| `npm run build` | Passed | Rebuilt binary after Commander JSON stderr suppression. |
| `npx vitest run tests/cli.test.ts` | Passed | 12 CLI tests passed, including auth help, login dry-run JSON, status exit codes, logout dry-run, and unknown auth flag JSON error. |
| `npx vitest run tests/config.test.ts` | Passed | Existing config coverage still passes. |
| `npx vitest run tests/reddit.test.ts` | Passed | Existing Reddit client coverage still passes after identity helper extraction. |
| `npx vitest run -t auth` | Passed | Auth-filtered tests passed, covering auth CLI paths plus auth URL/login/callback/token-store unit tests. |
| `npx vitest run -t logout` | Passed | Logout-filtered CLI dry-run coverage passed. |
| `npx vitest run -t revoke` | Passed | Revoke-filtered tests passed, including revoke request shape. |
| `npx vitest run -t secret` | Failed | Sandbox blocked callback-server localhost binding; reran with escalated host permissions. |
| `npx vitest run -t secret` | Passed | Secret-redaction filtered tests passed with localhost binding available. |
| `grep -n "auth login" README.md` | Passed | README contains auth login examples/docs. |
| `grep -n "REDDIT_REDIRECT_URI" README.md .env.example` | Passed | README and `.env.example` document the loopback redirect URI. |
| `grep -n "REDDIT_REFRESH_TOKEN" README.md .env.example` | Passed | README and `.env.example` mention refresh-token storage using placeholders only. |
| `node bin/reddit-summarizer.js --version` | Passed | Printed `0.1.0`, exit 0. |
| `node bin/reddit-summarizer.js --help` | Passed | Help mentions MVP commands and `auth`, exit 0. |
| `node bin/reddit-summarizer.js auth --help` | Passed | Help lists `login`, `status`, and `logout`, exit 0. |
| `node bin/reddit-summarizer.js auth login --help` | Passed | Help documents timeout, `--no-open`, `--dry-run`, storage, and exit behavior, exit 0. |
| `node bin/reddit-summarizer.js auth status --help` | Passed | Help documents redacted status and exit behavior, exit 0. |
| `node bin/reddit-summarizer.js auth logout --help` | Passed | Help documents `--dry-run`, `--revoke`, storage cleanup, and exit behavior, exit 0. |
| `node bin/reddit-summarizer.js` | Passed | No-args behavior prints help and exits 0. |
| `timeout 10 node bin/reddit-summarizer.js < /dev/null` | Passed | No-args command exited within timeout. |
| `auth login --dry-run --json` with dummy config and isolated env path | Passed | Exit 0; stdout valid JSON with authorization URL, redirect URI, `identity read`, `permanent`, timeout, and no dummy client secret; no `.env` write. |
| Authorization URL assertion against `/tmp/reddit-auth-url.json` | Passed | URL host/path and OAuth params matched Reddit Authorization Code flow; no client secret in URL. |
| `auth login --dry-run --json` with missing config and redirected stderr/stdout | Passed | Exit 1; stdout empty; stderr parsed as structured JSON with `error`, `message`, and `suggestion`. |
| `auth status --json` with isolated empty env path | Passed | Exit 1; stdout valid JSON with `authenticated: false`; stderr empty. |
| `auth status --json` with env refresh token and dummy client config | Passed | Exit 0; stdout valid JSON with `authenticated: true`, source `environment`, and no token/secret values. |
| `auth logout --dry-run --json` with isolated `.env` token | Passed | Exit 0; stdout valid JSON listing `REDDIT_REFRESH_TOKEN` as planned clear target without printing token value. |
| Logout dry-run `.env` unchanged assertion | Passed | `/tmp/reddit-auth-logout.env` still contained the same fake-token fixture after dry-run. |
| `auth login --dry-run --json` with non-loopback HTTPS redirect | Passed | Exit 1; structured JSON config error. |
| `auth status --bad-flag --json` | Passed | Exit 2; stderr structured JSON usage error, no plain Commander prelude. |
| `npm run typecheck` | Passed | Added actual logout/cache-clearing test compiles. |
| `npx vitest run tests/auth.test.ts` | Passed | 13 auth unit tests passed, including actual logout removal and cache-clearing dependency. |
| `auth logout --json` with isolated `.env` token | Passed | Exit 0; JSON reported `cleared: true`; follow-up assertion confirmed token removed and unrelated entry preserved. |
| `auth logout --json` with no local token | Passed | Exit 0; JSON reported `cleared: false`; follow-up assertion confirmed unrelated `.env` entry unchanged. |
| `npm run typecheck` | Passed | Revoke config split compiles; `auth logout --revoke` no longer requires redirect URI. |
| `npx vitest run tests/auth.test.ts` | Passed | 14 auth unit tests passed, including revoke without redirect URI. |
| `npm run build` | Passed | Rebuilt binary after revoke config split. |
| `npm install` | Passed | Dependencies already up to date. |
| `npm run build` | Passed | Required verification build passed. |
| `npm run typecheck` | Passed | Required verification typecheck passed. |
| `npm test` | Passed | Required full Vitest suite passed with localhost binding available: 6 files, 35 tests. |
| `auth status --json` with isolated `.env` credentials/token | Passed | Exit 0; reported token source `.env`, client config flags, and username without token/secret values. |
| `auth login --dry-run --json` with isolated `.env` client config | Passed | Exit 0; dry-run loaded client id/secret/redirect URI from `.env` path and produced valid JSON without side effects. |
| `git diff --check` | Passed | No whitespace errors in the final diff. |
| Dummy secret/token literal grep across docs/progress | Passed | No dummy secret/token literals remain in docs/progress. |
| `git status --short` | Passed | Worktree changes are limited to auth implementation, tests, docs, `.env.example`, and goal progress. |
| `npm run typecheck` | Passed | Callback closed-promise audit change compiles. |
| `npm run build` | Passed | Rebuilt after callback closed-promise audit change. |
| `npm test` | Passed | Final full Vitest suite passed with localhost binding available: 6 files, 35 tests. |

## Files Changed

- `goals/reddit-cli-auth/PROGRESS.md`
- `src/auth.ts`
- `src/cli.ts`
- `src/reddit.ts`
- `README.md`
- `.env.example`
- `tests/auth.test.ts`
- `tests/cli.test.ts`
- `tests/helpers.ts`

## Decisions Made

| Decision | Reason |
| --- | --- |
| Use `.env` as the auth token store for this slice | The MVP already uses dotenv and `.env` is gitignored; SQLite/keychain storage is out of scope. |
| Do not persist access tokens across CLI invocations | The existing Reddit client already caches access tokens only in process, reducing secret persistence. |
| Use loopback callback server instead of Express | The CLI must not start or depend on the old server. |

## Blockers

| Blocker | Impact | Needed From Human |
| --- | --- | --- |
| None | None | None |

## Acceptance Criteria Evidence

| Requirement | Evidence | Status |
| --- | --- | --- |
| AC-001.1 | `node bin/reddit-summarizer.js auth --help`; `tests/cli.test.ts` auth help test | Done |
| AC-001.2 | `auth login/status/logout --help`; `tests/cli.test.ts` verifies flags/storage/exit text | Done |
| AC-001.3 | CLI tests and functional commands verify auth `--json` stdout JSON | Done |
| AC-001.4 | `auth login` timeout option in `src/cli.ts`; callback timeout tests in `tests/auth.test.ts`; no stdin prompts | Done |
| AC-002.1 | `loadAuthConfig` and redirect validation in `src/auth.ts`; missing/invalid config CLI checks | Done |
| AC-002.2 | `buildAuthorizationUrl` in `src/auth.ts`; URL unit test and `/tmp/reddit-auth-url.json` assertion | Done |
| AC-002.3 | `startOAuthCallbackServer` in `src/auth.ts`; callback tests for loopback path, state, Reddit error, missing code, timeout, and HTML redaction | Done |
| AC-002.4 | `exchangeAuthorizationCode` in `src/auth.ts`; token exchange request-shape test | Done |
| AC-002.5 | `runAuthLogin` verifies identity with received access token and stores `.env`; login orchestration and token-store tests verify no secret output | Done |
| AC-002.6 | CLI dry-run JSON checks verify preview fields and no browser/server/network/write side effects | Done |
| AC-003.1 | `getAuthStatus` and CLI status JSON/human behavior; status file/env tests | Done |
| AC-003.2 | CLI status checks verify exit 0 authenticated and 1 unauthenticated with valid JSON | Done |
| AC-003.3 | `runAuthLogout` and CLI logout checks remove local refresh token, preserve unrelated entries, clear cache | Done |
| AC-003.4 | CLI logout dry-run test and functional check verify no `.env` modification | Done |
| AC-003.5 | `revokeRefreshToken` request-shape test verifies Reddit revoke endpoint, form body, token hint, and Basic Auth | Done |
| AC-003.6 | Existing collection/config/Reddit tests and full `npm test` pass; dotenv env-path loading remains compatible with stored `.env` token state | Done |
| AC-004.1 | CLI tests and functional checks verify auth JSON success stdout is valid JSON and diagnostics stay off stdout | Done |
| AC-004.2 | Missing config and unknown flag checks verify structured JSON errors on stderr with exit 1/2 | Done |
| AC-004.3 | Secret-redaction tests cover outputs/callback HTML; README and `.env.example` use placeholders only | Done |
| AC-004.4 | `tests/auth.test.ts` and `tests/cli.test.ts` cover auth flow, state, token store, status, logout, revoke, and JSON behavior | Done |
| AC-004.5 | `npm install`, `npm run build`, `npm run typecheck`, and `npm test` passed | Done |

## Final Verification Evidence

### Commands Run

| Command | Result | Notes |
| --- | --- | --- |
| `npm install` | Passed | Dependencies already up to date. |
| `npm run build` | Passed | Required build passed. |
| `npm run typecheck` | Passed | Required strict TypeScript check passed. |
| `npm test` | Passed | Full Vitest suite passed: 6 files, 35 tests. Run with localhost binding available because the default sandbox blocks loopback `listen`. |
| `node bin/reddit-summarizer.js --version` | Passed | Printed package version and exited 0. |
| `node bin/reddit-summarizer.js --help` | Passed | Help includes existing MVP commands and `auth`. |
| `node bin/reddit-summarizer.js auth --help` | Passed | Lists `login`, `status`, and `logout`. |
| `node bin/reddit-summarizer.js auth login --help` | Passed | Documents timeout, `--no-open`, `--dry-run`, storage, and exit behavior. |
| `node bin/reddit-summarizer.js auth status --help` | Passed | Documents redacted status and exit behavior. |
| `node bin/reddit-summarizer.js auth logout --help` | Passed | Documents `--dry-run`, `--revoke`, storage cleanup, and exit behavior. |
| `timeout 10 node bin/reddit-summarizer.js < /dev/null` | Passed | No-args behavior exited within timeout. |

### Functional Check Evidence

| AC ID | Check ID | Expected | Actual | Status |
| --- | --- | --- | --- | --- |
| AC-001.1, AC-001.2 | F-001 | Auth help and subcommand help list commands/flags/storage/exit details | Binary smoke commands and CLI tests passed | Done |
| AC-002.1, AC-002.6 | F-002 | Login dry-run validates config and previews with no side effects | Isolated env-path dry-run returned valid JSON and did not write `.env` | Done |
| AC-002.2 | F-003 | Authorization URL has Reddit host/path and required params | `/tmp/reddit-auth-url.json` assertion passed | Done |
| AC-002.1, AC-004.2 | F-004 | Missing login config exits 1 with structured JSON stderr and empty stdout | Redirected stdout/stderr check passed | Done |
| AC-003.1, AC-003.2 | F-005 | Status JSON reports redacted metadata and exits 0/1 by auth state | Empty, environment-token, and `.env`-token status checks passed | Done |
| AC-003.3, AC-003.4 | F-006 | Logout dry-run reports planned clear without modifying `.env`; actual logout clears token | Dry-run unchanged assertion and actual logout removal assertion passed | Done |
| AC-003.5 | F-007 | Logout revoke POST shape uses revoke endpoint and token hint | `npx vitest run -t revoke` passed | Done |
| AC-004.3 | F-008 | Secret redaction in outputs/errors/callback HTML/docs | `npx vitest run -t secret` passed; docs grep uses placeholders only | Done |

### Exit Code Evidence

| Scenario | Expected | Actual | Status |
| --- | --- | --- | --- |
| `auth --help` | 0 | 0 | Done |
| `auth login --dry-run --json` with valid dummy config | 0 | 0 | Done |
| `auth login --dry-run --json` with missing client id | 1 | 1 | Done |
| `auth login --dry-run --json` with HTTPS non-loopback redirect | 1 | 1 | Done |
| `auth status --json` with refresh token configured | 0 | 0 | Done |
| `auth status --json` with no refresh token configured | 1 | 1 | Done |
| `auth logout --dry-run --json` | 0 | 0 | Done |
| Unknown auth flag with `--json` | 2 | 2 | Done |

### Integration Check Evidence

| Check ID | Expected | Actual | Status |
| --- | --- | --- | --- |
| I-001 | Mocked login validates auth URL/state flow, exchange, identity, `.env` write, and redacted output | `tests/auth.test.ts` login orchestration test passed | Done |
| I-002 | Callback server handles valid callback, bad state, Reddit error, missing code, timeout, and secret-free HTML | `tests/auth.test.ts` callback tests passed with localhost binding available | Done |
| I-003 | Token store creates/updates/removes `.env` entries while preserving unrelated lines and dry-run behavior | `tests/auth.test.ts` token-store tests passed | Done |

### Acceptance Criteria Evidence

| AC ID | Evidence | Status |
| --- | --- | --- |
| AC-001.1 | CLI command tree in `src/cli.ts`; help smoke and CLI tests | Done |
| AC-001.2 | Help text in `src/cli.ts`; help smoke and CLI tests | Done |
| AC-001.3 | `writeJson` use in auth actions; CLI JSON tests | Done |
| AC-001.4 | No stdin prompts; timeout flag and callback timeout in `src/auth.ts`; tests | Done |
| AC-002.1 | `loadAuthConfig`, `validateRedirectUri`; config error tests | Done |
| AC-002.2 | `buildAuthorizationUrl`; URL tests/assertion | Done |
| AC-002.3 | `startOAuthCallbackServer`; callback tests | Done |
| AC-002.4 | `exchangeAuthorizationCode`; request-shape test | Done |
| AC-002.5 | `runAuthLogin`, `fetchIdentityWithAccessToken`, `storeAuthTokens`; orchestration/token-store tests | Done |
| AC-002.6 | Dry-run branch in `runAuthLogin`; CLI dry-run tests | Done |
| AC-003.1 | `getAuthStatus`; status CLI/unit checks | Done |
| AC-003.2 | Status action sets exit 1 when unauthenticated; CLI tests/checks | Done |
| AC-003.3 | `runAuthLogout`, `removeLocalRefreshToken`, `clearCachedToken`; unit and CLI checks | Done |
| AC-003.4 | Logout dry-run branch and CLI dry-run tests/checks | Done |
| AC-003.5 | `revokeRefreshToken`; revoke tests | Done |
| AC-003.6 | Existing collection/health client tests still pass; stored `.env` auth state loads through dotenv/env-path support | Done |
| AC-004.1 | CLI JSON success tests and functional checks | Done |
| AC-004.2 | Structured JSON error handling in `handleError`; missing config and unknown flag checks | Done |
| AC-004.3 | Redaction tests and docs placeholders | Done |
| AC-004.4 | Auth and CLI Vitest coverage | Done |
| AC-004.5 | Required commands passed | Done |

### Files Changed

- `.env.example`
- `README.md`
- `src/auth.ts`
- `src/cli.ts`
- `src/reddit.ts`
- `tests/auth.test.ts`
- `tests/cli.test.ts`
- `tests/helpers.ts`
- `goals/reddit-cli-auth/PROGRESS.md`

### Remaining Risks

- None known.
