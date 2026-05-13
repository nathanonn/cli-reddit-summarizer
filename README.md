# CLI Reddit Summarizer

`reddit-summarizer` is a TypeScript CLI that collects high-signal Reddit posts without running a server. It refreshes a Reddit OAuth token, fetches recent subreddit posts, filters them by score or comment count, optionally attaches top comments, and stores JSON logs under `logs/{subreddit}/{YYYY-MM-DD}.json`.

## Setup

```bash
npm install
npm run build
cp .env.example .env
```

Required environment variables for Reddit OAuth login:

| Variable | Description |
| --- | --- |
| `REDDIT_CLIENT_ID` | Reddit app client id |
| `REDDIT_CLIENT_SECRET` | Reddit app client secret |
| `REDDIT_REDIRECT_URI` | Loopback redirect URI registered on the Reddit app, for example `http://127.0.0.1:8910/callback` |

`auth login` stores `REDDIT_REFRESH_TOKEN` and updates `REDDIT_USERNAME` in `.env` after a successful Reddit authorization. If you already have a refresh token, you can still populate `REDDIT_REFRESH_TOKEN` and `REDDIT_USERNAME` manually.

Configure `collect-all` with `config.json` or `REDDIT_SUBREDDITS`:

```json
{
  "subreddits": [
    { "name": "ClaudeCode", "minScore": 10, "minComments": 5 }
  ],
  "defaults": {
    "minScore": 10,
    "minComments": 5,
    "hoursBack": 24,
    "commentsPerPost": 10
  }
}
```

## Commands

```bash
node bin/reddit-summarizer.js --help
node bin/reddit-summarizer.js --version
node bin/reddit-summarizer.js collect --subreddit ClaudeCode --dry-run --json
node bin/reddit-summarizer.js collect --subreddit ClaudeCode --hours 24 --min-score 10 --min-comments 5 --comments-per-post 3 --output both --json
REDDIT_SUBREDDITS='[{"name":"ClaudeCode","minScore":10}]' node bin/reddit-summarizer.js collect-all --dry-run --json
node bin/reddit-summarizer.js collect-all --output log
node bin/reddit-summarizer.js logs list --json
node bin/reddit-summarizer.js logs read ClaudeCode 2026-05-12 --json
node bin/reddit-summarizer.js health --json
node bin/reddit-summarizer.js auth login --dry-run --json
node bin/reddit-summarizer.js auth login --no-open --timeout-seconds 120
node bin/reddit-summarizer.js auth status --json
node bin/reddit-summarizer.js auth logout --dry-run --json
node bin/reddit-summarizer.js auth logout --revoke --json
```

`collect` and `collect-all` support:

| Flag | Description |
| --- | --- |
| `--min-score <n>` | Non-negative score threshold |
| `--min-comments <n>` | Non-negative comment threshold |
| `--hours <n>` | Lookback window, 1 to 168 hours |
| `--comments-per-post <n>` | Top-level comments to fetch per filtered post |
| `--output log\|response\|both` | Write logs, print posts, or both |
| `--dry-run` | Validate and preview without Reddit calls or log writes |
| `--json` | Print valid JSON to stdout |

Filtering uses OR logic: a post is kept when `score >= minScore` or `numComments >= minComments`.

## Authentication

`auth login` uses Reddit's Authorization Code OAuth flow with `duration=permanent` and scopes `identity read`. It starts a temporary loopback callback server from `REDDIT_REDIRECT_URI`, opens the authorization URL when possible, verifies the authenticated Reddit identity, then stores only local refresh-token state in `.env`.

Auth commands are safe for automation:

| Command | Behavior |
| --- | --- |
| `auth login --dry-run --json` | Validates config and prints a JSON preview without opening a browser, binding a callback server, calling Reddit, or writing `.env` |
| `auth status --json` | Prints redacted local auth metadata; exits `0` when a refresh token is configured and `1` when not configured |
| `auth logout --dry-run --json` | Shows what local auth state would be cleared without modifying `.env` |
| `auth logout --revoke --json` | Revokes the refresh token with Reddit, clears the local `.env` refresh token, and clears the in-process access-token cache |

Authorization URLs, browser notices, warnings, and errors are written to stderr. JSON success output is written to stdout. Token values, access tokens, authorization codes, and client secrets are not printed.

## Exit Codes

| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Runtime, validation, configuration, network, or filesystem error |
| `2` | CLI usage error |

When `--json` is active, errors are written to stderr as:

```json
{ "error": "CODE", "message": "Human-readable message.", "suggestion": "Next step." }
```

Secrets such as client secrets, refresh tokens, access tokens, and `.env` values are never printed.
