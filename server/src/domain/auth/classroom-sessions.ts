import { setImmediate } from 'node:timers/promises';
import { Prisma } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';

type ClassroomSession = {
  id: string;
  userId: string;
  expiresAt: Date;
  status: string;
};

export class ClassroomSessions {
  private pending?: { ids: Set<string>; rows: Promise<Map<string, ClassroomSession>> };

  constructor(private readonly db: Db) {}

  async find(id: string) {
    if (!this.pending || this.pending.ids.size >= 64) {
      const ids = new Set<string>();
      this.pending = { ids, rows: this.read(ids) };
    }
    const group = this.pending;
    group.ids.add(id);
    return (await group.rows).get(id);
  }

  private async read(ids: Set<string>) {
    await setImmediate();
    // Never reuse the result of a query that started before the request arrived.
    if (this.pending?.ids === ids) this.pending = undefined;
    const rows = await this.db.client.$queryRaw<ClassroomSession[]>`
      SELECT s.id, s.user_id AS userId, s.expires_at AS expiresAt, u.status
      FROM user_sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id IN (${Prisma.join([...ids])}) AND s.revoked_at IS NULL
    `;
    return new Map(rows.map((row) => [row.id, row]));
  }
}
