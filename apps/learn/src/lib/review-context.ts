import type { WorkScope } from './teach';

export type ReviewContext = { type: 'TEAM' | 'CAMP'; id: string; retry: boolean };

export function parseReviewContext(query: {
  team?: string;
  camp?: string;
  retry?: string;
}): ReviewContext | null {
  if (Boolean(query.team) === Boolean(query.camp)) return null;
  const id = query.team || query.camp!;
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) return null;
  return { type: query.team ? 'TEAM' : 'CAMP', id, retry: query.retry === '1' };
}

export function reviewHref(id: string, context?: ReviewContext | null) {
  const query = new URLSearchParams();
  if (context) {
    query.set(context.type === 'TEAM' ? 'team' : 'camp', context.id);
    if (context.retry) query.set('retry', '1');
  }
  return `/teach/submissions/${encodeURIComponent(id)}` + (query.size ? '?' + query : '');
}

export function reviewListHref(context: ReviewContext) {
  const query = new URLSearchParams({ [context.type === 'TEAM' ? 'team' : 'camp']: context.id });
  return '/teach?' + query + '#review-queue';
}

function key(userId: string, scope: Pick<WorkScope, 'type' | 'id'>) {
  return `xm.review.queue:${userId}:${scope.type}:${scope.id}`;
}

export function readReviewFilter(
  storage: Pick<Storage, 'getItem'> | undefined,
  userId: string,
  scope: Pick<WorkScope, 'type' | 'id'>,
) {
  try {
    return storage?.getItem(key(userId, scope)) === 'retry';
  } catch {
    return false;
  }
}

export function saveReviewFilter(
  storage: Pick<Storage, 'setItem'> | undefined,
  userId: string,
  scope: Pick<WorkScope, 'type' | 'id'>,
  retry: boolean,
) {
  try {
    storage?.setItem(key(userId, scope), retry ? 'retry' : 'all');
  } catch {
    /* Storage is optional. */
  }
}
