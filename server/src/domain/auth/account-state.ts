import { Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
export function requireStudentName(user: { username?: string | null; realName?: string | null }) {
  if (user.username && (user.realName?.trim().length ?? 0) < 2)
    throw new BizException('PROFILE_INCOMPLETE', 422, { fields: ['realName'] });
}
export function assertAccount<T extends { status: string }>(
  user: T | null | undefined,
  active: boolean,
): asserts user is T {
  if (!user || user.status === 'DELETED') throw new BizException('UNAUTHENTICATED');
  if (user.status === 'DISABLED') throw new BizException('ACCOUNT_DISABLED');
  if (active && user.status !== 'ACTIVE') throw new BizException('ACCOUNT_DELETION_PENDING');
}
export async function lockAccount(
  tx: Prisma.TransactionClient,
  id: string,
  options: { active?: boolean; sessionId?: string } = {},
) {
  await tx.$queryRaw`SELECT id FROM users WHERE id=${id} FOR UPDATE`;
  const user = await tx.user.findUnique({ where: { id } });
  assertAccount(user, options.active === true);
  if (options.sessionId) {
    const session = await tx.userSession.findUnique({ where: { id: options.sessionId } });
    if (!session || session.userId !== id || session.revokedAt || session.expiresAt <= new Date())
      throw new BizException('UNAUTHENTICATED');
  }
  return user;
}
