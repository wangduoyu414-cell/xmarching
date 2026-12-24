import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { Prisma } from '../../generated/prisma/client';
import { OAuthPlatforms } from '../../infra/oauth-platforms';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { Jobs } from '../../jobs/jobs';
import { marketDeletionBlockers, deleteMarketAccount } from '../ecosystem/market-deletion';
import { deleteCommunityAccount } from '../ecosystem/community-deletion';
import { pendingObjectKey } from '../files/files';
import { Notifications } from '../notifications/notifications';
import { AuthPolicy, Settings } from '../site/settings';
import { revokeAppleGrant } from './oauth-identity';
import { UserAuth } from './user-auth';
import { DeleteAccountDto } from './user.dto';
import { Verification } from './verification';
@Injectable()
export class AccountDeletion implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly users: UserAuth,
    private readonly codes: Verification,
    private readonly settings: Settings,
    private readonly notifications: Notifications,
    private readonly providers: Providers,
    private readonly jobs: Jobs,
    private readonly oauthPlatforms: OAuthPlatforms,
  ) {
    this.jobs.register('auth.completeDeletion', () => this.completeDue());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('auth.completeDeletion', 3600000);
  }
  async blockers(id: string, tx: Prisma.TransactionClient = this.db.client) {
    const [orders, registrations, learning] = await Promise.all([
      tx.order.findMany({
        where: {
          userId: id,
          status: { in: ['PENDING_CONFIRM', 'AWAITING_PAYMENT', 'PAID', 'SHIPPED'] },
        },
        select: { orderNo: true, status: true },
      }),
      tx.registration.findMany({
        where: { userId: id, status: { in: ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED'] } },
        select: { no: true, status: true, targetId: true, targetType: true },
      }),
      tx.learnOrder.findMany({
        where: { userId: id, status: 'AWAITING_PAYMENT' },
        select: { id: true, status: true },
      }),
    ]);
    const result = orders.map((o) => ({
      type: 'ORDER',
      refNo: o.orderNo,
      status: String(o.status),
    }));
    for (const r of registrations) {
      const end =
        r.status === 'CONFIRMED'
          ? r.targetType === 'EVENT'
            ? await tx.event.findUnique({ where: { id: r.targetId }, select: { endAt: true } })
            : null
          : null;
      if (r.status !== 'CONFIRMED' || !end || end.endAt > new Date())
        result.push({ type: 'REGISTRATION', refNo: r.no, status: r.status });
    }
    for (const order of learning)
      result.push({ type: 'LEARN_ORDER', refNo: order.id, status: order.status });
    result.push(...(await marketDeletionBlockers(tx, id)));
    return result;
  }
  async state(id: string) {
    const pending = await this.db.client.accountDeletion.findFirst({
      where: { userId: id, status: 'PENDING' },
      orderBy: { requestedAt: 'desc' },
    });
    return {
      status: pending ? 'PENDING' : 'NONE',
      scheduledAt: pending?.scheduledAt ?? null,
      blockers: await this.blockers(id),
    };
  }
  async request(id: string, input: DeleteAccountDto, sessionId: string) {
    const user = await this.users.user(id),
      t = this.codes.own(user, input.channel);
    await this.codes.consume(t, 'DELETE_ACCOUNT', input.code);
    const policy = await this.settings.get<AuthPolicy>('auth.policy');
    const scheduledAt = new Date(Date.now() + policy.deletionCoolingOffDays * 86400000);
    await this.db.client.$transaction(
      async (tx) => {
        const current = await this.users.lockUser(tx, id, true, sessionId);
        if (current.status !== 'ACTIVE') throw new BizException('ACCOUNT_DELETION_PENDING');
        if (this.codes.own(current, input.channel).value !== t.value)
          throw new BizException('VERIFY_CODE_INVALID');
        const blockers = await this.blockers(id, tx);
        if (blockers.length) throw new BizException('ACCOUNT_DELETION_BLOCKED', 422, blockers);
        await tx.accountDeletion.create({
          data: {
            id: ulid(),
            userId: id,
            status: 'PENDING',
            reason: input.reason,
            requestedAt: new Date(),
            scheduledAt,
          },
        });
        await tx.user.update({ where: { id }, data: { status: 'DELETION_PENDING' } });
        await this.users.revoke(tx, id, 'DELETION_PENDING');
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.notifications.user('ACCOUNT_DELETION_SCHEDULED', user, {
      scheduledAt: scheduledAt.toISOString(),
    });
    return { scheduledAt };
  }
  async cancel(id: string, sessionId: string) {
    const user = await this.db.client.$transaction(
      async (tx) => {
        const user = await this.users.lockUser(tx, id, false, sessionId),
          pending = await tx.accountDeletion.findFirst({
            where: { userId: id, status: 'PENDING' },
          });
        if (!pending || pending.scheduledAt <= new Date())
          throw new BizException('INVALID_STATE_TRANSITION');
        await tx.accountDeletion.update({
          where: { id: pending.id },
          data: { status: 'CANCELLED', cancelledAt: new Date() },
        });
        await tx.user.update({ where: { id }, data: { status: 'ACTIVE' } });
        return user;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.notifications.user('ACCOUNT_DELETION_CANCELLED', user);
  }
  async completeDue() {
    const due = await this.db.client.accountDeletion.findMany({
      where: { status: 'PENDING', scheduledAt: { lte: new Date() } },
      orderBy: { scheduledAt: 'asc' },
      take: 100,
    });
    for (const d of due) {
      const result = await this.db.client.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM users WHERE id=${d.userId} FOR UPDATE`;
          const current = await tx.accountDeletion.findUniqueOrThrow({ where: { id: d.id } });
          if (current.status !== 'PENDING' || current.scheduledAt > new Date()) return null;
          const user = await this.users.user(d.userId, tx);
          if ((await this.blockers(user.id, tx)).length) {
            const scheduledAt = new Date(Date.now() + 86400000);
            await tx.accountDeletion.update({ where: { id: d.id }, data: { scheduledAt } });
            return { user, postponed: true, scheduledAt };
          }
          const apple = await tx.userIdentity.findMany({
            where: { userId: user.id, provider: 'APPLE' },
          });
          await this.oauthPlatforms.revokeAppleMany(apple.map((row) => row.tokenCipher));
          for (const row of apple)
            if (row.tokenCipher)
              await revokeAppleGrant(tx, row.openId, Math.floor(Date.now() / 1000));
          // Persist encrypted delivery in this transaction before removing contact data.
          await this.notifications.user('ACCOUNT_DELETION_COMPLETED', user, {}, tx);
          await tx.user.update({
            where: { id: user.id },
            data: {
              status: 'DELETED',
              username: null,
              guardianPhoneVerifiedAt: null,
              nickname: 'deleted_' + user.id.slice(-6),
              realName: null,
              phoneCountryCode: null,
              phone: null,
              phoneVerifiedAt: null,
              verifiedPhoneKey: null,
              email: null,
              emailVerifiedAt: null,
              verifiedEmailKey: null,
              birthDate: null,
              occupation: null,
              country: null,
              region: null,
              avatarFileId: null,
              passwordHash: null,
              guardianName: null,
              guardianPhone: null,
              guardianConsentAt: null,
              lastLoginIp: null,
              registeredIp: '',
              disabledReason: null,
            },
          });
          await tx.rehearsalSeat.deleteMany({ where: { userId: user.id } });
          await tx.teamRehearsal.updateMany({
            where: { createdBy: user.id },
            data: { createdBy: null },
          });
          await tx.userSession.deleteMany({ where: { userId: user.id } });
          const wechat = await tx.userIdentity.findMany({
            where: { userId: user.id, provider: 'WECHAT_MP', verifiedAppId: { not: null } },
          });
          for (const identity of wechat) {
            const where = {
              appId: identity.verifiedAppId!,
              openIdHash: sha256(identity.verifiedAppId + ':' + identity.openId),
            };
            await tx.wechatSubscription.deleteMany({ where });
            await tx.wechatNoticeEvent.deleteMany({ where });
          }
          await tx.userIdentity.deleteMany({ where: { userId: user.id } });
          await tx.userAddress.deleteMany({ where: { userId: user.id } });
          const favorites = await tx.favorite.findMany({
            where: { userId: user.id, targetType: 'WORK' },
            orderBy: { targetId: 'asc' },
          });
          for (const favorite of favorites)
            await tx.$executeRaw`UPDATE works SET favorite_count=GREATEST(0,favorite_count-1) WHERE id=${favorite.targetId}`;
          await tx.favorite.deleteMany({ where: { userId: user.id } });
          await tx.follow.deleteMany({ where: { userId: user.id } });
          await tx.verifyCode.updateMany({
            where: { issuedTo: user.id, revokedAt: null },
            data: {
              issuedTo: null,
              revokedAt: new Date(),
              reason: 'Account deleted',
              version: { increment: 1 },
            },
          });
          const shares = await tx.shareCard.findMany({
            where: { createdBy: user.id, creatorType: 'USER' },
          });
          await tx.marketingSource.updateMany({
            where: { code: { in: shares.map((s) => s.sourceCode) } },
            data: { enabled: false },
          });
          await tx.wechatNotice.deleteMany({ where: { userId: user.id } });
          await tx.notification.deleteMany({ where: { userId: user.id } });
          await tx.activityEvent.deleteMany({ where: { userId: user.id } });
          const children = await tx.guardianBinding.findMany({
            where: { guardianUserId: user.id },
            select: { childUserId: true },
          });
          await tx.guardianInvitation.deleteMany({ where: { issuerUserId: user.id } });
          await tx.guardianRequest.deleteMany({
            where: { OR: [{ childUserId: user.id }, { guardianUserId: user.id }] },
          });
          await tx.guardianBinding.deleteMany({
            where: { OR: [{ childUserId: user.id }, { guardianUserId: user.id }] },
          });
          for (const child of children) {
            await tx.$queryRaw`SELECT id FROM users WHERE id=${child.childUserId} FOR UPDATE`;
            const [consent] = await tx.$queryRaw<{ consentAt: Date | null }[]>`
              SELECT MAX(r.decided_at) AS consentAt FROM guardian_requests r
              JOIN guardian_bindings b ON b.id=r.binding_id AND b.status='APPROVED'
              JOIN users parent ON parent.id=b.guardian_user_id
              WHERE r.child_user_id=${child.childUserId} AND r.kind='ONBOARDING'
                AND r.status='APPROVED' AND parent.status='ACTIVE'`;
            await tx.user.update({
              where: { id: child.childUserId },
              data: { guardianConsentAt: consent?.consentAt ?? null },
            });
          }
          await tx.schoolAffiliation.deleteMany({ where: { userId: user.id } });
          await tx.schoolRequest.updateMany({
            where: { requestedBy: user.id },
            data: { note: null },
          });
          await tx.schoolRequest.updateMany({
            where: { requestedBy: user.id, status: 'PENDING' },
            data: {
              status: 'REJECTED',
              reviewReason: 'ACCOUNT_DELETED',
              version: { increment: 1 },
            },
          });
          await tx.teamInvite.updateMany({
            where: { createdBy: user.id, creatorType: 'user' },
            data: { status: 'REVOKED', version: { increment: 1 } },
          });
          await tx.teamInviteUse.deleteMany({ where: { userId: user.id } });
          await tx.claim.updateMany({
            where: { claimantId: user.id },
            data: {
              status: 'WITHDRAWN',
              activeSubjectKey: null,
              evidenceFileIds: [],
              evidenceTextCipher: null,
              reason: 'ACCOUNT_DELETED',
              version: { increment: 1 },
            },
          });
          await tx.verification.updateMany({
            where: { applicantId: user.id },
            data: {
              status: 'REVOKED',
              evidenceFileIds: [],
              evidenceTextCipher: null,
              rejectReason: 'ACCOUNT_DELETED',
              version: { increment: 1 },
            },
          });
          const learningSeats = await tx.groupSeat.findMany({
            where: { userId: user.id },
            orderBy: { groupId: 'asc' },
          });
          for (const seat of learningSeats)
            await tx.groupActivation.updateMany({
              where: { id: seat.groupId, usedSeats: { gt: 0 } },
              data: { usedSeats: { decrement: 1 } },
            });
          await tx.groupSeat.deleteMany({ where: { userId: user.id } });
          await tx.entitlement.updateMany({
            where: { userId: user.id },
            data: { status: 'REVOKED' },
          });
          await tx.campEnrollment.updateMany({
            where: { userId: user.id, status: 'ENROLLED' },
            data: { status: 'CANCELLED', version: { increment: 1 } },
          });
          await tx.camp.updateMany({
            where: { headTeacherId: user.id, status: 'OPEN' },
            data: { status: 'CLOSED', version: { increment: 1 } },
          });
          await tx.homeworkSubmission.updateMany({
            where: { userId: user.id },
            data: { retainUntil: new Date(), note: null, feedback: null },
          });
          await deleteMarketAccount(tx, user.id);
          const cloudTracks = await tx.cloudBandTrack.findMany({
            where: { userId: user.id },
            select: { challengeId: true },
          });
          await tx.cloudBandTrack.updateMany({
            where: { userId: user.id },
            data: { status: 'WITHDRAWN', note: '', version: { increment: 1 } },
          });
          await tx.cloudBandMix.updateMany({
            where: {
              OR: [
                { challengeId: { in: cloudTracks.map((t) => t.challengeId) } },
                { createdBy: user.id, creatorType: 'user' },
              ],
              status: { in: ['QUEUED', 'RUNNING', 'READY'] },
            },
            data: { status: 'CANCELLED', errorCode: 'ACCOUNT_DELETED', version: { increment: 1 } },
          });
          await deleteCommunityAccount(tx, user.id);
          await tx.participationCard.deleteMany({ where: { userId: user.id } });
          await tx.alumniPreference.deleteMany({ where: { userId: user.id } });
          await tx.resumePrivacy.deleteMany({ where: { userId: user.id } });
          await tx.resumeCertificate.deleteMany({ where: { userId: user.id } });
          await tx.resumeExport.deleteMany({ where: { userId: user.id } });
          const inquiries = await tx.resultsInquiry.findMany({
            where: { submittedBy: user.id },
            select: { id: true },
          });
          await tx.resultsInquiry.updateMany({
            where: { submittedBy: user.id },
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
          const aiSessions = await tx.companionSession.findMany({
            where: { userId: user.id },
            select: { id: true },
          });
          const aiIds = aiSessions.map((s) => s.id);
          await tx.companionHandoff.deleteMany({ where: { sessionId: { in: aiIds } } });
          await tx.companionTurn.deleteMany({ where: { userId: user.id } });
          await tx.companionSession.deleteMany({ where: { id: { in: aiIds } } });
          await tx.companionHandoff.updateMany({
            where: { teacherUserId: user.id, status: 'ASSIGNED' },
            data: { teacherUserId: null, status: 'PENDING', version: { increment: 1 } },
          });
          await tx.imMessage.updateMany({
            where: { senderId: user.id },
            data: {
              text: '',
              fileId: null,
              status: 'RECALLED',
              safety: {},
              reason: 'ACCOUNT_DELETED',
              version: { increment: 1 },
            },
          });
          await tx.imConversation.updateMany({
            where: { OR: [{ userA: user.id }, { userB: user.id }] },
            data: { status: 'BLOCKED', version: { increment: 1 } },
          });
          await tx.imAccount.deleteMany({ where: { userId: user.id } });
          await tx.imReadState.deleteMany({ where: { userId: user.id } });
          await tx.commercialDelivery.deleteMany({ where: { userId: user.id } });
          await tx.commercialBrowse.deleteMany({ where: { userId: user.id } });
          await tx.imAccessLog.deleteMany({ where: { userId: user.id } });
          await tx.liveAttendance.deleteMany({ where: { userId: user.id } });
          await tx.liveMessage.updateMany({
            where: { userId: user.id },
            data: {
              userId: null,
              text: '内容已删除',
              status: 'REJECTED',
              safety: {},
              version: { increment: 1 },
            },
          });
          await tx.liveSession.updateMany({
            where: { hostUserId: user.id, status: { in: ['SCHEDULED', 'LIVE'] } },
            data: { status: 'CANCELLED', endedAt: new Date(), version: { increment: 1 } },
          });
          const assisting = await tx.liveSession.findMany({
            where: { assistantIds: { array_contains: user.id } },
            select: { id: true, assistantIds: true },
          });
          for (const live of assisting)
            await tx.liveSession.update({
              where: { id: live.id },
              data: {
                assistantIds: (live.assistantIds as string[]).filter((id) => id !== user.id),
                version: { increment: 1 },
              },
            });
          await tx.comment.deleteMany({ where: { authorUserId: user.id } });
          await tx.homework.updateMany({
            where: { createdBy: user.id, creatorType: 'user' },
            data: { status: 'CLOSED', version: { increment: 1 } },
          });
          await tx.assessment.deleteMany({ where: { userId: user.id } });
          await tx.assessmentConsent.deleteMany({ where: { userId: user.id } });
          await tx.checkIn.deleteMany({ where: { userId: user.id } });
          await tx.stampAward.deleteMany({ where: { userId: user.id } });
          const leaves = await tx.leaveRequest.findMany({
            where: { userId: user.id },
            select: { id: true },
          });
          await tx.opsTask.deleteMany({
            where: {
              source: 'SYSTEM',
              refType: 'LEAVE_REQUEST',
              refId: { in: leaves.map((r) => r.id) },
            },
          });
          await tx.leaveRequest.deleteMany({ where: { userId: user.id } });
          await tx.skillProgress.deleteMany({ where: { userId: user.id } });
          await tx.stageUnlock.deleteMany({ where: { userId: user.id } });
          const people = await tx.person.findMany({
            where: { userId: user.id },
            select: { id: true },
          });
          await tx.annualReview.deleteMany({
            where: {
              OR: [
                { subjectType: 'USER', subjectId: user.id },
                { subjectType: 'PERSON', subjectId: { in: people.map((person) => person.id) } },
              ],
            },
          });
          await tx.person.updateMany({
            where: { userId: user.id },
            data: {
              userId: null,
              displayName: '已注销用户',
              names: Prisma.DbNull,
              bio: Prisma.DbNull,
              avatarFileId: null,
              visibility: 'PRIVATE',
              status: 'HIDDEN',
              deletedAt: new Date(),
              version: { increment: 1 },
            },
          });
          await tx.orgMember.updateMany({
            where: { userId: user.id },
            data: { status: 'REVOKED', title: null, version: { increment: 1 } },
          });
          await tx.seasonChecklistItem.updateMany({
            where: { assigneeUserId: user.id },
            data: { assigneeUserId: null, remindedAt: null, version: { increment: 1 } },
          });
          await tx.teamMember.updateMany({
            where: { userId: user.id },
            data: { userId: null, status: 'LEFT', version: { increment: 1 } },
          });

          await tx.membership.updateMany({
            where: { userId: user.id, status: 'PENDING' },
            data: { status: 'WITHDRAWN' },
          });
          await tx.membership.updateMany({
            where: { userId: user.id, status: 'APPROVED' },
            data: { status: 'REVOKED', revokeReason: 'ACCOUNT_DELETED' },
          });
          await tx.membership.updateMany({
            where: { userId: user.id },
            data: {
              realName: null,
              idNumberCipher: null,
              idNumberHash: null,
              idNumberMasked: null,
              activeIdHash: null,
              activeKey: null,
              phone: null,
              phoneCountryCode: null,
              email: null,
              region: '',
              occupation: '',
              organizationName: null,
              remark: null,
            },
          });
          await tx.message.updateMany({
            where: { userId: user.id },
            data: { contactName: null, contactPhone: null, contactEmail: null },
          });
          await tx.accountDeletion.update({
            where: { id: d.id },
            data: { status: 'COMPLETED', completedAt: new Date(), reason: null },
          });
          await tx.file.updateMany({
            where: {
              ownerType: 'USER',
              ownerId: user.id,
              purpose: {
                in: [
                  'AVATAR',
                  'VERIFICATION_EVIDENCE',
                  'YEARBOOK_COVER',
                  'ASSESSMENT_AUDIO',
                  'CLOUD_BAND_MEDIA',
                  'PRACTICE_VIDEO',
                  'HOMEWORK_IMAGE',
                  'HOMEWORK_MEDIA',
                  'HOMEWORK_FEEDBACK',
                ],
              },
            },
            data: { status: 'DELETED' },
          });
          return { user, postponed: false, scheduledAt: current.scheduledAt };
        },
        { isolationLevel: 'ReadCommitted', timeout: 20000 },
      );
      if (result && !result.postponed)
        await this.jobs.revalidate(['works', 'home', 'teams', 'events', 'votes', 'rankings']);
      if (result?.postponed)
        await this.notifications.user('ACCOUNT_DELETION_SCHEDULED', result.user, {
          scheduledAt: result.scheduledAt.toISOString(),
        });
    }
    await this.jobs.recoverNotifications();
    // Deleted private files remain discoverable, so storage outages are retried.
    const avatars = await this.db.client.file.findMany({
      where: {
        purpose: {
          in: [
            'AVATAR',
            'VERIFICATION_EVIDENCE',
            'YEARBOOK_COVER',
            'ASSESSMENT_AUDIO',
            'CLOUD_BAND_MEDIA',
            'PRACTICE_VIDEO',
            'HOMEWORK_IMAGE',
            'HOMEWORK_MEDIA',
            'HOMEWORK_FEEDBACK',
          ],
        },
        ownerType: 'USER',
        status: 'DELETED',
      },
      take: 100,
    });
    for (const f of avatars) {
      await this.providers.storage.deleteObject(f.bucket, pendingObjectKey(f.objectKey));
      await this.providers.storage.deleteObject(f.bucket, f.objectKey);
      await this.db.client.file.deleteMany({ where: { id: f.id, status: 'DELETED' } });
    }
  }
}
