import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runCli } from './helpers.js';

let tempDir: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reddit-cli-cli-'));
});

afterEach(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('cli', () => {
  it('boots help, version, and no-args behavior', async () => {
    const version = await runCli(['--version']);
    const help = await runCli(['--help']);
    const noArgs = await runCli([]);

    expect(version.code).toBe(0);
    expect(version.stdout.trim()).toBe('0.1.0');
    expect(help.code).toBe(0);
    expect(help.stdout).toContain('collect-all');
    expect(help.stdout).toContain('auth');
    expect(noArgs.code).toBe(0);
    expect(noArgs.stdout).toContain('Usage: reddit-summarizer');
  }, 15_000);

  it('prints valid JSON for dry-run and performs no log writes', async () => {
    const result = await runCli(
      [
        'collect',
        '--subreddit',
        'ClaudeCode',
        '--hours',
        '12',
        '--min-score',
        '25',
        '--min-comments',
        '8',
        '--comments-per-post',
        '3',
        '--output',
        'both',
        '--dry-run',
        '--json',
      ],
      { REDDIT_LOGS_DIR: tempDir },
    );

    const parsed = JSON.parse(result.stdout);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(parsed).toMatchObject({
      dryRun: true,
      command: 'collect',
      subreddit: 'ClaudeCode',
      hours: 12,
      minScore: 25,
      minComments: 8,
      commentsPerPost: 3,
      output: 'both',
      wouldCallReddit: false,
      wouldWriteLog: true,
    });
    expect(fs.existsSync(path.join(tempDir, 'ClaudeCode'))).toBe(false);
  });

  it('returns structured JSON validation errors on stderr', async () => {
    const result = await runCli(['collect', '--subreddit', '../bad', '--dry-run', '--json']);

    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(JSON.parse(result.stderr)).toMatchObject({
      error: 'VALIDATION_ERROR',
      suggestion: expect.any(String),
    });
  });

  it('lists and reads logs as JSON', async () => {
    const subDir = path.join(tempDir, 'ClaudeCode');
    fs.mkdirSync(subDir, { recursive: true });
    fs.writeFileSync(
      path.join(subDir, '2026-05-12.json'),
      JSON.stringify([
        {
          id: 'abc',
          title: 'Stored post',
          author: 'u/tester',
          score: 42,
          numComments: 7,
          url: 'https://reddit.com/example',
          selfText: '',
          createdUtc: '2026-05-12T00:00:00.000Z',
          flair: null,
          comments: [],
        },
      ]),
      'utf8',
    );

    const list = await runCli(['logs', 'list', '--json'], { REDDIT_LOGS_DIR: tempDir });
    const read = await runCli(['logs', 'read', 'ClaudeCode', '2026-05-12', '--json'], { REDDIT_LOGS_DIR: tempDir });

    expect(list.code).toBe(0);
    expect(JSON.parse(list.stdout)).toMatchObject([{ subreddit: 'ClaudeCode', date: '2026-05-12', postCount: 1 }]);
    expect(read.code).toBe(0);
    expect(JSON.parse(read.stdout)).toMatchObject([{ id: 'abc', title: 'Stored post' }]);
  });

  it('uses exit code 1 for missing live Reddit credentials', async () => {
    const result = await runCli(['collect', '--subreddit', 'ClaudeCode', '--json']);

    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(JSON.parse(result.stderr)).toMatchObject({ error: 'CONFIG_ERROR' });
  });

  it('uses exit code 2 for usage errors', async () => {
    const result = await runCli(['--bad-flag', '--json']);

    expect(result.code).toBe(2);
  });

  it('lists auth commands and auth subcommand flags in help', async () => {
    const auth = await runCli(['auth', '--help']);
    const login = await runCli(['auth', 'login', '--help']);
    const status = await runCli(['auth', 'status', '--help']);
    const logout = await runCli(['auth', 'logout', '--help']);

    expect(auth.code).toBe(0);
    expect(auth.stderr).toBe('');
    expect(auth.stdout).toContain('login');
    expect(auth.stdout).toContain('status');
    expect(auth.stdout).toContain('logout');
    expect(login.code).toBe(0);
    expect(login.stderr).toBe('');
    expect(login.stdout).toContain('--timeout-seconds');
    expect(login.stdout).toContain('--no-open');
    expect(login.stdout).toContain('--dry-run');
    expect(login.stdout).toContain('REDDIT_REFRESH_TOKEN');
    expect(status.code).toBe(0);
    expect(status.stderr).toBe('');
    expect(status.stdout).toContain('Exit codes');
    expect(logout.code).toBe(0);
    expect(logout.stderr).toBe('');
    expect(logout.stdout).toContain('--revoke');
    expect(logout.stdout).toContain('--dry-run');
  }, 15_000);

  it('prints auth login dry-run JSON without side effects or secrets', async () => {
    const envPath = path.join(tempDir, '.env');
    const result = await runCli(
      ['auth', 'login', '--dry-run', '--json'],
      {
        REDDIT_CLIENT_ID: 'test-client',
        REDDIT_CLIENT_SECRET: 'test-secret',
        REDDIT_REDIRECT_URI: 'http://127.0.0.1:8910/callback',
        REDDIT_ENV_PATH: envPath,
      },
    );

    const parsed = JSON.parse(result.stdout);
    const authorizationUrl = new URL(parsed.authorizationUrl);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(parsed).toMatchObject({
      dryRun: true,
      redirectUri: 'http://127.0.0.1:8910/callback',
      scopes: ['identity', 'read'],
      duration: 'permanent',
      timeoutSeconds: 120,
    });
    expect(authorizationUrl.origin).toBe('https://www.reddit.com');
    expect(authorizationUrl.pathname).toBe('/api/v1/authorize');
    expect(authorizationUrl.searchParams.get('response_type')).toBe('code');
    expect(authorizationUrl.searchParams.get('duration')).toBe('permanent');
    expect(result.stdout).not.toContain('test-secret');
    expect(fs.existsSync(envPath)).toBe(false);
  });

  it('returns structured auth login config errors on stderr', async () => {
    const result = await runCli(['auth', 'login', '--dry-run', '--json'], { REDDIT_ENV_PATH: path.join(tempDir, '.env') });

    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(JSON.parse(result.stderr)).toMatchObject({
      error: 'CONFIG_ERROR',
      message: expect.stringContaining('REDDIT_CLIENT_ID'),
      suggestion: expect.any(String),
    });
  });

  it('prints auth status JSON with deterministic authenticated and unauthenticated exit codes', async () => {
    const envPath = path.join(tempDir, '.env');
    const unauthenticated = await runCli(['auth', 'status', '--json'], { REDDIT_ENV_PATH: envPath });

    expect(unauthenticated.code).toBe(1);
    expect(unauthenticated.stderr).toBe('');
    expect(JSON.parse(unauthenticated.stdout)).toMatchObject({
      authenticated: false,
      refreshTokenConfigured: false,
      tokenSource: null,
      hasClientId: false,
      hasClientSecret: false,
      hasRedirectUri: false,
    });

    const authenticated = await runCli(['auth', 'status', '--json'], {
      REDDIT_ENV_PATH: envPath,
      REDDIT_REFRESH_TOKEN: 'fake-refresh-token',
      REDDIT_CLIENT_ID: 'test-client',
      REDDIT_CLIENT_SECRET: 'test-secret',
      REDDIT_REDIRECT_URI: 'http://127.0.0.1:8910/callback',
    });
    const parsed = JSON.parse(authenticated.stdout);

    expect(authenticated.code).toBe(0);
    expect(authenticated.stderr).toBe('');
    expect(parsed).toMatchObject({
      authenticated: true,
      refreshTokenConfigured: true,
      tokenSource: 'environment',
      hasClientId: true,
      hasClientSecret: true,
      hasRedirectUri: true,
    });
    expect(authenticated.stdout).not.toContain('fake-refresh-token');
    expect(authenticated.stdout).not.toContain('test-secret');
  });

  it('prints auth logout dry-run JSON without modifying .env or printing token values', async () => {
    const envPath = path.join(tempDir, '.env');
    fs.writeFileSync(envPath, ['KEEP=value', 'REDDIT_REFRESH_TOKEN=fake-refresh-token'].join('\n'), 'utf8');
    const before = fs.readFileSync(envPath, 'utf8');

    const result = await runCli(['auth', 'logout', '--dry-run', '--json'], { REDDIT_ENV_PATH: envPath });
    const parsed = JSON.parse(result.stdout);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(parsed).toMatchObject({
      dryRun: true,
      cleared: false,
      hadLocalRefreshToken: true,
      revoked: false,
      clearedCache: false,
      wouldClear: ['REDDIT_REFRESH_TOKEN'],
    });
    expect(fs.readFileSync(envPath, 'utf8')).toBe(before);
    expect(result.stdout).not.toContain('fake-refresh-token');
  });

  it('uses exit code 2 for unknown auth flags', async () => {
    const result = await runCli(['auth', 'status', '--bad-flag', '--json'], { REDDIT_ENV_PATH: path.join(tempDir, '.env') });

    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(JSON.parse(result.stderr)).toMatchObject({ error: 'USAGE_ERROR' });
  });
});
