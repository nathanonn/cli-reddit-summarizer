import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command, CommanderError, InvalidArgumentError } from 'commander';
import dotenv from 'dotenv';
import { getAuthStatus, runAuthLogin, runAuthLogout } from './auth.js';
import { collectSubreddit, dryRunPayload, resolveCollectAllPlans, resolveCollectPlan } from './collect.js';
import { loadConfig, validateRedditCredentials } from './config.js';
import { CliError, formatError, toCliError } from './errors.js';
import { getRateLimitSnapshot } from './rateLimit.js';
import { fetchIdentity, resetRedditClient } from './reddit.js';
import { listLogs, readLog } from './storage.js';
import type { CollectErrorResult, CollectResult } from './types.js';
import { validateDate, validateSubredditName } from './validation.js';
import { formatCollectAllResults, formatCollectResult, formatLogList, formatPosts, writeHuman, writeJson } from './output.js';

if (process.env.REDDIT_SUMMARIZER_SKIP_DOTENV !== '1') {
  dotenv.config(process.env.REDDIT_ENV_PATH ? { path: process.env.REDDIT_ENV_PATH } : undefined);
}

function packageVersion(): string {
  const current = fileURLToPath(import.meta.url);
  let dir = path.dirname(current);

  while (dir !== path.dirname(dir)) {
    const packagePath = path.join(dir, 'package.json');
    if (fs.existsSync(packagePath)) {
      const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8')) as { version?: string };
      return pkg.version ?? '0.0.0';
    }
    dir = path.dirname(dir);
  }

  return '0.0.0';
}

function parseInteger(value: string): string {
  if (!/^-?\d+$/.test(value)) {
    throw new InvalidArgumentError('must be an integer');
  }
  return value;
}

function addCollectionOptions(command: Command): Command {
  return command
    .option('--min-score <n>', 'minimum score threshold', parseInteger)
    .option('--min-comments <n>', 'minimum comments threshold', parseInteger)
    .option('--hours <n>', 'lookback window in hours, 1-168', parseInteger)
    .option('--comments-per-post <n>', 'number of top comments to fetch per filtered post', parseInteger)
    .option('--output <mode>', 'output mode: log, response, both', 'log')
    .option('--dry-run', 'validate and preview without Reddit calls or log writes');
}

function formatAuthStatus(status: ReturnType<typeof getAuthStatus>): string {
  const lines = [
    `Authenticated: ${status.authenticated ? 'yes' : 'no'}`,
    `Refresh token source: ${status.tokenSource ?? 'not configured'}`,
    `Client id configured: ${status.hasClientId ? 'yes' : 'no'}`,
    `Client secret configured: ${status.hasClientSecret ? 'yes' : 'no'}`,
    `Redirect URI configured: ${status.hasRedirectUri ? 'yes' : 'no'}`,
    `Username: ${status.username ?? 'unknown'}`,
    `Auth store: ${status.envPath}`,
  ];
  if (status.duplicateLocalRefreshTokenEntries > 0) {
    lines.push(`Duplicate local refresh-token entries: ${status.duplicateLocalRefreshTokenEntries}`);
  }
  if (status.malformedEnvLines.length > 0) {
    lines.push(`Malformed .env lines: ${status.malformedEnvLines.join(', ')}`);
  }
  return lines.join('\n');
}

function formatAuthLoginResult(result: Awaited<ReturnType<typeof runAuthLogin>>): string {
  if (!('authenticated' in result)) {
    return [
      'Auth login dry run',
      `Authorization URL: ${result.authorizationUrl}`,
      `Redirect URI: ${result.redirectUri}`,
      `Scopes: ${result.scopes.join(' ')}`,
      `Duration: ${result.duration}`,
      `Timeout: ${result.timeoutSeconds} seconds`,
      'No browser, callback server, token exchange, identity check, or .env write would occur.',
    ].join('\n');
  }

  return [`Authenticated as ${result.username}`, `Stored refresh token in ${result.storage}`, `Scopes: ${result.scopes.join(' ')}`].join('\n');
}

function formatAuthLogoutResult(result: Awaited<ReturnType<typeof runAuthLogout>>): string {
  if (result.dryRun) {
    const planned = result.wouldClear && result.wouldClear.length > 0 ? result.wouldClear.join(', ') : 'nothing';
    return [`Auth logout dry run`, `Would clear: ${planned}`, `Auth store: ${result.envPath}`, `Would revoke token: no`].join('\n');
  }

  return [
    result.cleared ? 'Cleared local Reddit refresh token.' : 'No local Reddit refresh token was configured.',
    `Revoked with Reddit: ${result.revoked ? 'yes' : 'no'}`,
    'Cleared in-process access-token cache.',
  ].join('\n');
}

function buildProgram(argv = process.argv): Command {
  const program = new Command();

  program
    .name('reddit-summarizer')
    .description('Collect high-signal Reddit posts from the command line.')
    .version(packageVersion())
    .option('--json', 'print machine-readable JSON to stdout')
    .option('--debug', 'print stack traces for unexpected errors')
    .exitOverride()
    .configureOutput({
      writeOut: (value) => fs.writeSync(1, value),
      writeErr: (value) => {
        if (!wantsJson(argv)) {
          fs.writeSync(2, value);
        }
      },
    })
    .showHelpAfterError(false)
    .showSuggestionAfterError(false);

  addCollectionOptions(
    program
      .command('collect')
      .description('Collect filtered posts for one subreddit.')
      .requiredOption('--subreddit <name>', 'subreddit name'),
  ).action(async (options: Record<string, unknown>, command: Command) => {
    const globals = command.optsWithGlobals() as { json?: boolean };
    const config = loadConfig({ requireSubreddits: false });
    const plan = resolveCollectPlan(config, {
      subreddit: String(options.subreddit),
      minScore: options.minScore,
      minComments: options.minComments,
      hours: options.hours,
      commentsPerPost: options.commentsPerPost,
      output: options.output,
    });

    if (options.dryRun) {
      globals.json ? writeJson(dryRunPayload('collect', plan)) : writeHuman(formatCollectResult({
        subreddit: plan.subreddit,
        postsCollected: 0,
        postsFiltered: 0,
        timeRange: {
          from: new Date(Date.now() - plan.hours * 3600 * 1000).toISOString(),
          to: new Date().toISOString(),
        },
      }));
      return;
    }

    validateRedditCredentials();
    resetRedditClient();
    const result = await collectSubreddit(plan);
    globals.json ? writeJson(result) : writeHuman(formatCollectResult(result));
  });

  addCollectionOptions(program.command('collect-all').description('Collect filtered posts for all configured subreddits.')).action(
    async (options: Record<string, unknown>, command: Command) => {
      const globals = command.optsWithGlobals() as { json?: boolean };
      const config = loadConfig({ requireSubreddits: true });
      const plans = resolveCollectAllPlans(config, {
        minScore: options.minScore,
        minComments: options.minComments,
        hours: options.hours,
        commentsPerPost: options.commentsPerPost,
        output: options.output,
      });

      if (options.dryRun) {
        globals.json ? writeJson(dryRunPayload('collect-all', plans)) : writeHuman(`Would collect ${plans.length} subreddit(s).`);
        return;
      }

      validateRedditCredentials();
      resetRedditClient();

      const results: Array<CollectResult | CollectErrorResult> = [];
      for (const plan of plans) {
        try {
          results.push({ ...(await collectSubreddit(plan)), status: 'ok' });
        } catch (error) {
          const cliError = toCliError(error);
          fs.writeSync(2, `r/${plan.subreddit}: ${cliError.message}\n`);
          results.push({
            subreddit: plan.subreddit,
            status: 'error',
            error: cliError.message,
            ...(cliError.retryAfter !== undefined ? { retryAfter: cliError.retryAfter } : {}),
          });
        }
      }

      globals.json ? writeJson(results) : writeHuman(formatCollectAllResults(results));
      if (results.every((result) => 'status' in result && result.status === 'error')) {
        throw new CliError('REDDIT_API_ERROR', 'All configured subreddits failed.', 'Check credentials, subreddit names, and Reddit connectivity.');
      }
    },
  );

  const logs = program.command('logs').description('Inspect stored JSON logs.');

  logs
    .command('list')
    .description('List available log files.')
    .option('--subreddit <name>', 'filter by subreddit')
    .action((options: { subreddit?: string }, command: Command) => {
      const globals = command.optsWithGlobals() as { json?: boolean };
      const subreddit = options.subreddit ? validateSubredditName(options.subreddit) : undefined;
      const entries = listLogs(subreddit);
      globals.json ? writeJson(entries) : writeHuman(formatLogList(entries));
    });

  logs
    .command('read')
    .description('Read one log file.')
    .argument('<subreddit>', 'subreddit name')
    .argument('<date>', 'UTC date in YYYY-MM-DD format')
    .action((subredditValue: string, dateValue: string, _options: unknown, command: Command) => {
      const globals = command.optsWithGlobals() as { json?: boolean };
      const subreddit = validateSubredditName(subredditValue);
      const date = validateDate(dateValue);
      const posts = readLog(subreddit, date);
      globals.json ? writeJson(posts) : writeHuman(formatPosts(posts));
    });

  const auth = program
    .command('auth')
    .description('Manage local Reddit OAuth authentication without printing secrets.')
    .addHelpText(
      'after',
      `
Commands:
  login   Complete Reddit OAuth using a temporary loopback callback server.
  status  Inspect redacted local auth state.
  logout  Clear the locally stored refresh token.

Auth data is stored in .env by default. Use --json for machine-readable output.`,
    );

  auth
    .command('login')
    .description('Obtain and store a Reddit refresh token using Authorization Code OAuth.')
    .option('--timeout-seconds <n>', 'seconds to wait for the loopback OAuth callback before exit code 1', parseInteger, String(120))
    .option('--no-open', 'print the authorization URL without opening a browser')
    .option('--dry-run', 'validate config and preview the OAuth URL without side effects')
    .addHelpText(
      'after',
      `
Requires REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET, and REDDIT_REDIRECT_URI.
The redirect URI must be a loopback http URL such as http://127.0.0.1:8910/callback.
On success, REDDIT_REFRESH_TOKEN and REDDIT_USERNAME are stored in .env without printing token values.
Exit codes: 0 success, 1 config/auth/network/timeout error, 2 usage error.`,
    )
    .action(async (options: { timeoutSeconds?: string; open?: boolean; dryRun?: boolean }, command: Command) => {
      const globals = command.optsWithGlobals() as { json?: boolean };
      const result = await runAuthLogin({
        dryRun: Boolean(options.dryRun),
        timeoutSeconds: options.timeoutSeconds,
        openBrowser: options.open !== false,
        diagnostics: (message) => fs.writeSync(2, `${message}\n`),
      });
      globals.json ? writeJson(result) : writeHuman(formatAuthLoginResult(result));
    });

  auth
    .command('status')
    .description('Show redacted Reddit auth status without contacting Reddit.')
    .addHelpText(
      'after',
      `
Reads environment variables and .env, then reports whether a refresh token is configured.
No token values or client secrets are printed. Exit codes: 0 authenticated, 1 not authenticated, 2 usage error.`,
    )
    .action((_options: unknown, command: Command) => {
      const globals = command.optsWithGlobals() as { json?: boolean };
      const status = getAuthStatus();
      globals.json ? writeJson(status) : writeHuman(formatAuthStatus(status));
      if (!status.authenticated) {
        process.exitCode = 1;
      }
    });

  auth
    .command('logout')
    .description('Clear the locally stored Reddit refresh token.')
    .option('--dry-run', 'preview local auth state that would be cleared without modifying .env')
    .option('--revoke', 'revoke the refresh token with Reddit before clearing local state')
    .addHelpText(
      'after',
      `
By default this removes REDDIT_REFRESH_TOKEN from .env, preserves unrelated entries, and clears the in-process token cache.
With --revoke, the refresh token is posted to Reddit's revoke endpoint before local cleanup.
No token values or client secrets are printed. Exit codes: 0 success, 1 auth/network/filesystem error, 2 usage error.`,
    )
    .action(async (options: { dryRun?: boolean; revoke?: boolean }, command: Command) => {
      const globals = command.optsWithGlobals() as { json?: boolean };
      const result = await runAuthLogout({ dryRun: Boolean(options.dryRun), revoke: Boolean(options.revoke) });
      globals.json ? writeJson(result) : writeHuman(formatAuthLogoutResult(result));
    });

  program.command('health').description('Check Reddit credentials and API connectivity.').action(async (_options: unknown, command: Command) => {
    const globals = command.optsWithGlobals() as { json?: boolean };
    validateRedditCredentials();
    resetRedditClient();
    const identity = await fetchIdentity();
    const result = {
      ok: true,
      checks: {
        refreshToken: 'ok',
        identity: { ok: true, username: identity.username },
      },
      rateLimit: getRateLimitSnapshot(),
    };
    globals.json ? writeJson(result) : writeHuman(`Reddit connectivity ok as ${identity.username}`);
  });

  return program;
}

function wantsJson(argv: string[]): boolean {
  return argv.includes('--json');
}

function wantsDebug(argv: string[]): boolean {
  return argv.includes('--debug') || process.env.DEBUG !== undefined;
}

function handleError(error: unknown, json: boolean, debug: boolean): void {
  if (error instanceof CommanderError) {
    if (error.exitCode === 0) {
      process.exitCode = 0;
      return;
    }
    const cliError = new CliError('USAGE_ERROR', error.message, 'Run with --help to see valid commands and options.', 2);
    if (json) {
      fs.writeSync(2, `${JSON.stringify(formatError(cliError))}\n`);
    }
    process.exitCode = 2;
    return;
  }

  const cliError = toCliError(error);
  if (json) {
    fs.writeSync(2, `${JSON.stringify(formatError(cliError))}\n`);
  } else {
    fs.writeSync(2, `${cliError.error}: ${cliError.message}\nSuggestion: ${cliError.suggestion}\n`);
  }
  if (debug && !(error instanceof CliError)) {
    fs.writeSync(2, `${error instanceof Error && error.stack ? error.stack : String(error)}\n`);
  }
  process.exitCode = cliError.exitCode;
}

export async function main(argv = process.argv): Promise<void> {
  const program = buildProgram(argv);

  if (argv.length <= 2) {
    fs.writeSync(1, program.helpInformation());
    process.exitCode = 0;
    return;
  }

  try {
    await program.parseAsync(argv);
  } catch (error) {
    handleError(error, wantsJson(argv), wantsDebug(argv));
  }
}
