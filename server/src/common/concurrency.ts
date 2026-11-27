import { Prisma } from '../generated/prisma/client';
import { BizException } from './errors/biz.exception';
export async function nextNumber(
  tx: Prisma.TransactionClient,
  type: 'order' | 'registration' | 'member' | 'enrollment',
  now: Date,
  timezone = 'Asia/Shanghai',
) {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (name: string) => p.find((x) => x.type === name)!.value;
  const date = part('year') + part('month') + part('day');
  const key = `${type}:${type === 'member' ? part('year') : date}`;
  await tx.$executeRaw`INSERT INTO sequences (name, value, created_at, updated_at) VALUES (${key}, 0, NOW(3), NOW(3)) ON DUPLICATE KEY UPDATE name=name`;
  const [row] = await tx.$queryRaw<
    { value: bigint }[]
  >`SELECT value FROM sequences WHERE name=${key} FOR UPDATE`;
  const next = BigInt(row.value) + 1n;
  if (next > 999999n) throw new BizException('INTERNAL_ERROR');
  await tx.sequence.update({ where: { name: key }, data: { value: next } });
  return (
    (type === 'member'
      ? `XM-${part('year')}-`
      : type === 'order'
        ? `O${date}`
        : type === 'enrollment'
          ? `E${date}`
          : `R${date}`) + String(next).padStart(6, '0')
  );
}
export async function optimisticUpdate(
  update: () => Promise<{ count: number }>,
  latest: () => Promise<{ version: number } | null>,
) {
  const changed = await update();
  if (changed.count === 0) {
    const row = await latest();
    if (!row) throw new BizException('NOT_FOUND');
    throw new BizException('VERSION_CONFLICT', 409, { version: row.version });
  }
}
