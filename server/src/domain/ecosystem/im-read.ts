import { Prisma } from '../../generated/prisma/client';
import { GraphTx } from './graph-access';
import { ImLastMessageDto } from './im-read.dto';
import { contentExcerpt } from './community-summary';
import { policyMinor } from './policies';

export type ImSummary = { lastMessage: ImLastMessageDto | null; unreadCount: number };
export const emptyImSummary = (): ImSummary => ({ lastMessage: null, unreadCount: 0 });

/** Only delivered, unexpired messages; one query per page, not one per conversation. */
export async function imSummaries(
  tx: GraphTx,
  userId: string,
  targetType: 'CHANNEL' | 'CONVERSATION',
  ids: string[],
) {
  const result = new Map<string, ImSummary>();
  if (!ids.length) return result;
  const column = Prisma.raw(targetType === 'CHANNEL' ? 'm.channel_id' : 'm.conversation_id');
  const rows = await tx.$queryRaw<
    {
      targetId: string;
      id: string;
      text: string;
      kind: string;
      senderId: string;
      createdAt: Date;
      unread: bigint;
    }[]
  >(Prisma.sql`
    SELECT targetId, id, text, kind, senderId, createdAt, unread FROM (
      SELECT ${column} AS targetId, m.id, LEFT(m.text,180) AS text, m.kind, m.sender_id AS senderId, m.created_at AS createdAt,
        SUM(CASE WHEN m.sender_id <> ${userId} AND (r.user_id IS NULL OR m.updated_at > r.read_at OR (m.updated_at = r.read_at AND m.id > r.message_id)) THEN 1 ELSE 0 END)
          OVER (PARTITION BY ${column}) AS unread,
        ROW_NUMBER() OVER (PARTITION BY ${column} ORDER BY m.updated_at DESC, m.id DESC) AS position
      FROM im_messages m LEFT JOIN im_read_states r ON r.user_id=${userId} AND r.target_type=${targetType} AND r.target_id=${column}
      WHERE ${column} IN (${Prisma.join(ids)}) AND m.status='SENT' AND m.expires_at>${new Date()}
    ) visible WHERE position=1`);
  const users = await tx.user.findMany({
    where: { id: { in: rows.map((r) => r.senderId) } },
    select: { id: true, nickname: true, status: true, isMinor: true, birthDate: true },
  });
  for (const r of rows) {
    const u = users.find((u) => u.id === r.senderId);
    const senderName =
      u?.status === 'ACTIVE'
        ? policyMinor(u)
          ? u.nickname.slice(0, 1) + '**'
          : u.nickname
        : '已注销用户';
    result.set(r.targetId, {
      unreadCount: Number(r.unread),
      lastMessage: {
        id: r.id,
        kind: r.kind,
        text: contentExcerpt(r.text),
        senderName,
        createdAt: r.createdAt.toISOString(),
      },
    });
  }
  return result;
}
