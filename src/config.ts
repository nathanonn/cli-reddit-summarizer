import fs from 'node:fs';
import path from 'node:path';
import { CliError } from './errors.js';
import type { AppConfig, ResolvedSubredditConfig } from './types.js';
import { parseHours, parseNonNegativeInteger, validateSubredditList } from './validation.js';

const CONFIG_PATH = path.join(process.cwd(), 'config.json');

const BUILT_IN_DEFAULTS = {
  minScore: 10,
  minComments: 5,
  hoursBack: 24,
  commentsPerPost: 10,
};

interface RawConfig {
  subreddits?: unknown;
  defaults?: Record<string, unknown>;
}

export interface LoadConfigOptions {
  requireSubreddits?: boolean;
}

function readConfigFile(): RawConfig {
  try {
    const content = fs.readFileSync(CONFIG_PATH, 'utf8');
    return JSON.parse(content) as RawConfig;
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT') {
      return {};
    }
    if (error instanceof SyntaxError) {
      throw new CliError('CONFIG_ERROR', `config.json contains invalid JSON: ${error.message}`, 'Fix config.json or remove it.');
    }
    throw new CliError('CONFIG_ERROR', `Unable to read config.json: ${(error as Error).message}`, 'Check config.json permissions and contents.');
  }
}

function readEnvSubreddits(): unknown | undefined {
  if (!process.env.REDDIT_SUBREDDITS) {
    return undefined;
  }
  try {
    return JSON.parse(process.env.REDDIT_SUBREDDITS);
  } catch {
    throw new CliError(
      'CONFIG_ERROR',
      'REDDIT_SUBREDDITS must be a valid JSON array.',
      'Example: REDDIT_SUBREDDITS=\'[{"name":"typescript","minScore":10}]\'',
    );
  }
}

function parseEnvInteger(name: string): number | undefined {
  const value = process.env[name];
  if (value === undefined || value === '') {
    return undefined;
  }
  return parseNonNegativeInteger(value, name);
}

function parseDefaultInteger(value: unknown, label: string, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }
  return parseNonNegativeInteger(value, label);
}

export function loadConfig(options: LoadConfigOptions = {}): AppConfig {
  const fileConfig = readConfigFile();
  const envSubreddits = readEnvSubreddits();
  const fileDefaults = fileConfig.defaults ?? {};

  const defaults = {
    minScore: parseEnvInteger('REDDIT_DEFAULT_MIN_SCORE') ?? parseDefaultInteger(fileDefaults.minScore, 'defaults.minScore', BUILT_IN_DEFAULTS.minScore),
    minComments:
      parseEnvInteger('REDDIT_DEFAULT_MIN_COMMENTS') ?? parseDefaultInteger(fileDefaults.minComments, 'defaults.minComments', BUILT_IN_DEFAULTS.minComments),
    hoursBack: parseEnvInteger('REDDIT_DEFAULT_HOURS_BACK') ?? parseDefaultInteger(fileDefaults.hoursBack, 'defaults.hoursBack', BUILT_IN_DEFAULTS.hoursBack),
    commentsPerPost:
      parseEnvInteger('REDDIT_DEFAULT_COMMENTS_PER_POST') ??
      parseDefaultInteger(fileDefaults.commentsPerPost, 'defaults.commentsPerPost', BUILT_IN_DEFAULTS.commentsPerPost),
  };

  defaults.hoursBack = parseHours(defaults.hoursBack);

  const sourceSubreddits = envSubreddits ?? fileConfig.subreddits;
  if (sourceSubreddits === undefined) {
    if (options.requireSubreddits) {
      throw new CliError(
        'CONFIG_ERROR',
        'No subreddits configured.',
        'Add config.json or set REDDIT_SUBREDDITS for collect-all.',
      );
    }
    return { subreddits: [], defaults };
  }

  const source = envSubreddits !== undefined ? 'REDDIT_SUBREDDITS' : 'config.json';
  const subreddits = validateSubredditList(sourceSubreddits, source);
  const resolved: ResolvedSubredditConfig[] = subreddits.map((subreddit) => ({
    name: subreddit.name,
    minScore: subreddit.minScore ?? defaults.minScore,
    minComments: subreddit.minComments ?? defaults.minComments,
  }));

  return { subreddits: resolved, defaults };
}

export function validateRedditCredentials(): void {
  const required = ['REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET', 'REDDIT_USERNAME', 'REDDIT_REFRESH_TOKEN'] as const;
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new CliError(
      'CONFIG_ERROR',
      `Missing required Reddit environment variable${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}.`,
      'Populate .env or export the required variables before running live Reddit commands.',
    );
  }
}
