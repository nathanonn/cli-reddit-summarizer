import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { collectSubreddit } from '../src/collect.js';
import { getRateLimitSnapshot, resetRateLimitState } from '../src/rateLimit.js';
import { clearCachedToken, fetchIdentity, filterPosts, resetRedditClient } from '../src/reddit.js';
import type { CollectPlan } from '../src/types.js';

const { getMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
}));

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

let tempDir: string;

function redditPost(id: number) {
  return {
    data: {
      id: `p${id}`,
      title: `Mock post ${id}`,
      author: 'tester',
      score: id,
      num_comments: id % 3 === 0 ? 9 : 1,
      permalink: `/r/ClaudeCode/comments/p${id}/mock`,
      selftext: '',
      created_utc: Math.floor(Date.now() / 1000),
      link_flair_text: null,
    },
  };
}

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reddit-cli-reddit-'));
  process.env.REDDIT_LOGS_DIR = tempDir;
  process.env.REDDIT_CLIENT_ID = 'client';
  process.env.REDDIT_CLIENT_SECRET = 'secret';
  process.env.REDDIT_USERNAME = 'tester';
  process.env.REDDIT_REFRESH_TOKEN = 'refresh';
  vi.mocked(axios.post).mockResolvedValue({ data: { access_token: 'access', expires_in: 3600 } });
  getMock.mockReset();
  clearCachedToken();
  resetRateLimitState();
  resetRedditClient();
});

afterEach(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
  vi.clearAllMocks();
});

describe('reddit collection', () => {
  it('filters posts using OR logic', () => {
    const kept = filterPosts(
      [
        { id: 'a', score: 9, numComments: 0 },
        { id: 'b', score: 10, numComments: 0 },
        { id: 'c', score: 0, numComments: 5 },
      ].map((partial) => ({
        ...partial,
        title: partial.id,
        author: 'u/test',
        url: 'https://reddit.com',
        selfText: '',
        createdUtc: '2026-05-12T00:00:00.000Z',
        flair: null,
        comments: [],
      })),
      10,
      5,
    );

    expect(kept.map((post) => post.id)).toEqual(['b', 'c']);
  });

  it('collect single subreddit with mocked Reddit calls', async () => {
    getMock.mockImplementation((url: string) => {
      if (url.includes('/new')) {
        return Promise.resolve({
          headers: { 'x-ratelimit-remaining': '100', 'x-ratelimit-reset': '60' },
          data: {
            data: {
              after: null,
              children: Array.from({ length: 15 }, (_, index) => redditPost(index)),
            },
          },
        });
      }

      return Promise.resolve({
        headers: { 'x-ratelimit-remaining': '99', 'x-ratelimit-reset': '60' },
        data: [
          {},
          {
            data: {
              children: [
                { kind: 't1', data: { id: 'c1', author: 'commenter', body: 'top', score: 5, created_utc: 1, depth: 0 } },
                { kind: 't1', data: { id: 'c2', author: 'nested', body: 'nested', score: 1, created_utc: 1, depth: 1 } },
              ],
            },
          },
        ],
      });
    });

    const plan: CollectPlan = {
      subreddit: 'ClaudeCode',
      minScore: 10,
      minComments: 5,
      hours: 24,
      commentsPerPost: 3,
      output: 'both',
    };

    const result = await collectSubreddit(plan);

    expect(result.postsCollected).toBe(15);
    expect(result.postsFiltered).toBe(9);
    expect(result.posts?.every((post) => post.comments.length === 1)).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), result.filePath ?? ''))).toBe(true);
    expect(getMock).toHaveBeenCalledWith('https://oauth.reddit.com/r/ClaudeCode/new', expect.any(Object));
  });

  it('checks identity and records rate-limit metadata for health', async () => {
    getMock.mockResolvedValue({
      headers: { 'x-ratelimit-remaining': '88.5', 'x-ratelimit-reset': '42' },
      data: { name: 'tester' },
    });

    const identity = await fetchIdentity();

    expect(identity).toEqual({ username: 'u/tester' });
    expect(getRateLimitSnapshot()).toMatchObject({ remaining: 88.5, resetSeconds: 42 });
  });
});
