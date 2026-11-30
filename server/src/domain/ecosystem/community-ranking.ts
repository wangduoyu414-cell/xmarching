import { Principal } from '../auth/sessions';
import { currentMemberWhere } from './activity-facts';
import { FeedType } from './community-feed.dto';
import { GraphTx } from './graph-access';

export type FeedCandidate = { id: string; createdAt: Date; type: FeedType };
export type RankedCandidate = FeedCandidate & { score: number };
export function feedSection(structured: unknown, fallback: string | null = null): string | null {
  const section =
    structured && typeof structured === 'object' && !Array.isArray(structured)
      ? (structured as { sectionCode?: unknown }).sectionCode
      : null;
  return typeof section === 'string' && section.length > 0 && section.length <= 64
    ? section
    : fallback;
}
export function mixFeed(rows: RankedCandidate[]) {
  const remaining = [...rows].sort(
    (a, b) => b.score - a.score || +b.createdAt - +a.createdAt || b.id.localeCompare(a.id),
  );
  const result: FeedCandidate[] = [];
  while (remaining.length) {
    const last = result.at(-1)?.type;
    const diversify = last && result.at(-2)?.type === last;
    const next = diversify ? remaining.findIndex((r) => r.type !== last) : 0;
    const r = remaining.splice(Math.max(0, next), 1)[0];
    result.push({ id: r.id, type: r.type, createdAt: r.createdAt });
  }
  return result;
}
export function feedScore(
  at: Date,
  quality: number,
  relevant: boolean,
  preferred: boolean,
  seasonal: boolean,
  now: Date,
) {
  const age = Math.max(0, (+now - +at) / 86400000);
  return (
    30 / (1 + age / 7) +
    Math.min(25, Math.max(0, quality)) +
    (relevant ? 12 : 0) +
    (preferred ? 6 : 0) +
    (seasonal ? 4 : 0)
  );
}
export async function rankFeed(
  tx: GraphTx,
  p: Principal | undefined,
  rows: FeedCandidate[],
  spaces: { id: string; sectionCode: string | null }[],
) {
  const ids = (type: FeedType) => rows.filter((r) => r.type === type).map((r) => r.id),
    now = new Date();
  const [questions, cards, gear, members, persona, events] = await Promise.all([
    tx.communityPost.findMany({
      where: { id: { in: ids('QUESTION') } },
      select: {
        id: true,
        usefulCount: true,
        acceptedAnswerId: true,
        expertCheckedBy: true,
        spaceId: true,
        structured: true,
      },
    }),
    tx.knowledgeCard.findMany({
      where: { id: { in: ids('CARD') } },
      select: { id: true, skillTags: true, lastCheckedAt: true },
    }),
    tx.gearModel.findMany({
      where: { id: { in: ids('GEAR') } },
      select: { id: true, sectionCode: true, category: { select: { sectionCode: true } } },
    }),
    p
      ? tx.teamMember.findMany({ where: currentMemberWhere(p.id), select: { sectionCode: true } })
      : [],
    p
      ? tx.userPersona.findFirst({
          where: { userId: p.id, primary: true, status: { in: ['SELF_DECLARED', 'VERIFIED'] } },
        })
      : null,
    tx.event.findMany({
      where: {
        status: 'PUBLISHED',
        deletedAt: null,
        OR: [
          { startAt: { lte: now }, endAt: { gte: new Date(+now - 2 * 86400000) } },
          { registrationOpensAt: { lte: now }, registrationClosesAt: { gte: now } },
        ],
      },
      select: { startAt: true, endAt: true },
      take: 20,
    }),
  ]);
  const skills = await tx.skillNode.findMany({
    where: { code: { in: cards.flatMap((c) => c.skillTags as string[]) } },
    select: { code: true, sectionCode: true },
  });
  const sections = new Set(members.flatMap((m) => (m.sectionCode ? [m.sectionCode] : [])));
  const teaching = ['TEACHER', 'EXPERT', 'COACH'].includes(persona?.persona ?? '');
  const preferred: FeedType[] = teaching
    ? ['QUESTION', 'CARD', 'CLINIC']
    : persona?.persona === 'PARENT'
      ? ['SHOW', 'RESULT']
      : ['QUESTION', 'CARD'];
  const performing = events.some((e) => e.startAt <= now);
  const seasonal: FeedType[] = performing
    ? ['SHOW', 'RESULT']
    : events.length
      ? ['OPPORTUNITY']
      : ['CARD', 'CLINIC'];
  return mixFeed(
    rows.map((row) => {
      const question = questions.find((q) => q.id === row.id),
        card = cards.find((q) => q.id === row.id),
        model = gear.find((q) => q.id === row.id);
      const tags = card?.skillTags as string[] | undefined;
      const sectionCodes = [
        question
          ? feedSection(
              question.structured,
              spaces.find((s) => s.id === question.spaceId)?.sectionCode ?? null,
            )
          : null,
        model?.sectionCode ?? model?.category.sectionCode,
        ...(tags ? skills.filter((s) => tags.includes(s.code)).map((s) => s.sectionCode) : []),
      ];
      const quality = question
        ? Math.log2(1 + question.usefulCount) * 3 +
          (question.acceptedAnswerId ? 6 : 0) +
          (question.expertCheckedBy ? 6 : 0)
        : card?.lastCheckedAt
          ? 8
          : 0;
      return {
        ...row,
        score: feedScore(
          row.createdAt,
          quality,
          sectionCodes.some((s) => !!s && sections.has(s)),
          preferred.includes(row.type),
          seasonal.includes(row.type),
          now,
        ),
      };
    }),
  );
}
