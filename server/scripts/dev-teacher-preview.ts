import 'reflect-metadata';
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createPrisma } from '../src/infra/prisma';
import { PrismaClient } from '../src/generated/prisma/client';
import { Env } from '../src/config/env';
import { Providers } from '../src/infra/providers';
import { demoId } from '../prisma/seed/demo-assets';
import { beijingDay } from '../src/domain/courses/checkin-rules';
import { assertLocalPreview, enableLearningPreview } from './dev-learning-preview';

/** Explicit local fixtures only; replay preserves approvals, reviews and revoked roles. */
export async function enableTeacherPreview(db: PrismaClient, env: Env) {
  assertLocalPreview();
  if (
    env.get('VOD_PROVIDER') !== 'MOCK' ||
    !['MOCK', 'S3'].includes(env.get('STORAGE_PROVIDER')) ||
    !['localhost', '127.0.0.1'].includes(new URL(env.get('STORAGE_ENDPOINT')).hostname)
  )
    throw new Error('Teacher preview requires MOCK VOD and local MinIO/S3 storage');
  const teacherId = demoId('user:approved'),
    studentId = demoId('user:minor'),
    teamId = demoId('identity:team'),
    schoolId = demoId('identity:school');
  const team = await db.team.findFirstOrThrow({
    where: { id: teamId, schoolId, deletedAt: null },
  });
  await db.school.findFirstOrThrow({
    where: { id: schoolId, source: 'DEMO', status: 'ACTIVE' },
  });
  await db.user.findFirstOrThrow({ where: { id: teacherId, status: 'ACTIVE', isMinor: false } });
  await db.user.findFirstOrThrow({ where: { id: studentId, status: 'ACTIVE' } });
  await enableLearningPreview(db);

  const fileId = demoId('teacher-preview:video-file'),
    objectKey = 'homework_media/demo/teacher-preview/segment-0.ts',
    bytes = await readFile(join(__dirname, '../assets/mock-video/segment-0.ts')),
    providers = new Providers(env);
  try {
    if (!(await db.file.count({ where: { id: fileId } })))
      await providers.storage.putObject('PRIVATE', objectKey, bytes, 'video/mp2t');
  } finally {
    providers.s3.destroy();
  }
  const now = new Date(),
    dueAt = new Date(+now + 30 * 86400000),
    applicantId = demoId('teacher-preview:applicant'),
    videoId = demoId('teacher-preview:video'),
    submissionId = demoId('teacher-preview:submission');
  await db.$transaction(async (tx) => {
    for (const [role, scopeType, scopeId] of [
      ['TEAM_ADMIN', 'TEAM', teamId],
      ['SCHOOL_ADMIN', 'SCHOOL', schoolId],
    ])
      await tx.scopeRole.upsert({
        where: { id: demoId('teacher-preview:' + role) },
        update: {},
        create: {
          id: demoId('teacher-preview:' + role),
          userId: teacherId,
          role,
          scopeType,
          scopeId,
          status: 'ACTIVE',
          assignedBy: team.createdBy!,
          label: '老师工作台联调（演示）',
        },
      });
    for (const [key, nickname, isMinor, sectionCode, pending] of [
      ['brass', '铜管成年队员（演示）', false, 'BRASS_WOODWIND', false],
      ['guard', '旗舞成年队员（演示）', false, 'COLOR_GUARD', false],
      ['percussion', '打击乐未成年队员（演示）', true, 'PERCUSSION', false],
      ['applicant', '申请加入队员（演示）', false, 'PERCUSSION', true],
    ] as const) {
      const userId = demoId('teacher-preview:' + key);
      const birthDate = new Date(now);
      birthDate.setUTCFullYear(birthDate.getUTCFullYear() - (isMinor ? 14 : 25));
      // These extra roster entries have no password/contact information. Use the existing
      // approved/minor demo accounts to log in and exercise teacher/student workflows.
      await tx.user.upsert({
        where: { id: userId },
        update: {},
        create: {
          id: userId,
          nickname,
          birthDate,
          isMinor,
          locale: 'zh-CN',
          country: 'CN',
          status: 'ACTIVE',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      await tx.userPersona.upsert({
        where: { userId_persona: { userId, persona: 'STUDENT' } },
        update: {},
        create: {
          id: demoId('teacher-preview:persona:' + key),
          userId,
          persona: 'STUDENT',
          primary: true,
          status: 'SELF_DECLARED',
        },
      });
      await tx.teamMember.upsert({
        where: { id: demoId('teacher-preview:member:' + key) },
        update: {},
        create: {
          id: demoId('teacher-preview:member:' + key),
          userId,
          teamId,
          role: 'MEMBER',
          sectionCode,
          status: pending ? 'PENDING' : 'CONFIRMED',
          joinMethod: pending ? 'INVITE' : 'IMPORT',
          ...(pending ? {} : { confirmedBy: teacherId }),
        },
      });
      await tx.schoolAffiliation.upsert({
        where: { userId_schoolId: { userId, schoolId } },
        update: {},
        create: {
          id: demoId('teacher-preview:affiliation:' + key),
          userId,
          schoolId,
          enrollYear: now.getUTCFullYear(),
          status: pending ? 'PENDING' : 'APPROVED',
          via: pending ? 'SELECT' : 'ADMIN',
          ...(pending ? {} : { reviewedBy: teacherId, reviewedAt: now }),
        },
      });
    }
    await tx.leaveRequest.upsert({
      where: { id: demoId('teacher-preview:leave') },
      update: {},
      create: {
        id: demoId('teacher-preview:leave'),
        userId: demoId('teacher-preview:percussion'),
        teamId,
        fromDate: beijingDay(),
        toDate: beijingDay(),
        reason: '老师工作台待批请假（演示）',
      },
    });
    await tx.teamInvite.upsert({
      where: { id: demoId('teacher-preview:invite') },
      update: {},
      create: {
        id: demoId('teacher-preview:invite'),
        teamId,
        code: 'demo-teach-' + teamId,
        expiresAt: dueAt,
        maxUses: 100,
        autoConfirm: false,
        createdBy: teacherId,
        creatorType: 'user',
      },
    });
    for (const kind of ['VIDEO', 'AUDIO'])
      await tx.homework.upsert({
        where: { id: demoId('teacher-preview:homework:' + kind) },
        update: {},
        create: {
          id: demoId('teacher-preview:homework:' + kind),
          scopeType: 'TEAM',
          scopeId: teamId,
          lessonId: demoId('learn:joints-lesson'),
          kind,
          title: kind === 'VIDEO' ? '按拍动作录像（演示）' : '基础节拍录音（演示）',
          instructions: '本机联调素材；录像播放四秒测试画面与提示音，不是真实学生录像。',
          dueAt,
          createdBy: teacherId,
          creatorType: 'user',
        },
      });
    await tx.file.upsert({
      where: { id: fileId },
      update: {},
      create: {
        id: fileId,
        bucket: 'PRIVATE',
        objectKey,
        purpose: 'HOMEWORK_MEDIA',
        originalName: 'demo-teacher-recording.ts',
        mime: 'video/mp2t',
        size: bytes.length,
        ownerType: 'USER',
        ownerId: studentId,
        status: 'READY',
        readyAt: now,
      },
    });
    await tx.homeworkSubmission.upsert({
      where: { id: submissionId },
      update: {},
      create: {
        id: submissionId,
        homeworkId: demoId('teacher-preview:homework:VIDEO'),
        userId: studentId,
        fileId,
        note: '已提交的演示录像，可点评、评分或退回。',
        mediaStatus: 'READY',
        vodProvider: 'MOCK',
        videoId,
        durationSec: 4,
        retainUntil: new Date(+now + 180 * 86400000),
      },
    });
  });
  return {
    teacherId,
    studentId,
    teamId,
    schoolId,
    applicantId,
    submissionId,
    videoHomeworkId: demoId('teacher-preview:homework:VIDEO'),
    audioHomeworkId: demoId('teacher-preview:homework:AUDIO'),
    inviteCode: 'demo-teach-' + teamId,
  };
}

if (require.main === module) {
  assertLocalPreview();
  const env = new Env(),
    db = createPrisma(env.get('DATABASE_URL'));
  enableTeacherPreview(db, env)
    .then((result) => process.stdout.write(JSON.stringify(result) + '\n'))
    .catch((error) => {
      process.stderr.write(String(error) + '\n');
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
