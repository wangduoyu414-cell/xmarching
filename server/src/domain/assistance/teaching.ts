import { clock, cn, state, subject, type Tx, type Selection } from './row';

export async function learningRows(
  tx: Tx,
  scene: 'course' | 'camp' | 'enrollment' | 'homework' | 'review' | 'live' | 'attendance',
  q: Selection,
) {
  switch (scene) {
    case 'course':
      return (
        await tx.course.findMany({
          ...q,
          where: { ...q.where, deletedAt: null },
          select: {
            id: true,
            title: true,
            updatedAt: true,
            version: true,
            status: true,
            teacherId: true,
            coverFileId: true,
          },
        })
      ).map((r) =>
        subject(
          r,
          cn(r.title),
          state(r.status) +
            ' · ' +
            (r.teacherId ? '已关联教师' : '未关联教师') +
            ' · ' +
            (r.coverFileId ? '有封面' : '缺封面'),
          [
            !r.teacherId && '关联教师',
            !r.coverFileId && '补充课程封面',
            '核对课时、学习权限与开课安排',
          ]
            .filter(Boolean)
            .join('，') + '。',
        ),
      );
    case 'camp': {
      const list = await tx.camp.findMany({
        ...q,
        select: {
          id: true,
          title: true,
          version: true,
          capacity: true,
          startAt: true,
          endAt: true,
          status: true,
        },
      });
      const counts = await tx.campEnrollment.groupBy({
        by: ['campId'],
        where: { campId: { in: list.map((r) => r.id) }, status: 'ENROLLED' },
        _count: true,
      });
      return list.map((r) => {
        const joined = counts.find((c) => c.campId === r.id)?._count ?? 0;
        return subject(
          r,
          r.title,
          state(r.status) +
            ' · 在营 ' +
            joined +
            ' / ' +
            r.capacity +
            ' · 开营 ' +
            clock(r.startAt),
          joined >= r.capacity
            ? '核对剩余名额和候补名单，避免超额录取。'
            : '复核剩余 ' + (r.capacity - joined) + ' 个名额、开营安排与带班教师。',
        );
      });
    }
    case 'enrollment':
      return (
        await tx.campEnrollment.findMany({
          ...q,
          select: { id: true, campId: true, version: true, status: true, joinedAt: true },
        })
      ).map((r) =>
        subject(
          r,
          '入营记录 · ' + r.id.slice(-6),
          state(r.status) + ' · 加入 ' + clock(r.joinedAt),
          r.status === 'ENROLLED' ? '核对班级归属及入营资料。' : '按历史状态复核入营资格和名额。',
        ),
      );
    case 'homework':
      return (
        await tx.homework.findMany({
          ...q,
          select: {
            id: true,
            version: true,
            title: true,
            dueAt: true,
            status: true,
            requiresRecordingConsent: true,
          },
        })
      ).map((r) =>
        subject(
          r,
          r.title,
          state(r.status) +
            ' · 截止 ' +
            clock(r.dueAt) +
            (r.requiresRecordingConsent ? ' · 需要录制同意' : ''),
          (r.requiresRecordingConsent ? '检查录制同意范围。' : '') +
            '核对提交方式、截止时间和评价标准。',
        ),
      );
    case 'review':
      return (
        await tx.homeworkSubmission.findMany({
          ...q,
          select: {
            id: true,
            version: true,
            updatedAt: true,
            status: true,
            attempt: true,
            submittedAt: true,
          },
        })
      ).map((r) =>
        subject(
          r,
          '作业记录 · ' + r.id.slice(-6),
          state(r.status) + ' · 第 ' + r.attempt + ' 次提交 · ' + clock(r.submittedAt),
          r.attempt > 1
            ? '对照上次反馈检查改进情况，给出下一步练习建议。'
            : '先查看作业原件，再核对要求和反馈内容。',
        ),
      );
    case 'live':
      return (
        await tx.liveSession.findMany({
          ...q,
          select: {
            id: true,
            title: true,
            version: true,
            status: true,
            startAt: true,
            endAt: true,
            scopeType: true,
          },
        })
      ).map((r) =>
        subject(
          r,
          r.title,
          state(r.status) + ' · ' + clock(r.startAt) + ' 至 ' + clock(r.endAt),
          r.status === 'ENDED'
            ? '核对出勤、提问和回放可用性。'
            : '检查教师排期、上课范围和开播准备。',
        ),
      );
    case 'attendance':
      return (
        await tx.liveAttendance.findMany({
          ...q,
          select: {
            id: true,
            sessionId: true,
            version: true,
            checkedIn: true,
            presentSeconds: true,
            joinedAt: true,
          },
        })
      ).map((r) =>
        subject(
          r,
          '出勤 · ' + r.id.slice(-6),
          (r.checkedIn ? '已签到' : '未签到') +
            ' · 在场 ' +
            r.presentSeconds +
            ' 秒 · 加入 ' +
            clock(r.joinedAt),
          r.checkedIn
            ? '核对实际在场时长与本节要求。'
            : '核对进出记录和签到时间，交由带班教师确认。',
        ),
      );
  }
}
