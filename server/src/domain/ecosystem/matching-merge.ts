import { BizException } from '../../common/errors/biz.exception';
import { GraphTx } from './graph-access';
import { advanceModerationDependents, advanceOpenTaskVersions } from './task-versions';

/** Preserve private matching records when an administrator merges duplicate entities. */
export async function mergeMatchingParty(
  tx: GraphTx,
  type: string,
  source: string,
  target: string,
) {
  if (!['TEAM', 'SCHOOL', 'PERSON', 'ORG'].includes(type)) return;
  if (
    (type === 'ORG' && (await tx.matchingPayoutAccount.count({ where: { orgId: source } }))) ||
    (await tx.matchingDeal.count({
      where: {
        mode: 'PLATFORM_PAY',
        OR: [
          { buyerType: type, buyerId: source },
          { providerType: type, providerId: source },
        ],
      },
    }))
  )
    throw new BizException('INVALID_STATE_TRANSITION', 409, {
      reason: 'FINANCIAL_PARTY_MERGE_REQUIRES_RECONCILIATION',
    });
  if (type === 'TEAM' || type === 'SCHOOL')
    await tx.liveSession.updateMany({
      where: { scopeType: type, scopeId: source },
      data: { scopeId: target, version: { increment: 1 } },
    });
  if (type === 'TEAM') {
    await tx.participationCard.updateMany({
      where: { teamId: source },
      data: { teamId: target, version: { increment: 1 } },
    });
    const pending = await tx.resultsInquiry.findMany({
      where: { teamId: source, status: { in: ['SUBMITTED', 'ACCEPTED'] } },
      select: { id: true },
    });
    await advanceOpenTaskVersions(
      tx,
      'INQUIRY',
      'RESULTS_INQUIRY',
      pending.map((i) => i.id),
    );
    await tx.resultsInquiry.updateMany({
      where: { teamId: source },
      data: { teamId: target, version: { increment: 1 } },
    });
    const rows = await tx.seasonChecklist.findMany({
      where: { teamId: source },
      select: { eventId: true },
    });
    if (
      await tx.seasonChecklist.count({
        where: { teamId: target, eventId: { in: rows.map((r) => r.eventId) } },
      })
    )
      throw new BizException('INVALID_STATE_TRANSITION', 409, {
        reason: 'SEASON_CHECKLIST_CONFLICT',
      });
    await tx.seasonChecklist.updateMany({ where: { teamId: source }, data: { teamId: target } });
  }
  if (type === 'ORG' || type === 'PERSON') {
    const requests = (
      await tx.matchingQuote.findMany({
        where: { providerType: type, providerId: source },
        select: { requestId: true },
      })
    ).map((q) => q.requestId);
    if (
      await tx.matchingQuote.count({
        where: { providerType: type, providerId: target, requestId: { in: requests } },
      })
    )
      throw new BizException('INVALID_STATE_TRANSITION', 409, {
        reason: 'MATCHING_QUOTES_CONFLICT',
      });
    if (
      await tx.matchingDeal.count({
        where: {
          buyerType: type,
          providerType: type,
          status: { in: ['AWARDED', 'DELIVERED', 'PAID', 'DISPUTED'] },
          OR: [
            { buyerId: source, providerId: target },
            { buyerId: target, providerId: source },
          ],
        },
      })
    )
      throw new BizException('INVALID_STATE_TRANSITION', 409, {
        reason: 'MATCHING_PARTIES_CONFLICT',
      });
    await tx.matchingQuote.updateMany({
      where: { providerType: type, providerId: source },
      data: { providerId: target, version: { increment: 1 } },
    });
    await tx.matchingDeal.updateMany({
      where: { providerType: type, providerId: source },
      data: { providerId: target, version: { increment: 1 } },
    });
    await tx.dealReview.updateMany({
      where: { providerType: type, providerId: source },
      data: { providerId: target },
    });
  }
  await tx.matchingRequest.updateMany({
    where: { buyerType: type, buyerId: source },
    data: { buyerId: target, version: { increment: 1 } },
  });
  await tx.matchingDeal.updateMany({
    where: { buyerType: type, buyerId: source },
    data: { buyerId: target, version: { increment: 1 } },
  });
  if (type === 'ORG') {
    for (const r of await tx.matchingRequest.findMany({ where: { audience: 'SELECTED' } })) {
      const ids = r.selectedOrgIds as string[];
      if (ids.includes(source))
        await tx.matchingRequest.update({
          where: { id: r.id },
          data: {
            selectedOrgIds: [...new Set(ids.map((id) => (id === source ? target : id)))],
            version: { increment: 1 },
          },
        });
    }
  }
  if (['TEAM', 'ORG'].includes(type)) {
    const rows = await tx.opportunity.findMany({
      where: { posterType: type, posterId: source },
      select: { id: true, version: true },
    });
    if (!rows.length) return;
    const versions = new Map(rows.map((row) => [row.id, row.version]));
    const reviews = await tx.moderationCase.findMany({
      where: { targetType: 'OPPORTUNITY', targetId: { in: [...versions.keys()] }, status: 'OPEN' },
      select: { id: true, targetId: true, targetVersion: true },
    });
    await advanceModerationDependents(
      tx,
      reviews.filter((c) => c.targetVersion === versions.get(c.targetId)).map((c) => c.id),
    );
    for (const old of rows) {
      const row = await tx.opportunity.update({
        where: { id: old.id },
        data: { posterId: target, version: { increment: 1 } },
      });
      await tx.moderationCase.updateMany({
        where: {
          targetType: 'OPPORTUNITY',
          targetId: row.id,
          status: 'OPEN',
          targetVersion: old.version,
        },
        data: { targetVersion: row.version, version: { increment: 1 } },
      });
    }
  }
}
