import 'reflect-metadata';
import { Env } from '../src/config/env';
import { createPrisma } from '../src/infra/prisma';
import { decrypt, encrypt } from '../src/common/crypto';
import { PrismaClient } from '../src/generated/prisma/client';

// Compare-and-swap prevents a concurrent profile edit or delivery from being overwritten.
export async function reencrypt(db: PrismaClient, env: Env, apply = false) {
  const active = env.get('ID_ENCRYPTION_ACTIVE_KEY'),
    summary: Record<string, { checked: number; outdated: number; updated: number }> = {};
  for (const kind of ['membership', 'admin', 'notificationDelivery', 'userIdentity'] as const) {
    const stats = { checked: 0, outdated: 0, updated: 0 };
    summary[kind] = stats;
    let cursor: string | undefined;
    for (;;) {
      const page = {
        take: 100,
        orderBy: { id: 'asc' as const },
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      };
      const rows =
        kind === 'membership'
          ? (
              await db.membership.findMany({
                ...page,
                where: { idNumberCipher: { not: null } },
                select: { id: true, idNumberCipher: true, idNumberKeyVersion: true },
              })
            ).map((r) => ({ id: r.id, cipher: r.idNumberKeyVersion + ':' + r.idNumberCipher! }))
          : kind === 'admin'
            ? (
                await db.admin.findMany({
                  ...page,
                  where: { totpSecretCipher: { not: null } },
                  select: { id: true, totpSecretCipher: true },
                })
              ).map((r) => ({ id: r.id, cipher: r.totpSecretCipher! }))
            : kind === 'userIdentity'
              ? (
                  await db.userIdentity.findMany({
                    ...page,
                    where: { tokenCipher: { not: null } },
                    select: { id: true, tokenCipher: true },
                  })
                ).map((r) => ({ id: r.id, cipher: r.tokenCipher! }))
              : (
                  await db.notificationDelivery.findMany({
                    ...page,
                    where: { payloadCipher: { not: null } },
                    select: { id: true, payloadCipher: true },
                  })
                ).map((r) => ({ id: r.id, cipher: r.payloadCipher! }));
      if (!rows.length) break;
      for (const row of rows) {
        const plain = decrypt(row.cipher, env);
        stats.checked++;
        if (row.cipher.split(':')[0] === active) continue;
        stats.outdated++;
        if (!apply) continue;
        const next = encrypt(plain, env);
        const result =
          kind === 'membership'
            ? await db.membership.updateMany({
                where: {
                  id: row.id,
                  idNumberCipher: row.cipher.slice(row.cipher.indexOf(':') + 1),
                  idNumberKeyVersion: Number(row.cipher.split(':')[0]),
                },
                data: {
                  idNumberCipher: next.slice(next.indexOf(':') + 1),
                  idNumberKeyVersion: +active,
                },
              })
            : kind === 'admin'
              ? await db.admin.updateMany({
                  where: { id: row.id, totpSecretCipher: row.cipher },
                  data: { totpSecretCipher: next },
                })
              : kind === 'userIdentity'
                ? await db.userIdentity.updateMany({
                    where: { id: row.id, tokenCipher: row.cipher },
                    data: { tokenCipher: next },
                  })
                : await db.notificationDelivery.updateMany({
                    where: { id: row.id, payloadCipher: row.cipher },
                    data: { payloadCipher: next },
                  });
        stats.updated += result.count;
      }
      cursor = rows.at(-1)!.id;
    }
  }
  return summary;
}
async function main() {
  if (process.argv.slice(2).some((arg) => arg !== '--apply'))
    throw new Error('Usage: pnpm keys:reencrypt [--apply]');
  const env = new Env(),
    db = createPrisma(env.get('DATABASE_URL'));
  try {
    process.stdout.write(
      JSON.stringify({
        apply: process.argv.includes('--apply'),
        summary: await reencrypt(db, env, process.argv.includes('--apply')),
      }) + '\n',
    );
  } finally {
    await db.$disconnect();
  }
}
if (require.main === module)
  main().catch(() => {
    process.stderr.write(
      'Re-encryption failed. No secret or plaintext is logged; retain all keys and investigate before retrying.\n',
    );
    process.exitCode = 1;
  });
