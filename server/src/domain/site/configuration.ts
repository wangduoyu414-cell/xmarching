import { Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { Audit, AuditActor } from '../../common/audit';
export async function lockConfiguration(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES ('site-configuration',0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=value`;
}
export async function lockConfigurationForRead(tx: Prisma.TransactionClient) {
  const rows = await tx.$queryRaw<{ name: string }[]>`
    SELECT name FROM sequences WHERE name='site-configuration' FOR SHARE
  `;
  if (!rows.length) await lockConfiguration(tx);
}
export async function changeDefaultLocale(
  tx: Prisma.TransactionClient,
  code: string,
  actor: AuditActor,
  audit: Audit,
) {
  const locale = await tx.locale.findUnique({ where: { code } });
  if (!locale?.enabled) throw new BizException('LOCALE_NOT_SUPPORTED');
  await tx.locale.updateMany({
    where: { isDefault: true, code: { not: locale.code } },
    data: { isDefault: false },
  });
  await tx.locale.update({ where: { code: locale.code }, data: { isDefault: true } });
  const old = await tx.siteSetting.findUniqueOrThrow({ where: { key: 'i18n.config' } });
  const value = old.value as Prisma.JsonObject;
  if (value.defaultLocale !== locale.code) {
    const saved = await tx.siteSetting.update({
      where: { key: old.key },
      data: {
        value: { ...value, defaultLocale: locale.code } as Prisma.InputJsonObject,
        version: { increment: 1 },
        updatedBy: actor.adminId,
      },
    });
    await audit.write(
      {
        ...actor,
        action: 'setting.update',
        resourceType: 'site_settings',
        resourceId: old.key,
        before: old,
        after: saved,
      },
      tx,
    );
  }
}
