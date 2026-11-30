import 'reflect-metadata';
import 'dotenv/config';
import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createPrisma } from '../src/infra/prisma';
import { demoId, ltext } from '../prisma/seed/demo-assets';
import { assertLocalPreview } from './dev-learning-preview';
import { Prisma } from '../src/generated/prisma/client';

/** FR-46: local additions only; preserve existing people, policies, messages and applications. */
async function main() {
  assertLocalPreview();
  const db = createPrisma(process.env.DATABASE_URL!);
  try {
    const teamId = demoId('identity:team'),
      orgId = demoId('matching-preview:org');
    const team = await db.team.findFirstOrThrow({ where: { id: teamId, deletedAt: null } });
    await db.school.findFirstOrThrow({
      where: { id: team.schoolId!, source: 'DEMO', status: 'ACTIVE' },
    });
    await db.scopeRole.findFirstOrThrow({
      where: {
        userId: demoId('user:approved'),
        scopeId: teamId,
        scopeType: 'TEAM',
        role: 'TEAM_ADMIN',
        status: 'ACTIVE',
      },
    });
    const plan = await db.orgPlan.findUniqueOrThrow({
      where: { code: 'demo-org-basic', enabled: true },
    });
    const dir = resolve(__dirname, '../.local/credentials');
    const path = resolve(dir, 'fr46-demo-accounts.json');
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await chmod(dir, 0o700);
    let credentials: { accounts: { key: string; email: string; password: string }[] };
    try {
      credentials = JSON.parse(await readFile(path, 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      credentials = {
        accounts: ['adult', 'org'].map((key) => ({
          key,
          email: `matching-${key}@demo.example.test`,
          password: 'Demo!' + randomBytes(18).toString('hex'),
        })),
      };
      await writeFile(
        path,
        JSON.stringify(
          {
            note: '仅本机联调。adult 为普通成年投递人；org 为示范对接机构 OWNER，含模拟会员权益，可报价。',
            teamId,
            orgId,
            ...credentials,
          },
          null,
          2,
        ) + '\n',
        { flag: 'wx', mode: 0o600 },
      );
    }
    await chmod(path, 0o600);
    const now = new Date(),
      end = new Date(+now + 365 * 86400000);
    const accounts = await Promise.all(
      ['adult', 'org'].map(async (key) => {
        const account = credentials.accounts.find((a) => a.key === key);
        if (!account || account.email !== `matching-${key}@demo.example.test` || !account.password)
          throw new Error('Unexpected local credential file; no credentials changed');
        return {
          ...account,
          id: demoId('matching-preview:' + key),
          hash: await argon2.hash(account.password),
        };
      }),
    );
    await db.$transaction(
      async (tx) => {
        if (team.status !== 'PUBLISHED') {
          const changed = await tx.team.updateMany({
            where: { id: teamId, status: 'DRAFT', version: 1, deletedAt: null },
            data: { status: 'PUBLISHED', version: { increment: 1 } },
          });
          if (!changed.count) throw new Error('Demo team was edited; refusing to republish it');
        }
        for (const account of accounts) {
          const user = await tx.user.upsert({
            where: { id: account.id },
            update: {},
            create: {
              id: account.id,
              nickname: account.key === 'adult' ? '普通成年投递人（演示）' : '机构对接员（演示）',
              email: account.email,
              verifiedEmailKey: account.email,
              emailVerifiedAt: now,
              passwordHash: account.hash,
              birthDate: new Date('1996-01-01'),
              isMinor: false,
              status: 'ACTIVE',
              locale: 'zh-CN',
              country: 'CN',
              registerChannel: 'EMAIL',
              registeredIp: '127.0.0.1',
            },
          });
          if (!user.passwordHash || !(await argon2.verify(user.passwordHash, account.password)))
            throw new Error('Existing account password differs; no password was reset');
          const persona = account.key === 'adult' ? 'PERFORMER' : 'ORG_MEMBER';
          await tx.userPersona.upsert({
            where: { userId_persona: { userId: user.id, persona } },
            update: {},
            create: {
              id: demoId('matching-preview:persona:' + account.key),
              userId: user.id,
              persona,
              primary: true,
              status: 'SELF_DECLARED',
            },
          });
          for (const docKey of ['USER_AGREEMENT', 'PRIVACY_POLICY'] as const) {
            const page = await tx.page.findUniqueOrThrow({ where: { key: docKey } });
            await tx.consent.upsert({
              where: { id: demoId('matching-preview:consent:' + account.key + ':' + docKey) },
              update: {},
              create: {
                id: demoId('matching-preview:consent:' + account.key + ':' + docKey),
                userId: user.id,
                docKey,
                version: page.currentVersion,
                locale: 'zh-CN',
                acceptedAt: now,
                ip: '127.0.0.1',
                ua: 'local-preview',
              },
            });
          }
        }
        const userId = demoId('matching-preview:org');
        const org = await tx.organization.upsert({
          where: { id: orgId },
          update: {},
          create: {
            id: orgId,
            slug: 'demo-matching-studio',
            name: ltext('示范对接机构（虚构演示）', 'Demo matching studio'),
            type: 'STUDIO',
            categories: ['DEMO_FLAGS', 'DEMO_COSTUMES', 'DEMO_ARRANGEMENT'],
            regionCode: 'CN-BJ',
            status: 'PUBLISHED',
            claimStatus: 'CLAIMED',
            membershipStatus: 'ACTIVE',
          },
        });
        await tx.orgMember.upsert({
          where: { orgId_userId: { orgId, userId } },
          update: {},
          create: {
            id: demoId('matching-preview:org-member'),
            orgId,
            userId,
            role: 'OWNER',
            status: 'ACTIVE',
            title: '本机联调负责人',
          },
        });
        await tx.orgSubscription.upsert({
          where: { id: demoId('matching-preview:subscription') },
          update: {},
          create: {
            id: demoId('matching-preview:subscription'),
            orgId,
            userId,
            planId: plan.id,
            status: 'ACTIVE',
            startAt: now,
            endAt: end,
            graceUntil: end,
            months: 12,
            graceDays: 0,
            listPrice: 0,
            payAmount: 0,
            amountBase: 0,
            currency: 'CNY',
            snapshot: {
              orgName: org.name,
              planCode: plan.code,
              planName: plan.name,
              benefits: plan.benefits,
              demo: true,
            },
            paymentDeadlineAt: now,
            paidAt: now,
            receipt: { source: 'LOCAL_DEMO' },
            remindedAt: {},
          },
        });
        const template = await tx.rfqTemplate.findUniqueOrThrow({
          where: { categoryCode: 'DEMO_ARRANGEMENT', enabled: true },
        });
        const due = new Date(+now + 30 * 86400000);
        // A separate open request; never reset the request/deal already exercised by the frontend.
        await tx.matchingRequest.upsert({
          where: { id: demoId('matching-preview:org-request') },
          update: {},
          create: {
            id: demoId('matching-preview:org-request'),
            buyerType: 'TEAM',
            buyerId: teamId,
            createdBy: demoId('user:approved'),
            categoryCode: template.categoryCode,
            templateVersion: template.version,
            templateSnapshot: {
              fields: template.fields,
              requiredAttachments: template.requiredAttachments,
            } as Prisma.InputJsonObject,
            fields: [
              { key: 'duration', number: 3 },
              {
                key: 'requirements',
                text: '机构报价联调：三分钟基础编配。虚构演示，不构成真实采购。',
              },
            ],
            quantity: 1,
            deliveryDate: due,
            budgetMin: 10000,
            budgetMax: 20000,
            currency: 'CNY',
            regionCode: 'CN-BJ',
            attachments: [],
            audience: 'ALL',
            selectedOrgIds: [],
            anonymous: false,
            displayName: '示范学校行进乐团（演示）',
            status: 'OPEN',
            expiresAt: due,
            publishedAt: now,
          },
        });
      },
      { timeout: 30000 },
    );
    process.stdout.write(
      JSON.stringify({
        teamId,
        orgId,
        accountIds: accounts.map((a) => a.id),
        credentialsFile: path,
        requestId: demoId('matching-preview:org-request'),
      }) + '\n',
    );
  } finally {
    await db.$disconnect();
  }
}
if (require.main === module)
  main().catch(() => {
    process.stderr.write('Local matching preview failed; existing credentials are never reset.\n');
    process.exitCode = 1;
  });
