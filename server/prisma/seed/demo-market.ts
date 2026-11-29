import { PDFDocument, StandardFonts } from 'pdf-lib';
import { Env } from '../../src/config/env';
import { PrismaClient } from '../../src/generated/prisma/client';
import { Providers } from '../../src/infra/providers';
import { demoId } from './demo-assets';
export async function seedMarketDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const userId = demoId('market:user'),
    personId = demoId('market:person'),
    creatorId = demoId('market:creator'),
    fileId = demoId('market:score');
  await db.user.upsert({
    where: { id: userId },
    update: {},
    create: {
      id: userId,
      nickname: '创作者示例（虚构）',
      status: 'ACTIVE',
      isMinor: false,
      birthDate: new Date('1990-01-01'),
      locale: 'zh-CN',
      registerChannel: 'EMAIL',
      registeredIp: '127.0.0.1',
    },
  });
  await db.person.upsert({
    where: { id: personId },
    update: {},
    create: {
      id: personId,
      slug: 'demo-market-creator',
      userId,
      displayName: '创作者示例（虚构）',
      isMinor: false,
      visibility: 'PRIVATE',
      status: 'DRAFT',
    },
  });
  await db.creatorProfile.upsert({
    where: { id: creatorId },
    update: {},
    create: {
      id: creatorId,
      ownerType: 'PERSON',
      ownerId: personId,
      displayName: '创作者示例（虚构；未实名）',
    },
  });
  if (!(await db.file.count({ where: { id: fileId } }))) {
    const doc = await PDFDocument.create(),
      font = await doc.embedFont(StandardFonts.Helvetica);
    doc
      .addPage([595, 842])
      .drawText('DEVELOPMENT SAMPLE - Eight-beat practice plan', { x: 40, y: 770, size: 16, font });
    const bytes = Buffer.from(await doc.save()),
      objectKey = 'market_asset/demo/' + process.env.NODE_ENV + '/' + fileId + '.pdf',
      providers = new Providers(new Env());
    try {
      await providers.storage.putObject('PRIVATE', objectKey, bytes, 'application/pdf');
      await db.file.create({
        data: {
          id: fileId,
          bucket: 'PRIVATE',
          objectKey,
          purpose: 'MARKET_ASSET',
          originalName: 'demo-training.pdf',
          mime: 'application/pdf',
          size: bytes.length,
          ownerType: 'USER',
          ownerId: userId,
          status: 'READY',
          readyAt: new Date(),
        },
      });
    } finally {
      providers.s3.destroy();
    }
  }
  await db.marketItem.upsert({
    where: { id: demoId('market:item') },
    update: {},
    create: {
      id: demoId('market:item'),
      creatorId,
      kind: 'TRAINING_PLAN',
      title: '八拍训练计划（演示草稿）',
      description: '仅用于后台演示。示例未通过实名，不可上架或购买。',
      fileIds: [fileId],
      price: 10000,
      currency: 'CNY',
    },
  });
  await db.revenueShareRule.upsert({
    where: { level_refId: { level: 'PLATFORM', refId: 'PLATFORM' } },
    update: {},
    create: {
      id: demoId('market:platform-rate'),
      level: 'PLATFORM',
      refId: 'PLATFORM',
      creatorRateBps: 7000,
    },
  });
}
