import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig, validateRedditCredentials } from '../src/config.js';
import { CliError } from '../src/errors.js';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe('config', () => {
  it('loads env subreddit config with defaults and overrides', () => {
    process.env.REDDIT_SUBREDDITS = JSON.stringify([{ name: 'ClaudeCode', minScore: 20 }]);
    process.env.REDDIT_DEFAULT_MIN_COMMENTS = '8';
    process.env.REDDIT_DEFAULT_HOURS_BACK = '12';

    const config = loadConfig({ requireSubreddits: true });

    expect(config.subreddits).toEqual([{ name: 'ClaudeCode', minScore: 20, minComments: 8 }]);
    expect(config.defaults.hoursBack).toBe(12);
  });

  it('rejects duplicate configured subreddit names', () => {
    process.env.REDDIT_SUBREDDITS = JSON.stringify([{ name: 'ClaudeCode' }, { name: 'claudecode' }]);

    expect(() => loadConfig({ requireSubreddits: true })).toThrow(CliError);
  });

  it('requires refresh-token credentials only for live Reddit commands', () => {
    delete process.env.REDDIT_CLIENT_ID;
    delete process.env.REDDIT_CLIENT_SECRET;
    delete process.env.REDDIT_USERNAME;
    delete process.env.REDDIT_REFRESH_TOKEN;

    expect(() => validateRedditCredentials()).toThrow(/REDDIT_CLIENT_ID/);
  });
});
