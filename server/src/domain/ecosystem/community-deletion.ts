import { Prisma } from '../../generated/prisma/client';

/** Runs inside the existing account deletion transaction, before comments/files are erased. */
export async function deleteCommunityAccount(tx: Prisma.TransactionClient, userId: string) {
  const cases = await tx.moderationCase.findMany({
    where: { authorUserId: userId },
    select: { id: true },
  });
  const appeals = await tx.communityAppeal.findMany({
    where: { userId },
    select: { id: true },
  });
  if (cases.length || appeals.length)
    await tx.opsTask.updateMany({
      where: {
        source: 'MODERATION',
        status: 'OPEN',
        OR: [
          { refType: 'MODERATION_CASE', refId: { in: cases.map((c) => c.id) } },
          { refType: 'COMMUNITY_APPEAL', refId: { in: appeals.map((a) => a.id) } },
        ],
      },
      data: { status: 'DONE', closedAt: new Date(), version: { increment: 1 } },
    });
  await tx.electionPeerReview.updateMany({
    where: { reviewerId: userId },
    data: { reviewerId: null, comment: '已注销用户', version: { increment: 1 } },
  });
  await tx.electionNomination.updateMany({
    where: { nominatorId: userId },
    data: { nominatorId: null, reason: '已注销用户', version: { increment: 1 } },
  });
  await tx.clinicSubmission.updateMany({
    where: { submittedBy: userId },
    data: {
      questions: '已注销用户',
      anchors: [],
      aiDraft: Prisma.DbNull,
      status: 'DECLINED',
      visibility: 'EXPERTS',
      publishedAt: null,
      version: { increment: 1 },
    },
  });
  const posts = await tx.communityPost.findMany({
    where: { authorUserId: userId },
    select: { id: true, acceptedAnswerId: true },
  });
  const ids = posts.map((p) => p.id);
  const comments = await tx.comment.findMany({
    where: { authorUserId: userId },
    select: { id: true },
  });
  const reactions = await tx.reaction.findMany({
    where: {
      OR: [
        { userId },
        { targetType: 'POST', targetId: { in: ids } },
        { targetType: 'COMMENT', targetId: { in: comments.map((c) => c.id) } },
      ],
    },
  });
  const awards = [
    ...ids,
    ...posts.flatMap((p) => (p.acceptedAnswerId ? [p.acceptedAnswerId] : [])),
  ];
  await tx.contributionLedger.deleteMany({
    where: {
      OR: [
        { userId },
        { refType: 'REACTION', refId: { in: reactions.map((r) => r.id) } },
        { kind: 'ANSWER_ACCEPTED', refType: 'POST', refId: { in: awards } },
      ],
    },
  });
  await tx.learningCredit.deleteMany({
    where: { OR: [{ userId }, { source: 'ANSWER', refId: { in: awards } }] },
  });
  await tx.reaction.deleteMany({ where: { id: { in: reactions.map((r) => r.id) } } });
  for (const id of new Set(
    reactions.filter((r) => r.targetType === 'POST').map((r) => r.targetId),
  )) {
    const expert = await tx.reaction.findFirst({
      where: { targetType: 'POST', targetId: id, kind: 'EXPERT_ENDORSE' },
      orderBy: { id: 'asc' },
    });
    await tx.communityPost.updateMany({
      where: { id },
      data: {
        usefulCount: await tx.reaction.count({
          where: { targetType: 'POST', targetId: id, kind: 'USEFUL' },
        }),
        expertCheckedBy: expert?.userId ?? null,
        expertCheckedAt: expert?.createdAt ?? null,
      },
    });
  }
  await tx.communityPost.updateMany({
    where: { acceptedAnswerId: { in: ids } },
    data: { acceptedAnswerId: null, version: { increment: 1 } },
  });
  await tx.communityPost.updateMany({
    where: { authorUserId: userId },
    data: {
      status: 'REMOVED',
      title: null,
      body: '已注销用户',
      structured: {},
      fileIds: [],
      personaSnapshot: {
        userId,
        persona: 'ENTHUSIAST',
        verificationStatus: 'REVOKED',
        displayName: '已注销用户',
        scopeRoles: [],
        capturedAt: new Date().toISOString(),
      },
      acceptedAnswerId: null,
      version: { increment: 1 },
    },
  });
  await tx.entityTag.deleteMany({ where: { contentType: 'POST', contentId: { in: ids } } });
  await tx.moderationCase.updateMany({
    where: { authorUserId: userId },
    data: {
      authorUserId: null,
      original: '已注销用户',
      reason: 'ACCOUNT_DELETED',
      status: 'SUPERSEDED',
      version: { increment: 1 },
    },
  });
  await tx.communityAppeal.updateMany({
    where: { userId },
    data: {
      text: '已注销用户',
      evidenceFileIds: [],
      status: 'CANCELLED',
      version: { increment: 1 },
    },
  });
  await tx.communityReport.updateMany({
    where: { reporterUserId: userId },
    data: { detail: null, qualified: false, version: { increment: 1 } },
  });
  await tx.communityDigest.deleteMany({ where: { userId } });
  await tx.spaceMember.deleteMany({ where: { userId } });
  await tx.trustLevel.deleteMany({ where: { userId } });
}
