import { ulid } from 'ulid';
import { Prisma, Registration } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
/** Approval links a private, minimal archive; publication and team roles need separate decisions. */
export async function ensureRegistrationTeam(
  tx: Prisma.TransactionClient,
  row: Pick<Registration, 'teamId' | 'locale' | 'teamName' | 'country' | 'city'>,
  adminId: string,
) {
  if (row.teamId) {
    const existing = await tx.team.findFirst({ where: { id: row.teamId, deletedAt: null } });
    if (!existing) throw new BizException('NOT_FOUND');
    return existing;
  }
  const locale = (await tx.locale.findFirstOrThrow({ where: { isDefault: true } })).code;
  const text = (value: string) => ({ [locale]: value, [row.locale]: value });
  return tx.team.create({
    data: {
      id: ulid(),
      slug: 'team-' + ulid().toLowerCase(),
      name: text(row.teamName),
      country: row.country,
      city: text(row.city),
      type: 'OTHER',
      intro: Prisma.DbNull,
      socials: [],
      status: 'DRAFT',
      createdBy: adminId,
      updatedBy: adminId,
    },
  });
}
