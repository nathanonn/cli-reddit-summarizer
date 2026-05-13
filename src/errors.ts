export type ErrorCode =
  | 'CONFIG_ERROR'
  | 'VALIDATION_ERROR'
  | 'USAGE_ERROR'
  | 'REDDIT_AUTH_ERROR'
  | 'REDDIT_API_ERROR'
  | 'REDDIT_RATE_LIMITED'
  | 'FILESYSTEM_ERROR'
  | 'LOG_NOT_FOUND'
  | 'LOG_PARSE_ERROR'
  | 'UNKNOWN_ERROR';

export class CliError extends Error {
  readonly error: ErrorCode;
  readonly suggestion: string;
  readonly exitCode: 1 | 2;
  readonly retryAfter?: number;

  constructor(error: ErrorCode, message: string, suggestion: string, exitCode: 1 | 2 = 1, retryAfter?: number) {
    super(message);
    this.name = 'CliError';
    this.error = error;
    this.suggestion = suggestion;
    this.exitCode = exitCode;
    this.retryAfter = retryAfter;
  }
}

export class RedditApiError extends Error {
  readonly statusCode: number;
  readonly retryAfter?: number;

  constructor(statusCode: number, message: string, retryAfter?: number) {
    super(message);
    this.name = 'RedditApiError';
    this.statusCode = statusCode;
    this.retryAfter = retryAfter;
  }
}

export function toCliError(error: unknown): CliError {
  if (error instanceof CliError) {
    return error;
  }

  if (error instanceof RedditApiError) {
    if (error.statusCode === 401 || error.statusCode === 403) {
      return new CliError('REDDIT_AUTH_ERROR', error.message, 'Check Reddit credentials and refresh token.', 1);
    }
    if (error.statusCode === 429 || error.retryAfter !== undefined) {
      return new CliError(
        'REDDIT_RATE_LIMITED',
        error.message,
        'Retry after the period reported by Reddit.',
        1,
        error.retryAfter,
      );
    }
    return new CliError('REDDIT_API_ERROR', error.message, 'Retry later or check the subreddit and Reddit API status.', 1);
  }

  if (typeof error === 'object' && error && 'retryAfter' in error) {
    const retryAfter = Number((error as { retryAfter?: unknown }).retryAfter);
    return new CliError(
      'REDDIT_RATE_LIMITED',
      error instanceof Error ? error.message : 'Reddit rate limit exhausted.',
      'Retry after the period reported by Reddit.',
      1,
      Number.isFinite(retryAfter) ? retryAfter : undefined,
    );
  }

  return new CliError(
    'UNKNOWN_ERROR',
    error instanceof Error ? error.message : 'Unexpected error.',
    'Run again with --debug for more detail.',
    1,
  );
}

export function formatError(error: CliError): { error: string; message: string; suggestion: string; retryAfter?: number } {
  return {
    error: error.error,
    message: error.message,
    suggestion: error.suggestion,
    ...(error.retryAfter !== undefined ? { retryAfter: error.retryAfter } : {}),
  };
}
