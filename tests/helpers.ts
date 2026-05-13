import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function childEnv(overrides: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of [
    'REDDIT_CLIENT_ID',
    'REDDIT_CLIENT_SECRET',
    'REDDIT_USERNAME',
    'REDDIT_REFRESH_TOKEN',
    'REDDIT_REDIRECT_URI',
    'REDDIT_ENV_PATH',
    'REDDIT_SUBREDDITS',
    'REDDIT_DEFAULT_MIN_SCORE',
    'REDDIT_DEFAULT_MIN_COMMENTS',
    'REDDIT_DEFAULT_HOURS_BACK',
    'REDDIT_DEFAULT_COMMENTS_PER_POST',
    'REDDIT_LOGS_DIR',
    'NODE_OPTIONS',
    'VITEST',
    'VITEST_POOL_ID',
    'VITEST_WORKER_ID',
    'REDDIT_SUMMARIZER_SKIP_DOTENV',
  ]) {
    delete env[key];
  }
  env.REDDIT_SUMMARIZER_SKIP_DOTENV = '1';
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) {
      delete env[key];
    } else {
      env[key] = value;
    }
  }
  return env;
}

export function runCli(args: string[], env: NodeJS.ProcessEnv = {}): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = execFile(
      process.execPath,
      ['bin/reddit-summarizer.js', ...args],
      {
        cwd: repoRoot,
        env: childEnv(env),
        timeout: 10_000,
      },
      (error, stdout, stderr) => {
        const code = typeof error === 'object' && error && 'code' in error && typeof error.code === 'number' ? error.code : 0;
        resolve({ code, stdout, stderr });
      },
    );
    child.stdin?.end();
  });
}
