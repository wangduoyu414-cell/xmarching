import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { ulid } from 'ulid';
import { Env } from '../src/config/env';
import { createPrisma } from '../src/infra/prisma';
import { PrismaClient } from '../src/generated/prisma/client';
import { decrypt, encrypt } from '../src/common/crypto';
import { reencrypt } from '../scripts/reencrypt';

test('P5-4 rotation preserves the actual membership, TOTP and delivery storage formats in MySQL', async () => {
  const env = new Env();
  if (!/^\/xmarching_test(?:_[a-z0-9]+)?$/.test(new URL(env.get('DATABASE_URL')).pathname))
    throw new Error('Dedicated test database required');
  const originalKeys = JSON.parse(env.get('ID_ENCRYPTION_KEYS')) as Record<string, string>,
    originalVersion = Number(env.get('ID_ENCRYPTION_ACTIVE_KEY')),
    nextVersion = String(Math.max(...Object.keys(originalKeys).map(Number)) + 1),
    memberId = ulid(),
    adminId = ulid(),
    deliveryId = ulid(),
    source = ['synthetic-id', 'synthetic-totp', 'synthetic-delivery'].map((p) => encrypt(p, env)),
    db = createPrisma(env.get('DATABASE_URL'));
  // Only the three synthetic rows are visible to the rotation scan. All reads/writes use real SQL.
  const scoped = db.$extends({
    query: {
      membership: {
        async findMany({ args, query }) {
          args.where = { AND: [args.where ?? {}, { id: memberId }] };
          return query(args);
        },
      },
      admin: {
        async findMany({ args, query }) {
          args.where = { AND: [args.where ?? {}, { id: adminId }] };
          return query(args);
        },
      },
      notificationDelivery: {
        async findMany({ args, query }) {
          args.where = { AND: [args.where ?? {}, { id: deliveryId }] };
          return query(args);
        },
      },
    },
  });
  const rollback = new Error('Rollback synthetic rotation fixtures');
  try {
    await expect(
      scoped.$transaction(async (tx) => {
        await tx.membership.create({
          data: {
            id: memberId,
            userId: ulid(),
            levelId: ulid(),
            type: 'INDIVIDUAL',
            role: 'ENTHUSIAST',
            idType: 'PASSPORT',
            idNumberCipher: source[0].split(':')[1],
            idNumberKeyVersion: originalVersion,
            country: 'CN',
            region: 'Test',
            occupation: 'Test',
            status: 'WITHDRAWN',
            consentVersions: {},
            submittedAt: new Date(),
          },
        });
        await tx.admin.create({
          data: {
            id: adminId,
            username: 'rotation_' + adminId,
            passwordHash: 'disabled-test-fixture',
            displayName: 'Rotation test',
            status: 'DISABLED',
            totpSecretCipher: source[1],
            totpEnabled: false,
            mustChangePassword: true,
          },
        });
        await tx.notificationDelivery.create({
          data: {
            id: deliveryId,
            key: 'ROTATION_TEST',
            channel: 'EMAIL',
            locale: 'en',
            toMasked: 't***@example.test',
            toHash: '0'.repeat(64),
            status: 'SENT',
            payloadCipher: source[2],
          },
        });
        env.values.ID_ENCRYPTION_KEYS = JSON.stringify({
          ...originalKeys,
          [nextVersion]: randomBytes(32).toString('base64'),
        });
        env.values.ID_ENCRYPTION_ACTIVE_KEY = nextVersion;
        const client = tx as unknown as PrismaClient;
        expect(Object.values(await reencrypt(client, env)).map((s) => s.updated)).toEqual([
          0, 0, 0,
        ]);
        expect(Object.values(await reencrypt(client, env, true)).map((s) => s.updated)).toEqual([
          1, 1, 1,
        ]);
        const member = await tx.membership.findUniqueOrThrow({ where: { id: memberId } });
        const admin = await tx.admin.findUniqueOrThrow({ where: { id: adminId } });
        const delivery = await tx.notificationDelivery.findUniqueOrThrow({
          where: { id: deliveryId },
        });
        expect(member.idNumberCipher).not.toContain(':');
        expect(member.idNumberKeyVersion).toBe(Number(nextVersion));
        expect(decrypt(member.idNumberKeyVersion + ':' + member.idNumberCipher, env)).toBe(
          'synthetic-id',
        );
        expect(decrypt(admin.totpSecretCipher!, env)).toBe('synthetic-totp');
        expect(decrypt(delivery.payloadCipher!, env)).toBe('synthetic-delivery');
        expect(Object.values(await reencrypt(client, env, true)).map((s) => s.updated)).toEqual([
          0, 0, 0,
        ]);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect(await db.membership.count({ where: { id: memberId } })).toBe(0);
  } finally {
    await db.$disconnect();
  }
});
