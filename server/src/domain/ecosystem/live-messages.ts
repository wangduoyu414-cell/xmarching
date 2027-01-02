import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { LiveAttendance, Prisma } from '../../generated/prisma/client';
import { ContentSafetyProvider } from '../../infra/community-providers';
import { Principal } from '../auth/sessions';
import { occupiesSeat } from './live-admission-records';
import { LiveMessageDto, LiveQueryDto } from './live.dto';

type FeedRow = Omit<LiveMessageDto, 'createdAt' | 'userId'> & {
  userId: string | null;
  createdAt: Date;
  amount: bigint;
};

export async function studentFirstPages(
  tx: Prisma.TransactionClient,
  sessionId: string,
  viewers: string[],
  limit: number,
) {
  // A single snapshot prevents moderation from moving a message between the two sets mid-read.
  const rows = viewers.length
    ? await tx.$queryRaw<FeedRow[]>`
      WITH published AS (
        SELECT id FROM live_messages
        WHERE session_id = ${sessionId} AND status = 'APPROVED'
        ORDER BY created_at DESC, id DESC LIMIT ${limit}
      ), personal AS (
        SELECT id, ROW_NUMBER() OVER (
          PARTITION BY user_id ORDER BY created_at DESC, id DESC
        ) AS position_in_feed, COUNT(*) OVER (PARTITION BY user_id) AS amount
        FROM live_messages
        WHERE session_id = ${sessionId} AND user_id IN (${Prisma.join(viewers)})
          AND status <> 'APPROVED'
      ), visible AS (
        SELECT id, (SELECT COUNT(*) FROM live_messages
          WHERE session_id = ${sessionId} AND status = 'APPROVED') AS amount FROM published
        UNION ALL
        SELECT id, amount FROM personal WHERE position_in_feed <= ${limit}
      )
      SELECT m.id, m.session_id AS sessionId, m.user_id AS userId, m.text,
        m.status, m.version, m.created_at AS createdAt, v.amount
      FROM visible v JOIN live_messages m ON m.id = v.id
      ORDER BY m.created_at DESC, m.id DESC`
    : [];
  const personalCounts = new Map<string, number>();
  let publishedCount = 0;
  for (const row of rows) {
    if (row.status === 'APPROVED') publishedCount = Number(row.amount);
    else if (row.userId) personalCounts.set(row.userId, Number(row.amount));
  }
  return (viewer: string, query: LiveQueryDto) => {
    const items: LiveMessageDto[] = [];
    for (const row of rows) {
      if (row.status !== 'APPROVED' && row.userId !== viewer) continue;
      const { userId, createdAt, amount: _amount, ...message } = row;
      items.push({
        ...message,
        ...(userId === viewer ? { userId } : {}),
        createdAt: createdAt.toISOString(),
      });
      if (items.length === query.pageSize) break;
    }
    return pageResult(items, publishedCount + (personalCounts.get(viewer) ?? 0), query);
  };
}

export type MessageRequest = {
  principal: Principal;
  id: string;
  text: string;
  safety: Awaited<ReturnType<ContentSafetyProvider['inspect']>>;
};

export function messageAccess(
  account: Date | BizException,
  attendance: LiveAttendance | undefined,
  now: Date,
) {
  if (account instanceof BizException) return account;
  if (account <= now) return new BizException('UNAUTHENTICATED');
  if (attendance?.micStatus === 'REMOVED' || !occupiesSeat(attendance, new Date(+now - 90000)))
    return new BizException('FORBIDDEN');
}

export async function saveMessages(
  tx: Prisma.TransactionClient,
  sessionId: string,
  requests: MessageRequest[],
  accounts: (Date | BizException)[],
  attendance: Map<string, LiveAttendance>,
  preReview: boolean,
): Promise<Array<LiveMessageDto | BizException>> {
  const now = new Date();
  const data: Prisma.LiveMessageCreateManyInput[] = [];
  const results = requests.map(({ principal, id, text, safety }, index) => {
    const userId = principal.id;
    const error = messageAccess(accounts[index], attendance.get(userId), now);
    if (error) return error;
    const status =
      safety.verdict === 'BLOCK'
        ? 'BLOCKED'
        : !preReview && safety.verdict === 'PASS'
          ? 'APPROVED'
          : 'PENDING_REVIEW';
    data.push({ id, sessionId, userId, text, safety, status });
    return id;
  });
  if (results.every((value) => value instanceof BizException)) return results;
  await tx.liveMessage.createMany({ data });
  const rows = await tx.liveMessage.findMany({
    where: { sessionId, id: { in: data.map((x) => x.id) } },
    select: {
      id: true,
      sessionId: true,
      userId: true,
      text: true,
      status: true,
      version: true,
      createdAt: true,
    },
  });
  const saved = new Map(rows.map((row) => [row.id, row]));
  return results.map((result, i) => {
    if (result instanceof BizException) return result;
    const row = saved.get(result);
    if (!row || !row.userId || row.userId !== requests[i].principal.id)
      throw new BizException('INTERNAL_ERROR');
    return { ...row, userId: row.userId, createdAt: row.createdAt.toISOString() };
  });
}
