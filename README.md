# CLI Reddit Summarizer

`reddit-summarizer` is a TypeScript CLI that collects high-signal Reddit posts without running a server. It refreshes a Reddit OAuth token, fetches recent subreddit posts, filters them by score or comment count, optionally attaches top comments, and stores JSON logs under `logs/{subreddit}/{YYYY-MM-DD}.json`.

## Setup

```bash
npm install
npm run build
cp .env.example .env
```

Required environment variables for live Reddit commands:

| Variable | Description |
| --- | --- |
| `REDDIT_CLIENT_ID` | Reddit app client id |
| `REDDIT_CLIENT_SECRET` | Reddit app client secret |
| `REDDIT_USERNAME` | Username used in the Reddit User-Agent |
| `REDDIT_REFRESH_TOKEN` | OAuth refresh token |

`REDDIT_REDIRECT_URI` is not required by this CLI MVP because interactive OAuth login is out of scope.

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
