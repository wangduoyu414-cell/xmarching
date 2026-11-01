import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { pageResult } from '../../common/pagination';
import { BizException } from '../../common/errors/biz.exception';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { InboxQueryDto, MarkNotificationsDto } from './inbox.dto';
const select = {
  id: true,
  key: true,
  title: true,
  body: true,
  link: true,
  readAt: true,
  createdAt: true,
} as const;
@Injectable()
export class Inbox {
  constructor(private readonly db: Db) {}
  async list(userId: string, q: InboxQueryDto) {
    const where = { userId, ...(q.unreadOnly ? { readAt: null } : {}) };
    const [items, total] = await this.db.client.$transaction([
      this.db.client.notification.findMany({
        where,
        select,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.notification.count({ where }),
    ]);
    return pageResult(items, total, q);
  }
  async unread(userId: string) {
    return { count: await this.db.client.notification.count({ where: { userId, readAt: null } }) };
  }
  async mark(p: Principal, input: MarkNotificationsDto) {
    if (input.all === true ? input.ids !== undefined : !input.ids?.length)
      throw new BizException('VALIDATION_FAILED');
    await this.db.client.$transaction(
      async (tx) => {
        await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
        await tx.notification.updateMany({
          where: { userId: p.id, readAt: null, ...(input.all ? {} : { id: { in: input.ids } }) },
          data: { readAt: new Date() },
        });
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
