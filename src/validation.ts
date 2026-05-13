import { CliError } from './errors.js';
import type { OutputMode } from './types.js';

export const SUBREDDIT_NAME_REGEX = /^[a-zA-Z0-9_]{1,21}$/;
export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const OUTPUT_MODES: OutputMode[] = ['log', 'response', 'both'];

export function validateSubredditName(value: unknown, label = 'subreddit'): string {
  if (typeof value !== 'string' || !SUBREDDIT_NAME_REGEX.test(value)) {
    throw new CliError(
      'VALIDATION_ERROR',
      `Invalid ${label}: "${String(value)}". Names must match /^[a-zA-Z0-9_]{1,21}$/.`,
      'Use a subreddit name with 1-21 letters, numbers, or underscores.',
    );
  }
  return value;
}

export function validateDate(value: unknown): string {
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) {
    throw new CliError('VALIDATION_ERROR', `Invalid date: "${String(value)}". Expected YYYY-MM-DD.`, 'Use a UTC date such as 2026-05-12.');
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new CliError('VALIDATION_ERROR', `Invalid date: "${value}".`, 'Use a real calendar date in YYYY-MM-DD format.');
  }

  return value;
}

export function parseNonNegativeInteger(value: unknown, label: string): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(numeric) || numeric < 0) {
    throw new CliError('VALIDATION_ERROR', `${label} must be a non-negative integer.`, `Pass ${label} as 0 or a positive whole number.`);
  }
  return numeric;
}

export function parseHours(value: unknown): number {
  const hours = parseNonNegativeInteger(value, 'hours');
  if (hours < 1 || hours > 168) {
    throw new CliError('VALIDATION_ERROR', `hours must be between 1 and 168; got ${hours}.`, 'Choose a lookback window from 1 to 168 hours.');
  }
  return hours;
}

export function parseOutputMode(value: unknown): OutputMode {
  if (value === undefined) {
    return 'log';
  }
  if (typeof value === 'string' && OUTPUT_MODES.includes(value as OutputMode)) {
    return value as OutputMode;
  }
  throw new CliError('VALIDATION_ERROR', `Invalid output mode: "${String(value)}".`, 'Use one of: log, response, both.');
}

export function validateSubredditList(subreddits: unknown, source: string): Array<{ name: string; minScore?: number; minComments?: number }> {
  if (!Array.isArray(subreddits) || subreddits.length === 0) {
    throw new CliError('CONFIG_ERROR', `Config error (${source}): subreddits must contain 1-10 entries.`, 'Add a non-empty subreddit list.');
  }

  if (subreddits.length > 10) {
    throw new CliError('CONFIG_ERROR', `Config error (${source}): subreddits has ${subreddits.length} entries; maximum is 10.`, 'Keep at most 10 configured subreddits.');
  }

  const seen = new Set<string>();
  return subreddits.map((entry) => {
    if (!entry || typeof entry !== 'object') {
      throw new CliError('CONFIG_ERROR', `Config error (${source}): each subreddit entry must be an object.`, 'Use objects with name, minScore, and minComments fields.');
    }

    const record = entry as Record<string, unknown>;
    const name = validateSubredditName(record.name, 'configured subreddit name');
    const key = name.toLowerCase();
    if (seen.has(key)) {
      throw new CliError('CONFIG_ERROR', `Config error (${source}): duplicate subreddit name "${name}".`, 'Remove duplicate subreddit entries.');
    }
    seen.add(key);

    return {
      name,
      ...(record.minScore !== undefined ? { minScore: parseNonNegativeInteger(record.minScore, `minScore for ${name}`) } : {}),
      ...(record.minComments !== undefined ? { minComments: parseNonNegativeInteger(record.minComments, `minComments for ${name}`) } : {}),
    };
  });
}
