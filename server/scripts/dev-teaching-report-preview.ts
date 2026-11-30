import 'reflect-metadata';
import 'dotenv/config';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { TeachingReports } from '../src/domain/courses/teaching-reports';
import { beijingDay, dayNumber, dayString } from '../src/domain/courses/checkin-rules';
import { demoId } from '../prisma/seed/demo-assets';
import { assertLocalPreview } from './dev-learning-preview';

async function main() {
  assertLocalPreview();
  const app = await createApp();
  try {
    const db = app.get(Db),
      teacher = demoId('user:approved'),
      teamId = demoId('identity:team');
    const fromDate = dayString(dayNumber(beijingDay()) - 30),
      toDate = beijingDay();
    // Existing local edits remain untouched. The title is explicitly fictional.
    const existing = await db.client.teachingReport.findFirst({
      where: { teamId, createdBy: teacher },
    });
    if (existing) return { id: existing.id, created: false };
    const principal = { typ: 'user' as const, id: teacher, sessionId: '', permissions: [] };
    const actor = {
      adminId: teacher,
      ip: '127.0.0.1',
      ua: 'dev-teaching-report-preview',
      requestId: 'local-preview',
    };
    const service = app.get(TeachingReports);
    const report = await service.create(principal, { teamId, fromDate, toDate }, actor);
    await service.update(
      principal,
      report.id,
      {
        version: report.version,
        title: '教学汇报（虚构本机演示）',
        achievements: '本机演示数据，用于核对统计、编辑与导出，不代表真实教学成绩。',
        nextSteps: '填写下一阶段的练习安排。',
      },
      actor,
    );
    return { id: report.id, created: true, teamId, fromDate, toDate };
  } finally {
    await app.close();
  }
}
main()
  .then((r) => process.stdout.write(JSON.stringify(r) + '\n'))
  .catch((error: unknown) => {
    process.stderr.write((error instanceof Error ? error.message : 'Preview failed') + '\n');
    process.exitCode = 1;
  });
