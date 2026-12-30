import { Prisma } from '../../generated/prisma/client';
export async function unlinkAccountIdentity(tx: Prisma.TransactionClient, userId: string) {
  const people = await tx.person.findMany({
    where: { userId: userId },
    select: { id: true },
  });
  await tx.annualReview.deleteMany({
    where: {
      OR: [
        { subjectType: 'USER', subjectId: userId },
        { subjectType: 'PERSON', subjectId: { in: people.map((person) => person.id) } },
      ],
    },
  });
  await tx.person.updateMany({
    where: { userId: userId },
    data: {
      userId: null,
      displayName: '已注销用户',
      names: Prisma.DbNull,
      bio: Prisma.DbNull,
      avatarFileId: null,
      visibility: 'PRIVATE',
      status: 'HIDDEN',
      deletedAt: new Date(),
      version: { increment: 1 },
    },
  });
  await tx.orgMember.updateMany({
    where: { userId: userId },
    data: { status: 'REVOKED', title: null, version: { increment: 1 } },
  });
  await tx.seasonChecklistItem.updateMany({
    where: { assigneeUserId: userId },
    data: { assigneeUserId: null, remindedAt: null, version: { increment: 1 } },
  });
  await tx.teamMember.updateMany({
    where: { userId: userId },
    data: { userId: null, status: 'LEFT', version: { increment: 1 } },
  });
}
