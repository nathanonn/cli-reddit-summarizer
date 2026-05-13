import { filterPosts, fetchComments, fetchPosts } from './reddit.js';
import { savePosts } from './storage.js';
import type { AppConfig, CollectPlan, CollectResult, OutputMode } from './types.js';
import { parseHours, parseNonNegativeInteger, parseOutputMode, validateSubredditName } from './validation.js';

export interface RawCollectOptions {
  subreddit: string;
  minScore?: unknown;
  minComments?: unknown;
  hours?: unknown;
  commentsPerPost?: unknown;
  output?: unknown;
}

export function resolveCollectPlan(config: AppConfig, options: RawCollectOptions): CollectPlan {
  const subreddit = validateSubredditName(options.subreddit);
  const subConfig = config.subreddits.find((entry) => entry.name.toLowerCase() === subreddit.toLowerCase());

  return {
    subreddit,
    minScore:
      options.minScore !== undefined
        ? parseNonNegativeInteger(options.minScore, 'min-score')
        : subConfig?.minScore ?? config.defaults.minScore,
    minComments:
      options.minComments !== undefined
        ? parseNonNegativeInteger(options.minComments, 'min-comments')
        : subConfig?.minComments ?? config.defaults.minComments,
    hours: options.hours !== undefined ? parseHours(options.hours) : config.defaults.hoursBack,
    commentsPerPost:
      options.commentsPerPost !== undefined
        ? parseNonNegativeInteger(options.commentsPerPost, 'comments-per-post')
        : config.defaults.commentsPerPost,
    output: parseOutputMode(options.output),
  };
}

export function resolveCollectAllPlans(
  config: AppConfig,
  options: Omit<RawCollectOptions, 'subreddit'>,
): CollectPlan[] {
  const hours = options.hours !== undefined ? parseHours(options.hours) : config.defaults.hoursBack;
  const commentsPerPost =
    options.commentsPerPost !== undefined
      ? parseNonNegativeInteger(options.commentsPerPost, 'comments-per-post')
      : config.defaults.commentsPerPost;
  const output = parseOutputMode(options.output);
  const minScoreOverride = options.minScore !== undefined ? parseNonNegativeInteger(options.minScore, 'min-score') : undefined;
  const minCommentsOverride =
    options.minComments !== undefined ? parseNonNegativeInteger(options.minComments, 'min-comments') : undefined;

  return config.subreddits.map((subreddit) => ({
    subreddit: subreddit.name,
    minScore: minScoreOverride ?? subreddit.minScore,
    minComments: minCommentsOverride ?? subreddit.minComments,
    hours,
    commentsPerPost,
    output,
  }));
}

export function dryRunPayload(command: 'collect' | 'collect-all', plans: CollectPlan[] | CollectPlan): unknown {
  const planList = Array.isArray(plans) ? plans : [plans];
  const base = {
    dryRun: true,
    command,
    wouldCallReddit: false,
    wouldWriteLog: planList.some((plan) => plan.output !== 'response'),
  };

  if (command === 'collect') {
    return { ...base, ...planList[0] };
  }

  return {
    ...base,
    subreddits: planList.map((plan) => ({
      name: plan.subreddit,
      minScore: plan.minScore,
      minComments: plan.minComments,
    })),
    hours: planList[0]?.hours,
    commentsPerPost: planList[0]?.commentsPerPost,
    output: planList[0]?.output as OutputMode | undefined,
  };
}

export async function collectSubreddit(plan: CollectPlan): Promise<CollectResult> {
  const now = new Date();
  const from = new Date(now.getTime() - plan.hours * 3600 * 1000);

  const allPosts = await fetchPosts(plan.subreddit, plan.hours);
  const filtered = filterPosts(allPosts, plan.minScore, plan.minComments);

  for (const post of filtered) {
    post.comments = await fetchComments(post.id, plan.commentsPerPost);
  }

  let filePath: string | undefined;
  if (plan.output !== 'response') {
    filePath = savePosts(plan.subreddit, filtered, undefined, now);
  }

  return {
    subreddit: plan.subreddit,
    postsCollected: allPosts.length,
    postsFiltered: filtered.length,
    timeRange: {
      from: from.toISOString(),
      to: now.toISOString(),
    },
    ...(filePath ? { filePath } : {}),
    ...(plan.output !== 'log' ? { posts: filtered } : {}),
  };
}
