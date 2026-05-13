import axios, { type AxiosInstance, type AxiosResponse } from 'axios';
import { RedditApiError } from './errors.js';
import { checkRateLimit, updateRateLimit } from './rateLimit.js';
import type { Comment, Post, TokenData } from './types.js';

let cachedToken: TokenData | null = null;

function createRedditAxios(): AxiosInstance {
  return axios.create({
    headers: {
      'User-Agent': `reddit-summarizer/1.0 by ${process.env.REDDIT_USERNAME ?? 'unknown'}`,
    },
  });
}

let redditAxios = createRedditAxios();

export function resetRedditClient(): void {
  cachedToken = null;
  redditAxios = createRedditAxios();
}

export function clearCachedToken(): void {
  cachedToken = null;
}

function retryAfterFromHeaders(headers: Record<string, unknown> | undefined): number | undefined {
  const retryAfter = headers?.['retry-after'];
  if (retryAfter === undefined) {
    return undefined;
  }
  const parsed = Number(retryAfter);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function ensureAccessToken(): Promise<string> {
  if (!process.env.REDDIT_REFRESH_TOKEN) {
    throw new RedditApiError(401, 'Reddit refresh token not configured.');
  }

  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.accessToken;
  }

  try {
    const response = await axios.post(
      'https://www.reddit.com/api/v1/access_token',
      new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: process.env.REDDIT_REFRESH_TOKEN,
      }).toString(),
      {
        auth: {
          username: process.env.REDDIT_CLIENT_ID ?? '',
          password: process.env.REDDIT_CLIENT_SECRET ?? '',
        },
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': `reddit-summarizer/1.0 by ${process.env.REDDIT_USERNAME ?? 'unknown'}`,
        },
      },
    );

    cachedToken = {
      accessToken: String(response.data.access_token),
      expiresAt: Date.now() + Number(response.data.expires_in) * 1000,
    };

    return cachedToken.accessToken;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      const status = error.response.status;
      if (status === 401 || status === 403) {
        throw new RedditApiError(401, 'Reddit refresh token is invalid or revoked.');
      }
      throw new RedditApiError(status, `Failed to refresh Reddit access token: ${status}`, retryAfterFromHeaders(error.response.headers));
    }
    throw new RedditApiError(502, 'Reddit token endpoint unreachable.');
  }
}

export interface RedditIdentity {
  username: string;
}

export async function fetchIdentity(): Promise<RedditIdentity> {
  const token = await ensureAccessToken();
  return fetchIdentityWithAccessToken(token);
}

export async function fetchIdentityWithAccessToken(token: string): Promise<RedditIdentity> {
  try {
    const response = await redditAxios.get('https://oauth.reddit.com/api/v1/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    updateRateLimit(response.headers);

    const name = response.data?.name;
    if (!name) {
      throw new RedditApiError(502, 'Reddit identity response did not include a username.');
    }

    return { username: `u/${name}` };
  } catch (error) {
    if (error instanceof RedditApiError) {
      throw error;
    }
    if (axios.isAxiosError(error) && error.response) {
      const status = error.response.status;
      if (status === 401 || status === 403) {
        throw new RedditApiError(401, 'Reddit access token was rejected by /api/v1/me.');
      }
      throw new RedditApiError(status, `Reddit API error: ${status}`, retryAfterFromHeaders(error.response.headers));
    }
    throw new RedditApiError(502, 'Reddit API unreachable.');
  }
}

async function getWithServerRetry(url: string, config: Record<string, unknown>, fallbackMessage: string): Promise<AxiosResponse> {
  try {
    const response = await redditAxios.get(url, config);
    return response;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status && error.response.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      try {
        const response = await redditAxios.get(url, config);
        return response;
      } catch {
        throw new RedditApiError(502, fallbackMessage);
      }
    }
    throw error;
  }
}

export async function fetchPosts(subreddit: string, hoursBack: number): Promise<Post[]> {
  const token = await ensureAccessToken();
  const cutoff = Date.now() - hoursBack * 3600 * 1000;
  const posts: Post[] = [];
  let after: string | null = null;
  const maxPages = 10;

  for (let page = 0; page < maxPages; page += 1) {
    const params: Record<string, string> = { limit: '100' };
    if (after) {
      params.after = after;
    }

    let response;
    try {
      response = await getWithServerRetry(
        `https://oauth.reddit.com/r/${subreddit}/new`,
        { params, headers: { Authorization: `Bearer ${token}` } },
        'Reddit API unavailable.',
      );
    } catch (error) {
      if (axios.isAxiosError(error) && error.response) {
        const status = error.response.status;
        if (status === 404) {
          throw new RedditApiError(404, 'Subreddit not found.');
        }
        if (status === 403) {
          throw new RedditApiError(403, 'Subreddit is private or banned.');
        }
        throw new RedditApiError(status, `Reddit API error: ${status}`, retryAfterFromHeaders(error.response.headers));
      }
      throw error;
    }

    updateRateLimit(response.headers);
    await checkRateLimit();

    const children = response.data?.data?.children ?? [];
    let reachedCutoff = false;

    for (const child of children) {
      const data = child.data;
      const createdMs = Number(data.created_utc) * 1000;
      if (createdMs < cutoff) {
        reachedCutoff = true;
        break;
      }

      posts.push({
        id: String(data.id),
        title: String(data.title ?? ''),
        author: `u/${String(data.author ?? '[deleted]')}`,
        score: Number(data.score ?? 0),
        numComments: Number(data.num_comments ?? 0),
        url: `https://reddit.com${String(data.permalink ?? '')}`,
        selfText: String(data.selftext ?? ''),
        createdUtc: new Date(createdMs).toISOString(),
        flair: data.link_flair_text ? String(data.link_flair_text) : null,
        comments: [],
      });
    }

    if (reachedCutoff) {
      break;
    }

    after = response.data?.data?.after ?? null;
    if (!after) {
      break;
    }

    if (page === maxPages - 1) {
      process.stderr.write(`[fetchPosts] Reached page cap (${maxPages}) for r/${subreddit}. Some posts may be missing.\n`);
    }
  }

  return posts;
}

export async function fetchComments(postId: string, limit = 10): Promise<Comment[]> {
  const token = await ensureAccessToken();

  let response;
  try {
    response = await getWithServerRetry(
      `https://oauth.reddit.com/comments/${postId}`,
      {
        params: { sort: 'top', limit: String(limit) },
        headers: { Authorization: `Bearer ${token}` },
      },
      'Reddit API unavailable.',
    );
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      const status = error.response.status;
      if (status === 404) {
        throw new RedditApiError(404, 'Post not found.');
      }
      throw new RedditApiError(status, `Reddit API error: ${status}`, retryAfterFromHeaders(error.response.headers));
    }
    throw error;
  }

  updateRateLimit(response.headers);
  await checkRateLimit();

  const children = response.data?.[1]?.data?.children ?? [];
  const comments: Comment[] = [];
  for (const child of children) {
    if (child.kind !== 't1') {
      continue;
    }
    const data = child.data;
    if (data.depth !== undefined && data.depth !== 0) {
      continue;
    }
    comments.push({
      id: String(data.id),
      author: `u/${String(data.author ?? '[deleted]')}`,
      body: String(data.body ?? ''),
      score: Number(data.score ?? 0),
      createdUtc: new Date(Number(data.created_utc) * 1000).toISOString(),
    });
    if (comments.length >= limit) {
      break;
    }
  }

  return comments;
}

export function filterPosts(posts: Post[], minScore: number, minComments: number): Post[] {
  return posts.filter((post) => post.score >= minScore || post.numComments >= minComments);
}
