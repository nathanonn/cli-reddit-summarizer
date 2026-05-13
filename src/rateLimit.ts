import type { RawAxiosResponseHeaders } from 'axios';
import type { RateLimitSnapshot } from './types.js';

let remaining: number | null = null;
let resetSeconds: number | null = null;
let resetAt: number | null = null;

export function updateRateLimit(headers: RawAxiosResponseHeaders): void {
  const nextRemaining = headers['x-ratelimit-remaining'];
  const nextReset = headers['x-ratelimit-reset'];

  if (nextRemaining !== undefined) {
    remaining = Number.parseFloat(String(nextRemaining));
  }

  if (nextReset !== undefined) {
    resetSeconds = Number.parseFloat(String(nextReset));
    resetAt = Date.now() + resetSeconds * 1000;
  }
}

export async function checkRateLimit(): Promise<void> {
  if (remaining === null) {
    return;
  }

  if (remaining <= 0) {
    const retryAfter = resetAt ? Math.max(Math.ceil((resetAt - Date.now()) / 1000), 1) : 60;
    const error = new Error(`Reddit rate limit exhausted. Retry after ${retryAfter} seconds.`) as Error & { retryAfter: number };
    error.retryAfter = retryAfter;
    throw error;
  }

  if (remaining < 5 && resetAt) {
    const waitMs = resetAt - Date.now();
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}

export function getRateLimitSnapshot(): RateLimitSnapshot {
  return {
    remaining,
    resetSeconds,
    resetAt: resetAt ? new Date(resetAt).toISOString() : null,
  };
}

export function resetRateLimitState(): void {
  remaining = null;
  resetSeconds = null;
  resetAt = null;
}
