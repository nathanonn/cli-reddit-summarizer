import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listLogs, readLog, savePosts } from '../src/storage.js';
import type { Post } from '../src/types.js';

let tempDir: string;

function post(id: string, score: number): Post {
  return {
    id,
    title: `Post ${id}`,
    author: 'u/tester',
    score,
    numComments: 1,
    url: `https://reddit.com/${id}`,
    selfText: '',
    createdUtc: '2026-05-12T00:00:00.000Z',
    flair: null,
    comments: [],
  };
}

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reddit-cli-storage-'));
});

afterEach(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('storage', () => {
  it('writes UTC logs and deduplicates by higher score', () => {
    const now = new Date('2026-05-12T02:00:00.000Z');
    const firstPath = savePosts('ClaudeCode', [post('a', 10), post('b', 5)], tempDir, now);
    const secondPath = savePosts('ClaudeCode', [post('a', 15), post('c', 2)], tempDir, now);

    expect(firstPath).toBe(secondPath);
    const posts = readLog('ClaudeCode', '2026-05-12', tempDir);
    expect(posts.map((entry) => [entry.id, entry.score])).toEqual([
      ['a', 15],
      ['b', 5],
      ['c', 2],
    ]);
  });

  it('lists log metadata and skips corrupted files', () => {
    const now = new Date('2026-05-12T02:00:00.000Z');
    savePosts('ClaudeCode', [post('a', 10)], tempDir, now);
    fs.writeFileSync(path.join(tempDir, 'ClaudeCode', 'bad.json'), '{', 'utf8');

    expect(listLogs(undefined, tempDir)).toEqual([
      {
        subreddit: 'ClaudeCode',
        date: '2026-05-12',
        filePath: path.relative(process.cwd(), path.join(tempDir, 'ClaudeCode', '2026-05-12.json')),
        postCount: 1,
      },
    ]);
  });
});
