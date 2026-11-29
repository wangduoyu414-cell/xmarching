import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedMatchingDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const categories = [
    [
      'DEMO_FLAGS',
      '旗面道具（演示）',
      { key: 'size', label: '尺寸（厘米）', type: 'DIMENSIONS', required: true },
    ],
    [
      'DEMO_COSTUMES',
      '演出服（演示）',
      {
        key: 'style',
        label: '款式',
        type: 'SINGLE_SELECT',
        required: true,
        options: [
          { value: 'STANDARD', label: '常规' },
          { value: 'CUSTOM', label: '定制' },
        ],
      },
    ],
    [
      'DEMO_ARRANGEMENT',
      '编配服务（演示）',
      { key: 'duration', label: '演出时长（分钟）', type: 'NUMBER', required: true },
    ],
  ] as const;
  for (const [code, name, field] of categories) {
    const id = demoId('rfq:' + code);
    await db.orgCategory.upsert({
      where: { code },
      update: {},
      create: {
        id: demoId('category:' + code),
        code,
        name: { 'zh-CN': name },
        defaultLeadDays: 14,
      },
    });
    await db.rfqTemplate.upsert({
      where: { categoryCode: code },
      update: {},
      create: {
        id,
        categoryCode: code,
        fields: [field, { key: 'requirements', label: '需求说明', type: 'TEXT', required: true }],
        requiredAttachments: [],
        enabled: false,
      },
    });
    await db.orgCategory.updateMany({
      where: { code, rfqTemplateId: null },
      data: { rfqTemplateId: id },
    });
  }
}
