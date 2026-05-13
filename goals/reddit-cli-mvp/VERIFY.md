# VERIFY.md - Reddit Summarizer CLI MVP

## 0. Setup prerequisites

Before running any checks:

1. Confirm Node.js version is >= 18.0.0.
2. Run `npm install` after `package.json` is created.
3. Run `npm run build` after TypeScript source is created.
4. Confirm `.env.example` documents required env vars.

If any prerequisite fails, fix it before proceeding. Later checks will produce misleading results if the project is not installed or compiled.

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

Sandbox rule: production commands call Reddit API hosts, but required automated tests must mock Reddit and must not require external network access. Optional manual live checks may need network access to `www.reddit.com` and `oauth.reddit.com`.

Test artifact convention:

- Test specs live under `tests/`
- Fixtures live under `tests/fixtures/`
- Goal verification scripts, if any, live under `goals/reddit-cli-mvp/checks/`
- Test output artifacts, if any, live under `goals/reddit-cli-mvp/test-artifacts/`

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
npx vitest run tests/cli.test.ts
npx vitest run tests/config.test.ts
npx vitest run tests/storage.test.ts
npx vitest run tests/reddit.test.ts
npx vitest run -t "dry-run"
```

When to run:

- After editing related source files.
- After adding or updating tests.
- Before running the full required command list.

## 5. Binary Smoke Checks

Verify the CLI binary boots and responds to basic commands:

```bash
node bin/reddit-summarizer.js --version
node bin/reddit-summarizer.js --help
node bin/reddit-summarizer.js collect --help
node bin/reddit-summarizer.js collect-all --help
node bin/reddit-summarizer.js logs --help
node bin/reddit-summarizer.js logs list --help
node bin/reddit-summarizer.js logs read --help
node bin/reddit-summarizer.js health --help
node bin/reddit-summarizer.js
timeout 10 node bin/reddit-summarizer.js < /dev/null
```

Expected:

- Version prints the package version and exits 0.
- Help prints usage text mentioning all MVP commands and exits 0.
- No-args behavior prints help or a usage hint and exits 0 or 2, as documented by the implementation.
- Non-interactive execution exits within 10 seconds.
- No unhandled promise rejections or stack traces.
- No ANSI escape codes when stdout is not a TTY.

## 6. Functional Checks

### AI-Agent Pattern Checks

```bash
node bin/reddit-summarizer.js collect --subreddit ClaudeCode --hours 24 --min-score 10 --min-comments 5 --output both --dry-run --json > /tmp/reddit-summary-dry-run.json
node -e "const fs=require('fs'); JSON.parse(fs.readFileSync('/tmp/reddit-summary-dry-run.json','utf8'));"
```

Expected:

- stdout is valid JSON.
- stderr contains no JSON-breaking data mixed into stdout.
- No Reddit network calls occur.
- No `logs/` file is created by the dry run.

```bash
timeout 10 node bin/reddit-summarizer.js collect --subreddit ClaudeCode --dry-run < /dev/null
```

Expected:

- Command does not hang.
- Exit code is 0 when inputs are valid.

### Check F-001 - AC-001.1: Package and Scripts

```bash
node -e "const pkg=require('./package.json'); if(pkg.name!=='cli-reddit-summarizer') process.exit(1); if(!pkg.bin || !pkg.bin['reddit-summarizer']) process.exit(1); if(!pkg.scripts.build || !pkg.scripts.test || !pkg.scripts.typecheck) process.exit(1);"
```

Expected output:

- stdout: empty
- stderr: empty
- Exit code: 0

Evidence to record in `PROGRESS.md`:

- command run
- package fields checked
- exit code

### Check F-002 - AC-001.2 and AC-001.3: Binary Boots

```bash
npm run build
node bin/reddit-summarizer.js --help
node bin/reddit-summarizer.js --version
```

Expected output:

- stdout: help/version text
- stderr: empty
- Exit code: 0 for each command

### Check F-003 - AC-002.5: Collect Dry Run

```bash
node bin/reddit-summarizer.js collect --subreddit ClaudeCode --hours 12 --min-score 25 --min-comments 8 --comments-per-post 3 --output both --dry-run --json
```

Expected output:

- stdout: valid JSON preview containing subreddit `ClaudeCode`, hours `12`, thresholds, comments limit, output mode, and dry-run status
- stderr: empty, or warnings only
- Exit code: 0
- No Reddit API call and no log file write

### Check F-004 - AC-002.3: Invalid Arguments

```bash
node bin/reddit-summarizer.js collect --subreddit "../bad" --dry-run --json
node bin/reddit-summarizer.js collect --subreddit ClaudeCode --hours 169 --dry-run --json
node bin/reddit-summarizer.js collect --subreddit ClaudeCode --min-score -1 --dry-run --json
```

Expected output:

- stdout: empty
- stderr: structured JSON error for each command
- Exit code: 1 for validation errors or 2 if commander classifies the input as usage

### Check F-005 - AC-003.1: Logs List

Setup a temporary log fixture or run through test code that writes one:

```bash
node bin/reddit-summarizer.js logs list --json
```

Expected output:

- stdout: valid JSON array of log metadata
- stderr: empty
- Exit code: 0

### Check F-006 - AC-003.2: Logs Read

With a known fixture at `logs/ClaudeCode/2026-05-12.json`:

```bash
node bin/reddit-summarizer.js logs read ClaudeCode 2026-05-12 --json
```

Expected output:

- stdout: valid JSON array of posts
- stderr: empty
- Exit code: 0

### Check F-007 - AC-004.1 and AC-004.3: JSON Output and Error Shape

```bash
node bin/reddit-summarizer.js logs read bad/name 2026-05-12 --json 1>/tmp/reddit-summary-stdout.txt 2>/tmp/reddit-summary-stderr.json; test $? -ne 0
node -e "const fs=require('fs'); const err=JSON.parse(fs.readFileSync('/tmp/reddit-summary-stderr.json','utf8')); if(!err.error || !err.message || !err.suggestion) process.exit(1); if(fs.readFileSync('/tmp/reddit-summary-stdout.txt','utf8').trim() !== '') process.exit(1);"
```

Expected output:

- stdout: empty
- stderr: valid structured JSON error
- Exit code: non-zero for the first command, 0 for the assertion command

## 7. Exit Code Checks

Verify the exit code contract from `GOAL.md` Section 7.

| Scenario | Expected Exit Code | Verification |
|----------|--------------------|--------------|
| Successful dry run | 0 | `node bin/reddit-summarizer.js collect --subreddit ClaudeCode --dry-run; echo $?` |
| `--version` | 0 | `node bin/reddit-summarizer.js --version; echo $?` |
| `--help` | 0 | `node bin/reddit-summarizer.js --help; echo $?` |
| Invalid subreddit | 1 or 2, documented | `node bin/reddit-summarizer.js collect --subreddit '../bad' --dry-run; echo $?` |
| Missing required collect config during real call | 1 | `node bin/reddit-summarizer.js collect --subreddit ClaudeCode --json; echo $?` with Reddit env vars unset |
| Missing log file | 1 | `node bin/reddit-summarizer.js logs read ClaudeCode 1900-01-01 --json; echo $?` |
| Unknown flag | 2 | `node bin/reddit-summarizer.js --bad-flag; echo $?` |
| `collect-all` all subreddits fail under mocked test | 1 | Covered by Vitest integration test |

## 8. Integration Checks

### Check I-001 - Mocked End-to-End Single Collect

Setup: Vitest test uses mocked Reddit token refresh, mocked `/r/{subreddit}/new`, mocked comments response, and an isolated temporary `logs/` directory.

```bash
npx vitest run -t "collect single subreddit"
```

Expected:

- 15 mocked posts are fetched.
- OR filtering keeps posts meeting score or comment thresholds.
- Top-level comments are attached to filtered posts.
- JSON log file is written when `--output log|both`.
- Result includes `postsCollected`, `postsFiltered`, `timeRange`, and `filePath`.

### Check I-002 - Mocked End-to-End Collect All With Partial Failure

Setup: Vitest test uses a config with at least three subreddits and mocked Reddit responses where one subreddit fails with 404.

```bash
npx vitest run -t "collect-all partial failure"
```

Expected:

- Successful subreddits return `status: "ok"`.
- The failing subreddit returns `status: "error"` with a safe message.
- Later subreddits still run after the failure.
- Overall command exits 0 when at least one subreddit succeeds.

### Check I-003 - Health With Mocked Reddit Identity

Setup: Vitest test mocks token refresh and `/api/v1/me`.

```bash
npx vitest run -t "health"
```

Expected:

- Successful mocked identity exits 0 and reports username metadata.
- Missing refresh token exits 1 and never prints token values.

## 9. Regression Checks

/goal must confirm these behaviors still work:

- [ ] No prior local CLI behavior exists, so greenfield scaffold does not regress existing code.
- [ ] Binary boots without errors.
- [ ] `--version` and `--help` print.
- [ ] No unhandled promise rejections under any tested path.
- [ ] Existing tests pass after they are created.

## 10. Security Checks

/goal must verify:

- [ ] Secret env var values do not appear in stdout, including `--json` output.
- [ ] Secret env var values do not appear in error messages.
- [ ] Secret env var values do not appear in `--debug` or verbose output.
- [ ] `.env` is listed in `.gitignore`.
- [ ] No credentials are hard-coded in source files.
- [ ] User-provided log paths cannot escape `logs/{subreddit}/{date}.json`.
- [ ] No shell injection via user-provided arguments.

## 11. Documentation Checks

/goal must verify:

- [ ] `README.md` includes the tool name and usage examples for every MVP command.
- [ ] Commands in `README.md` match implemented flags and command names.
- [ ] Configuration names in docs match the code.
- [ ] `.env.example` contains placeholders, not real credentials.
- [ ] `AGENTS.md` lists canonical build/test commands.
- [ ] `CLAUDE.md` explains when AI agents should use `--json` and `--dry-run`.

## 12. Evidence Format

/goal must add this section to `goals/reddit-cli-mvp/PROGRESS.md` before marking complete. The tables below are schema-only examples; leave data rows empty until /goal populates them at completion time.

```md
## Final Verification Evidence

### Commands Run

| Command | Result | Notes |
| ------- | ------ | ----- |
|         |        |       |

### Functional Check Evidence

| AC ID | Check ID | Expected | Actual | Status |
| ----- | -------- | -------- | ------ | ------ |
|       |          |          |        |        |

### Exit Code Evidence

| Scenario | Expected | Actual | Status |
| -------- | -------- | ------ | ------ |
|          |          |        |        |

### Integration Check Evidence

| Check ID | Expected | Actual | Status |
| -------- | -------- | ------ | ------ |
|          |          |        |        |

### Acceptance Criteria Evidence

| AC ID | Evidence | Status |
| ----- | -------- | ------ |
|       |          |        |

### Files Changed

- _(populated by /goal)_

### Remaining Risks

- _(populated by /goal, "None known" if clean)_
```

## 13. Failure Handling

If a required check fails:

1. Identify whether the failure is related to this goal.
2. Fix related failures.
3. Re-run the targeted check.
4. Re-run the full required-command list before completion.
5. If unrelated or blocked, document it in `PROGRESS.md` and continue with the next item.

/goal must not mark the goal complete if any required verification is missing, failing, or uncertain.

## 14. Budget-Limit Behavior

If /goal reaches a token or time budget:

- Stop new substantive work.
- Update `goals/reddit-cli-mvp/PROGRESS.md` with completed requirements, unverified requirements, blockers, and the recommended next `/goal` objective.
