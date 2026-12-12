import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { ulid } from 'ulid';
import { Env } from '../src/config/env';
import { createPrisma } from '../src/infra/prisma';
import { Prisma, PrismaClient } from '../src/generated/prisma/client';
import { decrypt, encrypt } from '../src/common/crypto';
import { reencrypt } from '../scripts/reencrypt';

test('P5-4 rotation preserves all twelve ciphertext categories in MySQL', async () => {
  const env = new Env();
  if (!/^\/xmarching_test(?:_[a-z0-9]+)?$/.test(new URL(env.get('DATABASE_URL')).pathname))
    throw new Error('Dedicated test database required');
  const originalKeys = JSON.parse(env.get('ID_ENCRYPTION_KEYS')) as Record<string, string>,
    originalVersion = Number(env.get('ID_ENCRYPTION_ACTIVE_KEY')),
    nextVersion = String(Math.max(...Object.keys(originalKeys).map(Number)) + 1),
    memberId = ulid(),
    adminId = ulid(),
    deliveryId = ulid(),
    identityId = ulid(),
    enrollmentId = ulid(),
    rawId = ulid(),
    source = ['synthetic-id', 'synthetic-totp', 'synthetic-delivery', 'synthetic-token'].map((p) =>
      encrypt(p, env),
    ),
    db = createPrisma(env.get('DATABASE_URL'));
  // Only the synthetic rows are visible to the rotation scan. All reads/writes use real SQL.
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
      userIdentity: {
        async findMany({ args, query }) {
          args.where = { AND: [args.where ?? {}, { id: identityId }] };
          return query(args);
        },
      },
      enrollment: {
        async findMany({ args, query }) {
          args.where = { AND: [args.where ?? {}, { id: enrollmentId }] };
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
        await tx.userIdentity.create({
          data: {
            id: identityId,
            userId: ulid(),
            provider: 'APPLE',
            openId: identityId,
            profile: {},
            tokenCipher: source[3],
          },
        });
        // The six raw SQL tables share a synthetic ID, never a production or seed row.
        const updatedAt = new Date('2001-01-01T00:00:00Z');
        const fixture = { id: rawId, updatedAt };
        const evidence = {
          ...fixture,
          subjectType: 'TEAM',
          subjectId: ulid(),
          evidenceFileIds: [],
        };
        await tx.claim.create({
          data: {
            ...evidence,
            claimantId: ulid(),
            evidenceTextCipher: encrypt('synthetic-claim', env),
          },
        });
        await tx.verification.create({
          data: {
            ...evidence,
            applicantId: ulid(),
            type: 'TEAM',
            evidenceTextCipher: encrypt('synthetic-verification', env),
          },
        });
        await tx.claimIntent.create({
          data: {
            ...fixture,
            teamName: 'Rotation team',
            contactName: 'Rotation test',
            persona: 'TEACHER',
            contactPhoneCipher: encrypt('synthetic-claimIntent', env),
          },
        });
        await tx.homeworkSubmission.create({
          data: {
            ...fixture,
            homeworkId: ulid(),
            userId: ulid(),
            retainUntil: new Date(),
            vodSourceCipher: encrypt('synthetic-homeworkSubmission', env),
          },
        });
        await tx.redeemCode.create({
          data: {
            id: rawId,
            batchId: ulid(),
            codeHash: randomBytes(32).toString('hex'),
            codeCipher: encrypt('synthetic-redeemCode', env),
            createdAt: updatedAt,
          },
        });
        await tx.creatorProfile.create({
          data: {
            ...fixture,
            ownerId: ulid(),
            ownerType: 'USER',
            displayName: 'Rotation test',
            payoutRefCipher: encrypt('synthetic-creatorPayout', env),
            taxInfoCipher: encrypt('synthetic-creatorTax', env),
          },
        });
        env.values.ID_ENCRYPTION_KEYS = JSON.stringify({
          ...originalKeys,
          [nextVersion]: randomBytes(32).toString('base64'),
        });
        env.values.ID_ENCRYPTION_ACTIVE_KEY = nextVersion;
        const participants = [
          {
            name: 'Synthetic learner',
            idCipher: encrypt('synthetic-current-id', env),
            idMasked: 'sy****id',
          },
          {
            name: 'Synthetic learner 2',
            idCipher: source[0],
            idMasked: 'sy****id',
            birthDate: null,
          },
          { name: 'No ID', idCipher: null, extra: { preserved: true } },
        ];
        await tx.enrollment.create({
          data: {
            id: enrollmentId,
            no: 'ROT' + enrollmentId.slice(-17),
            articleId: ulid(),
            userId: ulid(),
            contactName: 'Rotation test',
            contactPhoneCountry: '+86',
            contactPhone: '13000000000',
            participantCount: participants.length,
            participants,
            quote: {},
            status: 'CANCELLED',
            locale: 'en',
            submittedAt: new Date(),
          },
        });
        const client = {
          membership: tx.membership,
          admin: tx.admin,
          notificationDelivery: tx.notificationDelivery,
          userIdentity: tx.userIdentity,
          enrollment: tx.enrollment,
          // Prisma model extensions do not filter raw SQL. Scope the source before pagination.
          $queryRaw(
            strings: TemplateStringsArray,
            column: Prisma.Sql,
            table: Prisma.Sql,
            cursor: string,
            nonNullColumn: Prisma.Sql,
          ) {
            const source = Prisma.sql`(SELECT id, ${column} FROM ${table} WHERE id = ${rawId}) AS fixture`;
            return tx.$queryRaw(Prisma.sql(strings, column, source, cursor, nonNullColumn));
          },
          $executeRaw: tx.$executeRaw.bind(tx),
        } as unknown as PrismaClient;
        const summary = (outdated: number, updated: number) => {
          const stats = { checked: 1, outdated, updated };
          return {
            membership: stats,
            admin: stats,
            notificationDelivery: stats,
            userIdentity: stats,
            enrollment: stats,
            claim: stats,
            verification: stats,
            claimIntent: stats,
            homeworkSubmission: stats,
            redeemCode: stats,
            creatorPayout: stats,
            creatorTax: stats,
          };
        };
        expect(await reencrypt(client, env)).toEqual(summary(1, 0));
        expect(
          (await tx.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } })).participants,
        ).toEqual(participants);
        expect(await reencrypt(client, env, true)).toEqual(summary(1, 1));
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
        const identity = await tx.userIdentity.findUniqueOrThrow({ where: { id: identityId } });
        expect(decrypt(identity.tokenCipher!, env)).toBe('synthetic-token');
        const enrollment = await tx.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
        const rotated = enrollment.participants as typeof participants;
        expect(rotated[0]).toEqual(participants[0]);
        expect(rotated[2]).toEqual(participants[2]);
        expect(rotated[1]).toEqual({
          ...participants[1],
          idCipher: expect.stringMatching(nextVersion + ':'),
        });
        expect(decrypt(rotated[1].idCipher!, env)).toBe('synthetic-id');
        const where = { id: rawId };
        const claim = await tx.claim.findUniqueOrThrow({ where });
        const verification = await tx.verification.findUniqueOrThrow({ where });
        const intent = await tx.claimIntent.findUniqueOrThrow({ where });
        const homework = await tx.homeworkSubmission.findUniqueOrThrow({ where });
        const redeem = await tx.redeemCode.findUniqueOrThrow({ where });
        const creator = await tx.creatorProfile.findUniqueOrThrow({ where });
        for (const row of [claim, verification, intent, homework, creator])
          expect(row.updatedAt.getTime()).toBeGreaterThan(updatedAt.getTime());
        expect(redeem).toMatchObject({
          createdAt: updatedAt,
          usedAt: null,
          usedBy: null,
          status: 'ACTIVE',
        });
        for (const [kind, cipher] of Object.entries({
          claim: claim.evidenceTextCipher,
          verification: verification.evidenceTextCipher,
          claimIntent: intent.contactPhoneCipher,
          homeworkSubmission: homework.vodSourceCipher,
          redeemCode: redeem.codeCipher,
          creatorPayout: creator.payoutRefCipher,
          creatorTax: creator.taxInfoCipher,
        })) {
          expect(cipher!.split(':')[0]).toBe(nextVersion);
          expect(decrypt(cipher!, env)).toBe('synthetic-' + kind);
        }
        expect(await reencrypt(client, env, true)).toEqual(summary(0, 0));
        // Native MySQL JSON equality must reject a reordered or duplicated list.
        for (const concurrent of [
          [...participants].reverse(),
          [...participants, participants[1]],
        ]) {
          await tx.enrollment.update({ where: { id: enrollmentId }, data: { participants } });
          let changed = false;
          const racing = {
            ...client,
            enrollment: {
              findMany: async (args: Parameters<typeof tx.enrollment.findMany>[0]) => {
                const rows = await tx.enrollment.findMany(args);
                if (rows.length && !changed) {
                  changed = true;
                  await tx.enrollment.update({
                    where: { id: enrollmentId },
                    data: { participants: concurrent },
                  });
                }
                return rows;
              },
            },
          } as unknown as PrismaClient;
          expect((await reencrypt(racing, env, true)).enrollment).toEqual({
            checked: 1,
            outdated: 1,
            updated: 0,
          });
          expect(
            (await tx.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } })).participants,
          ).toEqual(concurrent);
        }
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect(await db.membership.count({ where: { id: memberId } })).toBe(0);
    expect(await db.redeemCode.count({ where: { id: rawId } })).toBe(0);
  } finally {
    await db.$disconnect();
  }
});
