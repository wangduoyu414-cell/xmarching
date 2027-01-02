import { BizException } from '../../common/errors/biz.exception';
import { Prisma } from '../../generated/prisma/client';
import { permissionsForRoles } from './permissions';
import type { Principal } from './sessions';
export async function activeAdmin(
  tx: Prisma.TransactionClient,
  adminId: string,
  sessionId: string,
): Promise<Principal & { familyId: string }> {
  await tx.$queryRaw`SELECT id FROM admins WHERE id=${adminId} FOR SHARE`;
  await tx.$queryRaw`SELECT id FROM admin_sessions WHERE id=${sessionId} FOR SHARE`;
  const account = await tx.admin.findUnique({
    where: { id: adminId },
    select: {
      status: true,
      deletedAt: true,
      mustChangePassword: true,
      roles: { select: { role: true } },
    },
  });
  const session = await tx.adminSession.findUnique({ where: { id: sessionId } });
  if (
    !account ||
    account.deletedAt ||
    account.mustChangePassword ||
    account.status !== 'ACTIVE' ||
    !session ||
    session.revokedAt ||
    session.adminId !== adminId ||
    session.expiresAt <= new Date()
  )
    throw new BizException('FORBIDDEN');
  const permissions = permissionsForRoles(account.roles.map((link) => link.role));
  return { typ: 'admin', sessionId, id: adminId, permissions, familyId: session.familyId };
}
