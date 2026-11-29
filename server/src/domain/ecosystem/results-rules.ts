import { BizException } from '../../common/errors/biz.exception';
import { GraphTx } from './graph-access';
export function resultsWindow(
  released: Date | null,
  hours: number,
  days: number,
  now = new Date(),
) {
  return {
    cooldownActive: !!released && +now >= +released && +now < +released + hours * 3600000,
    submissionOpen: !!released && +now >= +released && +now < +released + days * 86400000,
    cooldownUntil: released ? new Date(+released + hours * 3600000).toISOString() : null,
    submitUntil: released ? new Date(+released + days * 86400000).toISOString() : null,
  };
}
export function inquiryTransition(status: string, action: string) {
  if (action === 'ACCEPT' && status === 'SUBMITTED') return 'ACCEPTED';
  if (action === 'ANSWER' && ['SUBMITTED', 'ACCEPTED'].includes(status)) return 'ANSWERED';
  if (action === 'REJECT' && ['SUBMITTED', 'ACCEPTED'].includes(status)) return 'REJECTED';
  if (action === 'CLOSE' && status === 'ANSWERED') return 'CLOSED';
  throw new BizException('INVALID_STATE_TRANSITION');
}
/** Resolve linked events for posts, answers and comments; never trust an omitted client eventId. */
export async function discussionEvents(
  tx: GraphTx,
  type: string,
  id: string,
  spaceId?: string,
  explicit?: string,
) {
  const ids = new Set<string>(explicit ? [explicit] : []),
    shows = new Set<string>();
  if (spaceId) {
    const s = await tx.space.findUnique({ where: { id: spaceId } });
    if (s?.scopeType === 'EVENT') ids.add(s.scopeId);
  }
  const seen = new Set<string>();
  async function visit(kind: string, key: string) {
    if (seen.has(kind + key)) return;
    seen.add(kind + key);
    if (kind === 'COMMENT') {
      const c = await tx.comment.findUnique({ where: { id: key } });
      if (c) await visit(c.targetType, c.targetId);
    }
    if (kind === 'SHOW') shows.add(key);
    if (kind === 'WORK') {
      const w = await tx.work.findUnique({ where: { id: key } });
      if (w?.showId) shows.add(w.showId);
      if (w?.eventId) ids.add(w.eventId);
    }
    if (kind === 'POST') {
      const p = await tx.communityPost.findUnique({ where: { id: key } });
      const structured = p?.structured as { eventId?: string } | null;
      if (structured?.eventId) ids.add(structured.eventId);
      if (p?.parentId) await visit('POST', p.parentId);
      if (p) {
        const s = await tx.space.findUnique({ where: { id: p.spaceId } });
        if (s?.scopeType === 'EVENT') ids.add(s.scopeId);
      }
      const tags = await tx.entityTag.findMany({
        where: {
          contentType: 'POST',
          contentId: key,
          entityType: { in: ['EVENT', 'SHOW', 'WORK'] },
        },
      });
      for (const tag of tags) {
        if (tag.entityType === 'EVENT') ids.add(tag.entityId);
        else await visit(tag.entityType, tag.entityId);
      }
    }
  }
  await visit(type, id);
  if (shows.size)
    for (const r of await tx.eventResult.findMany({
      where: { showId: { in: [...shows] }, published: true },
      select: { eventId: true },
      distinct: ['eventId'],
    }))
      ids.add(r.eventId);
  return tx.event.findMany({
    where: {
      id: { in: [...ids] },
      deletedAt: null,
      status: { in: ['PUBLISHED', 'ARCHIVED'] },
      publishedAt: { lte: new Date() },
      resultsPublishedAt: { not: null },
    },
  });
}
