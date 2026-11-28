import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
import { AUTOMATION_RULES, opsJson } from '../../src/domain/ecosystem/operations';

export async function seedOperationsDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  for (const rule of AUTOMATION_RULES)
    await db.automationRule.upsert({
      where: { key: rule.key },
      update: {},
      create: {
        id: demoId('ops:rule:' + rule.key),
        key: rule.key,
        params: opsJson(rule.params),
        enabled: false,
        updatedBy: adminId,
      },
    });
  for (const [key, title, priority, due] of [
    ['urgent', '演示：核对本周运营待办', 4, '2026-11-28T00:00:00Z'],
    ['normal', '演示：补齐学校管理员名单', 2, '2026-12-01T00:00:00Z'],
    ['later', '演示：复核下周活动安排', 1, '2026-12-05T00:00:00Z'],
  ] as const)
    await db.opsTask.upsert({
      where: { id: demoId('ops:task:' + key) },
      update: {},
      create: {
        id: demoId('ops:task:' + key),
        source: 'SYSTEM',
        refType: 'MANUAL',
        refId: 'demo:' + key,
        title,
        priority,
        slaDueAt: new Date(due),
      },
    });
  for (const [name, body] of [
    ['已处理', '已核实并完成处理。'],
    ['需要补充资料', '请补充相关证明资料后重新提交。'],
  ] as const)
    await db.opsReplyTemplate.upsert({
      where: { id: demoId('ops:reply:' + name) },
      update: {},
      create: {
        id: demoId('ops:reply:' + name),
        name,
        body,
        source: 'ALL',
        enabled: true,
        updatedBy: adminId,
      },
    });
}
