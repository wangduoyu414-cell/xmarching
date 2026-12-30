import { Prisma } from '../../generated/prisma/client';
export async function releaseLearningSeats(tx: Prisma.TransactionClient, userId: string) {
  const learningSeats = await tx.groupSeat.findMany({
    where: { userId: userId },
    orderBy: { groupId: 'asc' },
  });
  for (const seat of learningSeats)
    await tx.groupActivation.updateMany({
      where: { id: seat.groupId, usedSeats: { gt: 0 } },
      data: { usedSeats: { decrement: 1 } },
    });
  await tx.groupSeat.deleteMany({ where: { userId: userId } });
  await tx.entitlement.updateMany({
    where: { userId: userId },
    data: { status: 'REVOKED' },
  });
  await tx.campEnrollment.updateMany({
    where: { userId: userId, status: 'ENROLLED' },
    data: { status: 'CANCELLED', version: { increment: 1 } },
  });
  await tx.camp.updateMany({
    where: { headTeacherId: userId, status: 'OPEN' },
    data: { status: 'CLOSED', version: { increment: 1 } },
  });
  await tx.homeworkSubmission.updateMany({
    where: { userId: userId },
    data: { retainUntil: new Date(), note: null, feedback: null },
  });
}
export async function withdrawCloudRecordings(tx: Prisma.TransactionClient, userId: string) {
  const cloudTracks = await tx.cloudBandTrack.findMany({
    where: { userId: userId },
    select: { challengeId: true },
  });
  await tx.cloudBandTrack.updateMany({
    where: { userId: userId },
    data: { status: 'WITHDRAWN', note: '', version: { increment: 1 } },
  });
  await tx.cloudBandMix.updateMany({
    where: {
      OR: [
        { challengeId: { in: cloudTracks.map((t) => t.challengeId) } },
        { createdBy: userId, creatorType: 'user' },
      ],
      status: { in: ['QUEUED', 'RUNNING', 'READY'] },
    },
    data: { status: 'CANCELLED', errorCode: 'ACCOUNT_DELETED', version: { increment: 1 } },
  });
}
export async function withdrawLiveParticipation(tx: Prisma.TransactionClient, userId: string) {
  await tx.liveAttendance.deleteMany({ where: { userId: userId } });
  await tx.liveMessage.updateMany({
    where: { userId: userId },
    data: {
      userId: null,
      text: '内容已删除',
      status: 'REJECTED',
      safety: {},
      version: { increment: 1 },
    },
  });
  await tx.liveSession.updateMany({
    where: { hostUserId: userId, status: { in: ['SCHEDULED', 'LIVE'] } },
    data: { status: 'CANCELLED', endedAt: new Date(), version: { increment: 1 } },
  });
  const assisting = await tx.liveSession.findMany({
    where: { assistantIds: { array_contains: userId } },
    select: { id: true, assistantIds: true },
  });
  for (const live of assisting)
    await tx.liveSession.update({
      where: { id: live.id },
      data: {
        assistantIds: (live.assistantIds as string[]).filter((id) => id !== userId),
        version: { increment: 1 },
      },
    });
}
export async function closeAccountHomework(tx: Prisma.TransactionClient, userId: string) {
  await tx.homework.updateMany({
    where: { createdBy: userId, creatorType: 'user' },
    data: { status: 'CLOSED', version: { increment: 1 } },
  });
}
