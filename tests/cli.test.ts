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
});
