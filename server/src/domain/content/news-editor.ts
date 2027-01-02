import { BizException } from '../../common/errors/biz.exception';
import { Prisma } from '../../generated/prisma/client';
import { activeAdmin } from '../auth/active-admin';
import type { Principal } from '../auth/sessions';
export async function currentNewsEditor(
  tx: Prisma.TransactionClient,
  adminId: string,
  sessionId: string,
): Promise<Principal> {
  const { permissions } = await activeAdmin(tx, adminId, sessionId);
  if (
    !permissions.includes('article:read') ||
    !permissions.some((v) => v === 'article:write' || v === 'article:content')
  )
    throw new BizException('FORBIDDEN');
  return { typ: 'admin', sessionId, id: adminId, permissions };
}
