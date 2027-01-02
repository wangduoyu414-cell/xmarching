import { clock, cn, state, subject, type Tx, type Selection, type Subject } from './row';
import { Prisma } from '../../generated/prisma/client';
import { businessDate } from '../site/settings';
import type { Scene } from './catalog';
import { learningRows } from './teaching';
import { commerceRows } from './commerce';
import { copyRows } from './copy';

async function eventChildren(tx: Tx, scene: 'result' | 'schedule', q: Selection) {
  const table = scene === 'result' ? Prisma.sql`event_results` : Prisma.sql`event_schedule_items`;
  const condition = q.where.id
    ? Prisma.sql`AND c.id IN (${Prisma.join(q.where.id.in)})`
    : Prisma.empty;
  const found = await tx.$queryRaw<{ id: string }[]>`SELECT c.id FROM ${table} c
    JOIN events e ON c.event_id=e.id AND e.deleted_at IS NULL
    WHERE 1=1 ${condition} ORDER BY c.id DESC LIMIT ${q.take} OFFSET ${q.skip}`;
  return { where: { id: { in: found.map((r) => r.id) } }, orderBy: q.orderBy };
}
export async function subjects(
  tx: Tx,
  scene: Scene,
  page: number,
  ids?: string[],
): Promise<Subject[]> {
  const q: Selection = {
    where: ids ? { id: { in: ids } } : {},
    orderBy: { id: 'desc' },
    skip: ids ? 0 : (page - 1) * 20,
    take: 21,
  };
  switch (scene) {
    case 'article':
    case 'event':
      return copyRows(tx, scene, q);
    case 'schedule': {
      const items = await tx.eventScheduleItem.findMany({
        ...(await eventChildren(tx, scene, q)),
        select: {
          id: true,
          title: true,
          startAt: true,
          endAt: true,
          eventId: true,
          updatedAt: true,
        },
      });
      const events = await tx.event.findMany({
        where: { id: { in: items.map((r) => r.eventId) }, deletedAt: null },
        select: { id: true, name: true, startAt: true, endAt: true },
      });
      return items.flatMap((r) => {
        const event = events.find((e) => e.id === r.eventId);
        if (!event) return [];
        const out = r.startAt < event.startAt || (r.endAt ?? r.startAt) > event.endAt;
        return [
          subject(
            { ...r, event },
            cn(event.name) + ' · ' + cn(r.title),
            '赛程 ' + clock(r.startAt) + ' 至 ' + clock(r.endAt) + (out ? ' · 超出赛事时间' : ''),
            out
              ? '核对赛期和时区，调整后再通知。'
              : r.endAt
                ? '核对前后场次、场地与转场间隔。'
                : '补充结束时间，核对转场间隔。',
          ),
        ];
      });
    }
    case 'registration':
      return (
        await tx.registration.findMany({
          ...q,
          select: {
            id: true,
            no: true,
            updatedAt: true,
            status: true,
            targetType: true,
            memberCount: true,
            needInvitationLetter: true,
            paymentDeadlineAt: true,
          },
        })
      ).map((r) =>
        subject(
          r,
          '报名 ' + r.no,
          state(r.status) +
            ' · ' +
            (r.targetType === 'EVENT' ? '赛事' : '培训') +
            ' · ' +
            r.memberCount +
            ' 人' +
            (r.needInvitationLetter ? ' · 申请邀请函' : ''),
          r.status === 'SUBMITTED'
            ? '核对组别、人数及报名材料。' +
                (r.needInvitationLetter ? '通过后复核邀请函信息。' : '')
            : r.status === 'AWAITING_PAYMENT'
              ? '核对付款状态，截止时间 ' + clock(r.paymentDeadlineAt) + '。'
              : '核对报名记录和变更历史。',
        ),
      );
    case 'result':
      return (
        await tx.eventResult.findMany({
          ...(await eventChildren(tx, scene, q)),
          select: {
            id: true,
            updatedAt: true,
            eventId: true,
            divisionCode: true,
            place: true,
            published: true,
            totalScore: true,
          },
        })
      ).map((r) =>
        subject(
          r,
          '组别 ' + r.divisionCode + ' · 第 ' + r.place + ' 名',
          (r.published ? '已公示' : '待公示') +
            ' · 名次 ' +
            r.place +
            ' · 总分 ' +
            r.totalScore.toString(),
          r.published
            ? '如有异议，核对公示版与更正记录。'
            : '核对组别、同分排序及奖项，交由负责人公示。',
        ),
      );
    case 'membership':
      return (
        await tx.membership.findMany({
          ...q,
          select: {
            id: true,
            status: true,
            updatedAt: true,
            type: true,
            validFrom: true,
            validTo: true,
            levelId: true,
          },
        })
      ).map((r) =>
        subject(
          r,
          '会员申请 · ' + r.id.slice(-6),
          state(r.status) +
            ' · ' +
            (r.type === 'INDIVIDUAL' ? '个人' : '机构') +
            (r.validTo ? ' · 到期 ' + clock(r.validTo) : ''),
          r.status === 'PENDING'
            ? '核对申请材料和等级，确认生效日期及权益。'
            : r.status === 'APPROVED'
              ? '核对当前有效期、等级和云盘额度，变更前确认权益影响。'
              : '核对历史状态，不沿用已失效的权益。',
        ),
      );
    case 'message':
      return (
        await tx.message.findMany({
          ...q,
          select: { id: true, status: true, updatedAt: true, createdAt: true, repliedAt: true },
        })
      ).map((r) =>
        subject(
          r,
          '留言 · ' + r.id.slice(-6),
          state(r.status) + ' · ' + clock(r.createdAt),
          r.repliedAt ? '核对回复是否解决问题。' : '站内查看诉求，拟定回复并核对收件人。',
        ),
      );
    case 'report':
      return reports(tx, page, ids);
    case 'product':
    case 'order':
    case 'drive':
    case 'finance':
      return commerceRows(tx, scene, q);
    default:
      return learningRows(tx, scene, q);
  }
}

async function reports(tx: Tx, page: number, ids?: string[]) {
  if (page !== 1) return [];
  const date = businessDate();
  const start = new Date(date + 'T00:00:00+08:00');
  const today = { gte: start, lt: new Date(+start + 86400000) };
  const metrics: [string, string, () => Promise<number>][] = [
    ['accounts', '今日新增账号', () => tx.user.count({ where: { createdAt: today } })],
    ['members', '待审会员', () => tx.membership.count({ where: { status: 'PENDING' } })],
    ['registrations', '待审报名', () => tx.registration.count({ where: { status: 'SUBMITTED' } })],
    [
      'payments',
      '待付款报名',
      () => tx.registration.count({ where: { status: 'AWAITING_PAYMENT' } }),
    ],
    ['orders', '待确认订单', () => tx.order.count({ where: { status: 'PENDING_CONFIRM' } })],
    ['messages', '待处理留言', () => tx.message.count({ where: { status: 'PENDING' } })],
  ];
  const rows: Subject[] = [];
  for (const [id, name, read] of metrics) {
    if (ids && !ids.includes(id)) continue;
    const count = await read();
    rows.push(
      subject(
        { id },
        name,
        date + ' 北京时间 · ' + name + ' ' + count,
        name +
          ' ' +
          count +
          '。' +
          (count && id !== 'accounts' ? '按提交时间分派并核对处理结果。' : '记录当日快照。'),
      ),
    );
  }
  return rows;
}
