import fs from 'node:fs';
import path from 'node:path';
import { CliError } from './errors.js';
import type { LogEntry, Post } from './types.js';

export function getLogsDir(): string {
  return process.env.REDDIT_LOGS_DIR ? path.resolve(process.cwd(), process.env.REDDIT_LOGS_DIR) : path.join(process.cwd(), 'logs');
}

export function savePosts(subreddit: string, posts: Post[], logsDir = getLogsDir(), now = new Date()): string {
  const date = now.toISOString().slice(0, 10);
  const dir = path.join(logsDir, subreddit);
  const filePath = path.join(dir, `${date}.json`);

  try {
    fs.mkdirSync(dir, { recursive: true });

    let existingPosts: Post[] = [];
    if (fs.existsSync(filePath)) {
      try {
        existingPosts = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Post[];
        if (!Array.isArray(existingPosts)) {
          existingPosts = [];
        }
      } catch {
        existingPosts = [];
      }
    }

    const merged = new Map<string, Post>();
    for (const post of existingPosts) {
      merged.set(post.id, post);
    }
    for (const post of posts) {
      const existing = merged.get(post.id);
      if (!existing || post.score > existing.score) {
        merged.set(post.id, post);
      }
    }

    fs.writeFileSync(filePath, `${JSON.stringify(Array.from(merged.values()), null, 2)}\n`, 'utf8');
    return path.relative(process.cwd(), filePath);
  } catch (error) {
    throw new CliError('FILESYSTEM_ERROR', `Failed to save log file: ${(error as Error).message}`, 'Check logs directory permissions.');
  }
}

export function readLog(subreddit: string, date: string, logsDir = getLogsDir()): Post[] {
  const filePath = path.join(logsDir, subreddit, `${date}.json`);
  if (!fs.existsSync(filePath)) {
    throw new CliError('LOG_NOT_FOUND', `Log not found: ${subreddit}/${date}.json`, 'Run logs list to see available files.');
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    if (!Array.isArray(parsed)) {
      throw new Error('log file must contain a JSON array');
    }
    return parsed as Post[];
  } catch (error) {
    if (error instanceof CliError) {
      throw error;
    }
    throw new CliError('LOG_PARSE_ERROR', `Failed to parse log file: ${(error as Error).message}`, 'Fix or remove the corrupted log file.');
  }
}

export function listLogs(subreddit?: string, logsDir = getLogsDir()): LogEntry[] {
  if (!fs.existsSync(logsDir)) {
    return [];
  }

  try {
    const subreddits = subreddit
      ? [subreddit]
      : fs.readdirSync(logsDir).filter((name) => fs.statSync(path.join(logsDir, name)).isDirectory());

    const entries: LogEntry[] = [];
    for (const sub of subreddits) {
      const subDir = path.join(logsDir, sub);
      if (!fs.existsSync(subDir)) {
        continue;
      }

      for (const file of fs.readdirSync(subDir).filter((name) => name.endsWith('.json'))) {
        const filePath = path.join(subDir, file);
        try {
          const posts = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
          if (!Array.isArray(posts)) {
            continue;
          }
          entries.push({
            subreddit: sub,
            date: file.replace(/\.json$/, ''),
            filePath: path.relative(process.cwd(), filePath),
            postCount: posts.length,
          });
        } catch {
          continue;
        }
      }
    }

    return entries.sort((a, b) => `${a.subreddit}/${a.date}`.localeCompare(`${b.subreddit}/${b.date}`));
  } catch (error) {
    throw new CliError('FILESYSTEM_ERROR', `Failed to list logs: ${(error as Error).message}`, 'Check logs directory permissions.');
  }
}
