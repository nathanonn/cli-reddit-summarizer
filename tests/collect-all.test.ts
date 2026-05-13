import fs from 'node:fs';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../src/cli.js';

const getMock = vi.hoisted(() => vi.fn());

vi.mock('axios', () => {
  const postMock = vi.fn();
  const createMock = vi.fn(() => ({ get: getMock }));
  return {
    default: {
      post: postMock,
      create: createMock,
      isAxiosError: (error: unknown) => Boolean(error && typeof error === 'object' && 'isAxiosError' in error),
    },
  };
});

function captureWrites() {
  const writes: Array<{ fd: number; value: string }> = [];
  const spy = vi.spyOn(fs, 'writeSync').mockImplementation(((fd: number, value: string | Uint8Array) => {
    writes.push({ fd, value: String(value) });
    return String(value).length;
  }) as typeof fs.writeSync);

  return {
    spy,
    stdout: () => writes.filter((write) => write.fd === 1).map((write) => write.value).join(''),
    stderr: () => writes.filter((write) => write.fd === 2).map((write) => write.value).join(''),
  };
}

beforeEach(() => {
  process.env.REDDIT_SUBREDDITS = JSON.stringify([{ name: 'ClaudeCode' }, { name: 'OpenAICodex' }]);
  process.env.REDDIT_CLIENT_ID = 'client';
  process.env.REDDIT_CLIENT_SECRET = 'secret';
  process.env.REDDIT_USERNAME = 'tester';
  process.env.REDDIT_REFRESH_TOKEN = 'refresh';
  process.exitCode = undefined;
  vi.mocked(axios.post).mockRejectedValue({
    isAxiosError: true,
    response: { status: 401, headers: {} },
  });
});

afterEach(() => {
  delete process.env.REDDIT_SUBREDDITS;
  delete process.env.REDDIT_CLIENT_ID;
  delete process.env.REDDIT_CLIENT_SECRET;
  delete process.env.REDDIT_USERNAME;
  delete process.env.REDDIT_REFRESH_TOKEN;
  process.exitCode = undefined;
  vi.restoreAllMocks();
});

describe('collect-all', () => {
  it('returns per-subreddit errors and exits 1 when every subreddit fails', async () => {
    const output = captureWrites();

    await main(['node', 'bin', 'collect-all', '--json']);

    const results = JSON.parse(output.stdout());
    expect(process.exitCode).toBe(1);
    expect(results).toMatchObject([
      { subreddit: 'ClaudeCode', status: 'error' },
      { subreddit: 'OpenAICodex', status: 'error' },
    ]);
    expect(output.stderr()).toContain('All configured subreddits failed.');
    expect(getMock).not.toHaveBeenCalled();
    output.spy.mockRestore();
  });
});
