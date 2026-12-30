import { Prisma } from '../../generated/prisma/client';
export async function closeAccountInquiries(tx: Prisma.TransactionClient, userId: string) {
  const inquiries = await tx.resultsInquiry.findMany({
    where: { submittedBy: userId },
    select: { id: true },
  });
  await tx.resultsInquiry.updateMany({
    where: { submittedBy: userId },
    data: {
      item: '已注销用户的问询',
      question: '内容已随账号注销移除。',
      evidenceFileIds: [],
      answer: null,
      publicSummary: null,
      publishAnonymized: false,
      status: 'CLOSED',
      version: { increment: 1 },
    },
  });
  await tx.opsTask.updateMany({
    where: {
      source: 'INQUIRY',
      refType: 'RESULTS_INQUIRY',
      refId: { in: inquiries.map((r) => r.id) },
      status: 'OPEN',
    },
    data: { status: 'DONE', closedAt: new Date(), version: { increment: 1 } },
  });
}
