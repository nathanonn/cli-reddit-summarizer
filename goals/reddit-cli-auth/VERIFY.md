# VERIFY.md - Reddit Summarizer CLI Auth

## 1. Verification Philosophy

/goal must verify the result with real evidence, not assumptions.

Passing tests are useful only if they cover the requirements in `GOAL.md`. If a test or check does not cover a requirement, /goal must add a better check or document the gap in `PROGRESS.md`.

## 2. Environment Assumptions

Expected environment:

- Runtime: Node.js 18+ on the host
- Package manager: npm
- Language: TypeScript
- Test framework: Vitest
- Build tool: tsc
- No container environment needed

Host execution rule: all commands run directly on the host's Node.js runtime. The binary is invoked as `node bin/reddit-summarizer.js <args>`. Test commands use `npm test`. There is no container layer.

Sandbox rule: automated tests must mock Reddit and browser interactions, so no external network access is needed for required verification. Optional manual live OAuth checks need network access to `www.reddit.com` and `oauth.reddit.com`, plus localhost binding for the OAuth redirect server using the configured `REDDIT_REDIRECT_URI` port, default `8910`.

Test artifact convention:

- Test specs live under `tests/`
- Fixtures live under `tests/fixtures/`
- Goal verification scripts, if any, live under `goals/reddit-cli-auth/checks/`
- Test output artifacts, if any, live under `goals/reddit-cli-auth/test-artifacts/`

Before running checks, /goal should inspect the repo and confirm commands actually exist.

## 3. Required Commands

Run these before marking the goal complete:

```bash
npm install
npm run build
npm run typecheck
npm test
```

Expected result:

- All commands exit with code 0.
- Any failure must be fixed or documented in `PROGRESS.md` as an external blocker.

## 4. Targeted Checks

Use these for faster inner-loop work while developing:

```bash
npx vitest run tests/auth.test.ts
npx vitest run tests/cli.test.ts
npx vitest run tests/config.test.ts
npx vitest run tests/reddit.test.ts
npx vitest run -t "auth"
npx vitest run -t "logout"
```

When to run:

- After editing auth, config, Reddit client, token-store, CLI, or related tests.
- After adding or updating dependencies.
- Before running the full required command list.

## 5. Binary Smoke Checks

Verify the CLI binary boots and responds to basic commands:

```bash
node bin/reddit-summarizer.js --version
node bin/reddit-summarizer.js --help
node bin/reddit-summarizer.js auth --help
node bin/reddit-summarizer.js auth login --help
node bin/reddit-summarizer.js auth status --help
node bin/reddit-summarizer.js auth logout --help
node bin/reddit-summarizer.js
timeout 10 node bin/reddit-summarizer.js < /dev/null
```

Expected:

- Version prints the package version and exits 0.
- Help prints usage text mentioning MVP commands and `auth`.
- Auth help lists `login`, `status`, and `logout`.
- No-args behavior remains deterministic and exits within 10 seconds.
- No unhandled promise rejections or stack traces.
- No ANSI escape codes when stdout is not a TTY.

## 6. Functional Checks

### AI-Agent Pattern Checks

```bash
REDDIT_CLIENT_ID=test-client REDDIT_CLIENT_SECRET=test-secret REDDIT_REDIRECT_URI=http://127.0.0.1:8910/callback node bin/reddit-summarizer.js auth login --dry-run --json > /tmp/reddit-auth-login-dry-run.json
node -e "const fs=require('fs'); const data=JSON.parse(fs.readFileSync('/tmp/reddit-auth-login-dry-run.json','utf8')); if(!data.dryRun || !data.authorizationUrl || data.authorizationUrl.includes('test-secret')) process.exit(1);"
```

Expected:

- stdout is valid JSON.
- stdout does not contain the client secret, refresh token, access token, or authorization code.
- No browser opens.
- No callback server remains running.
- `.env` is not modified.

```bash
timeout 10 node bin/reddit-summarizer.js auth status --json < /dev/null > /tmp/reddit-auth-status.json
node -e "const fs=require('fs'); JSON.parse(fs.readFileSync('/tmp/reddit-auth-status.json','utf8'));"
```

Expected:

- Command does not hang.
- stdout is valid JSON whether authenticated or not.
- Exit code is 0 when a refresh token is configured and 1 when not configured.

### Check F-001 - AC-001.1 and AC-001.2: Auth Help

```bash
node bin/reddit-summarizer.js auth --help
node bin/reddit-summarizer.js auth login --help
node bin/reddit-summarizer.js auth status --help
node bin/reddit-summarizer.js auth logout --help
```

Expected output:

- stdout: help text mentioning relevant auth commands and flags.
- stderr: empty.
- Exit code: 0 for each command.

Evidence to record in `PROGRESS.md`:

- command run
- help output checked for command/flag names
- exit code

### Check F-002 - AC-002.1 and AC-002.6: Login Dry Run

```bash
REDDIT_CLIENT_ID=test-client REDDIT_CLIENT_SECRET=test-secret REDDIT_REDIRECT_URI=http://127.0.0.1:8910/callback node bin/reddit-summarizer.js auth login --dry-run --json
```

Expected output:

- stdout: valid JSON with `dryRun: true`, authorization URL host `www.reddit.com`, redirect URI `http://127.0.0.1:8910/callback`, scopes containing `identity` and `read`, duration `permanent`, and no secret values.
- stderr: empty, or diagnostics only if browser behavior is described without breaking stdout.
- Exit code: 0.
- No browser, no callback server, no Reddit network call, no `.env` write.

### Check F-003 - AC-002.2: Authorization URL Parameters

```bash
REDDIT_CLIENT_ID=test-client REDDIT_CLIENT_SECRET=test-secret REDDIT_REDIRECT_URI=http://127.0.0.1:8910/callback node bin/reddit-summarizer.js auth login --dry-run --json > /tmp/reddit-auth-url.json
node -e "const fs=require('fs'); const data=JSON.parse(fs.readFileSync('/tmp/reddit-auth-url.json','utf8')); const url=new URL(data.authorizationUrl); const p=url.searchParams; if(url.origin!=='https://www.reddit.com') process.exit(1); if(url.pathname!=='/api/v1/authorize') process.exit(1); if(p.get('client_id')!=='test-client') process.exit(1); if(p.get('response_type')!=='code') process.exit(1); if(p.get('duration')!=='permanent') process.exit(1); if(p.get('redirect_uri')!=='http://127.0.0.1:8910/callback') process.exit(1); if(!p.get('state')) process.exit(1); const scopes=(p.get('scope')||'').split(/[ ,]+/).sort().join(' '); if(scopes!=='identity read') process.exit(1);"
```

Expected output:

- stdout from assertion: empty.
- stderr: empty.
- Exit code: 0.

### Check F-004 - AC-002.1 and AC-004.2: Missing Login Config

```bash
node bin/reddit-summarizer.js auth login --dry-run --json 1>/tmp/reddit-auth-missing-stdout.txt 2>/tmp/reddit-auth-missing-stderr.json
```

Expected output:

- stdout: empty.
- stderr: structured JSON error with `error`, `message`, and `suggestion`.
- Exit code: 1.
- Error text does not print any secret values.

### Check F-005 - AC-003.1 and AC-003.2: Status JSON

```bash
node bin/reddit-summarizer.js auth status --json
```

Expected output:

- stdout: valid JSON object containing `authenticated`, `hasClientId`, `hasClientSecret`, `hasRedirectUri`, and storage/source metadata.
- stderr: empty.
- Exit code: 0 when `REDDIT_REFRESH_TOKEN` is configured, 1 when not configured.
- No token value appears in stdout.

### Check F-006 - AC-003.3 and AC-003.4: Logout Dry Run

```bash
node bin/reddit-summarizer.js auth logout --dry-run --json
```

Expected output:

- stdout: valid JSON object describing whether a local token would be cleared and the storage location.
- stderr: empty.
- Exit code: 0.
- `.env` is not modified.
- No token value appears in stdout.

### Check F-007 - AC-003.5: Logout Revoke Request Shape

Run through Vitest with mocked axios:

```bash
npx vitest run -t "revoke"
```

Expected output:

- Test proves `auth logout --revoke` sends a POST to `https://www.reddit.com/api/v1/revoke_token`.
- Form body includes `token_type_hint=refresh_token`.
- HTTP Basic Auth uses configured client id/secret.
- Test output and snapshots do not contain the fake token value unless the assertion deliberately inspects an in-memory mock argument and does not print it.

### Check F-008 - AC-004.3: Secret Redaction

```bash
npx vitest run -t "secret"
```

Expected output:

- Tests confirm auth success output, errors, callback HTML, status output, and logout output do not contain fake refresh tokens, access tokens, authorization codes, or client secrets.

## 7. Exit Code Checks

Verify the exit code contract from `GOAL.md`.

| Scenario | Expected Exit Code | Verification |
| --- | --- | --- |
| `auth --help` | 0 | `node bin/reddit-summarizer.js auth --help; echo $?` |
| `auth login --dry-run --json` with valid dummy config | 0 | Run Check F-002 and inspect `$?` |
| `auth login --dry-run --json` with missing client id | 1 | Run Check F-004 and inspect `$?` |
| `auth login --dry-run --json` with non-loopback redirect URI | 1 | `REDDIT_CLIENT_ID=x REDDIT_CLIENT_SECRET=y REDDIT_REDIRECT_URI=https://example.com/callback node bin/reddit-summarizer.js auth login --dry-run --json; echo $?` |
| `auth status --json` with refresh token configured | 0 | `REDDIT_REFRESH_TOKEN=fake node bin/reddit-summarizer.js auth status --json; echo $?` |
| `auth status --json` with no refresh token configured | 1 | Run under test helper with env cleared |
| `auth logout --dry-run --json` | 0 | `node bin/reddit-summarizer.js auth logout --dry-run --json; echo $?` |
| Unknown auth flag | 2 | `node bin/reddit-summarizer.js auth status --bad-flag --json; echo $?` |

## 8. Integration Checks

### Check I-001 - Mocked OAuth Login End to End

Setup: Vitest test uses fake client credentials, fake redirect URI, mocked browser opener, mocked token exchange response, mocked identity response, and an isolated temp `.env` path or temp working directory.

```bash
npx vitest run -t "auth login"
```

Expected:

- Authorization URL is generated with Reddit's expected parameters.
- State is validated exactly once.
- Token exchange request uses `grant_type=authorization_code`.
- Identity request uses the received access token.
- `.env` receives `REDDIT_REFRESH_TOKEN` and `REDDIT_USERNAME` without printing token values.
- Final JSON/human output contains only redacted metadata.

### Check I-002 - Mocked Callback Server Behavior

Setup: Vitest test starts the callback server on an ephemeral loopback port or directly exercises the callback handler.

```bash
npx vitest run -t "callback"
```

Expected:

- Valid callback resolves with `code`.
- Mismatched state fails with a structured auth error.
- Reddit `error=access_denied` fails gracefully.
- Missing code fails gracefully.
- Server shuts down after completion or timeout.
- Callback HTML contains no token values or authorization codes.

### Check I-003 - Token Store Behavior

Setup: Vitest test uses a temp directory or temp `.env` path.

```bash
npx vitest run -t "token store"
```

Expected:

- Missing `.env` can be created safely.
- Existing comments and unrelated variables are preserved.
- Existing `REDDIT_REFRESH_TOKEN` is updated or removed without duplicating entries.
- `auth logout --dry-run` does not modify the file.
- Real repository `.env` is never read or written by tests.

## 9. Optional Manual Live Check

Only run this if real Reddit app credentials are available and the registered redirect URI exactly matches the local value:

```bash
cp .env.example .env
# Fill REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET, and REDDIT_REDIRECT_URI with real values.
npm run build
node bin/reddit-summarizer.js auth login
node bin/reddit-summarizer.js auth status --json
node bin/reddit-summarizer.js health --json
```

Expected:

- Browser consent completes.
- `.env` receives a refresh token.
- `auth status --json` reports authenticated without printing the token.
- `health --json` succeeds with the new token.

Do not paste real credential values into `PROGRESS.md`. Record only that the live check was run, whether it passed, and which command shapes were used.

## 10. Documentation Checks

Confirm docs were updated:

```bash
grep -n "auth login" README.md
grep -n "REDDIT_REDIRECT_URI" README.md .env.example
grep -n "REDDIT_REFRESH_TOKEN" README.md .env.example
```

Expected:

- README documents the auth commands and redirect URI setup.
- `.env.example` includes placeholder values only.
- No real secret values appear in tracked files.

## 11. Acceptance Evidence

/goal must fill `goals/reddit-cli-auth/PROGRESS.md` with:

- Commands run and exit codes.
- Functional check evidence for F-001 through F-008 where applicable.
- Integration check evidence for I-001 through I-003.
- Exit code evidence.
- Files changed.
- Any remaining risks or external blockers.
