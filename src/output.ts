import fs from 'node:fs';
import type { CollectErrorResult, CollectResult, LogEntry, Post } from './types.js';

export function writeJson(value: unknown): void {
  fs.writeSync(1, `${JSON.stringify(value, null, 2)}\n`);
}

export function writeHuman(value: string): void {
  fs.writeSync(1, value.endsWith('\n') ? value : `${value}\n`);
}

export function formatCollectResult(result: CollectResult): string {
  const lines = [
    `r/${result.subreddit}: ${result.postsFiltered} of ${result.postsCollected} posts matched`,
    `Window: ${result.timeRange.from} to ${result.timeRange.to}`,
  ];
  if (result.filePath) {
    lines.push(`Log: ${result.filePath}`);
  }
  if (result.posts) {
    for (const post of result.posts) {
      lines.push(`- ${post.title} (${post.score} score, ${post.numComments} comments)`);
    }
  }
  return lines.join('\n');
}

export function formatCollectAllResults(results: Array<CollectResult | CollectErrorResult>): string {
  if (results.length === 0) {
    return 'No subreddits were processed.';
  }

  return results
    .map((result) => {
      if ((result as CollectErrorResult).status === 'error') {
        const failed = result as CollectErrorResult;
        return `r/${failed.subreddit}: error - ${failed.error}`;
      }
      const ok = result as CollectResult;
      const suffix = ok.filePath ? ` (${ok.filePath})` : '';
      return `r/${ok.subreddit}: ${ok.postsFiltered} of ${ok.postsCollected} posts matched${suffix}`;
    })
    .join('\n');
}

export function formatLogList(entries: LogEntry[]): string {
  if (entries.length === 0) {
    return 'No logs found.';
  }
  return entries.map((entry) => `${entry.subreddit}\t${entry.date}\t${entry.postCount} posts\t${entry.filePath}`).join('\n');
}

export function formatPosts(posts: Post[]): string {
  if (posts.length === 0) {
    return 'No posts found.';
  }
  return posts
    .map((post) => {
      const flair = post.flair ? ` [${post.flair}]` : '';
      return `${post.title}${flair}\n  ${post.score} score, ${post.numComments} comments, ${post.url}`;
    })
    .join('\n');
}
