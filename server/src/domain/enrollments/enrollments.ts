import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Env } from '../../config/env';
import { Audit, AuditActor } from '../../common/audit';
import { Article, Enrollment, Prisma, StatusLogActorType } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { encrypt } from '../../common/crypto';
import { nextNumber } from '../../common/concurrency';
import { HttpRequest } from '../../common/http';
import { resolveText } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { RateLimit } from '../../common/redis-tools';
import { lockAccount } from '../auth/account-state';
import { Consents } from '../auth/consents';
import { Verification } from '../auth/verification';
import { ActivityInputDto } from '../content/article.dto';
import { CustomerServices } from '../content/customer-services';
import { TranslationStore } from '../content/translation-store';
import { Notifications } from '../notifications/notifications';
import { RegistrationConfig } from '../registrations/registrations';
import { Settings } from '../site/settings';
import {
  AdminEnrollmentQueryDto,
  EnrollmentInputDto,
  EnrollmentTransitionDto,
  MyEnrollmentQueryDto,
} from './enrollment.dto';

const ACTIVE = ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED'] as const;
interface StoredParticipant {
  name: string;
  birthDate: string | null;
  gender: string | null;
  idType: string | null;
  idCipher: string | null;
  idMasked: string | null;
}
interface StoredQuote {
  unitPriceBase: number;
  quantity: number;
  finalBase: number;
  currency: string;
}
const mask = (value: string) =>
  value.length <= 4 ? '*'.repeat(value.length) : value.slice(0, 2) + '****' + value.slice(-2);
type Actor = { type: StatusLogActorType; id: string | null; audit?: AuditActor };
type EnrollmentAction = 'SUBMIT' | EnrollmentTransitionDto['action'];

// Historical log remarks can contain private payment notes, even for cancellations.
function publicReason(row: Enrollment, action: string) {
  if (action === 'REJECT') return row.rejectReason;
  if (action === 'CANCEL') return row.cancelReason;
  return null;
}

/**
 * 培训与研学的在线报名。名额按人数计，报名人可以给多位学员一起报名；
 * 研学出行可要求逐人登记出生日期与证件（证件号加密保存）。缴费走线下，由运营登记收款。
 */
@Injectable()
export class Enrollments {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly settings: Settings,
    private readonly consents: Consents,
    private readonly codes: Verification,
    private readonly cs: CustomerServices,
    private readonly notifications: Notifications,
    private readonly changes: TranslationStore,
    private readonly audit: Audit,
    private readonly rate: RateLimit,
  ) {}
  private activityOf(article: Article) {
    return article.activity as unknown as ActivityInputDto | null;
  }
  async view(row: Enrollment, lang: string, admin = false) {
    const [article, locales, logs, config, customerServices] = await Promise.all([
      this.db.client.article.findUniqueOrThrow({ where: { id: row.articleId } }),
      this.db.client.locale.findMany(),
      this.db.client.statusLog.findMany({
        where: { entityType: 'ENROLLMENT', entityId: row.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.settings.get<RegistrationConfig>('registration.config'),
      this.cs.list('TRAINING', lang),
    ]);
    const category = await this.db.client.articleCategory.findUnique({
      where: { code: article.categoryCode },
    });
    const activity = this.activityOf(article),
      quote = row.quote as unknown as StoredQuote;
    const value = {
      no: row.no,
      status: row.status,
      activity: {
        id: article.id,
        slug: article.slug,
        title: resolveText(article.title, lang, locales).value,
        category: resolveText(category?.name, lang, locales).value,
        startAt: activity?.startAt ?? null,
        endAt: activity?.endAt ?? null,
        timezone: activity?.timezone ?? null,
        location: resolveText(activity?.location, lang, locales).value,
      },
      contactName: row.contactName,
      contactPhone: { countryCode: row.contactPhoneCountry, number: row.contactPhone },
      contactEmail: row.contactEmail,
      organization: row.organization,
      participantCount: row.participantCount,
      participants: (row.participants as unknown as StoredParticipant[]).map((p) => ({
        name: p.name,
        birthDate: p.birthDate,
        gender: p.gender,
        idType: p.idType,
        idNumberMasked: p.idMasked,
      })),
      remark: row.remark,
      quote: {
        unitPriceBase: quote.unitPriceBase,
        quantity: quote.quantity,
        finalBase: quote.finalBase,
        display: { amount: quote.finalBase, currency: quote.currency },
      },
      paymentInstructions:
        row.status === 'AWAITING_PAYMENT'
          ? resolveText(config.paymentInstructions, lang, locales).value
          : null,
      rejectReason: row.rejectReason,
      cancelReason: row.cancelReason,
      submittedAt: row.submittedAt,
      approvedAt: row.approvedAt,
      paidAt: row.paidAt,
      timeline: logs.map((l) => ({
        status: l.toStatus,
        action: l.action,
        at: l.createdAt,
        remark: admin ? l.remark : publicReason(row, l.action),
      })),
      customerServices,
    };
    if (!admin) return value;
    const user = await this.db.client.user.findUniqueOrThrow({
      where: { id: row.userId },
      select: { id: true, nickname: true },
    });
    return {
      ...value,
      id: row.id,
      user,
      adminRemark: row.adminRemark,
      paymentMethod: row.paymentMethod,
      paymentRemark: row.paymentRemark,
    };
  }
  private async log(
    tx: Prisma.TransactionClient,
    row: Enrollment,
    from: string | null,
    action: EnrollmentAction,
    actor: Actor,
  ) {
    await tx.statusLog.create({
      data: {
        id: ulid(),
        entityType: 'ENROLLMENT',
        entityId: row.id,
        fromStatus: from,
        toStatus: row.status,
        action,
        actorType: actor.type,
        actorId: actor.id,
        remark: publicReason(row, action),
      },
    });
  }
  private async notify(
    tx: Prisma.TransactionClient,
    row: Enrollment,
    key: string,
    action: EnrollmentAction,
  ) {
    const [user, article, locales, config] = await Promise.all([
      tx.user.findUniqueOrThrow({ where: { id: row.userId } }),
      tx.article.findUniqueOrThrow({ where: { id: row.articleId } }),
      tx.locale.findMany(),
      this.settings.get<RegistrationConfig>('registration.config', tx),
    ]);
    const quote = row.quote as unknown as StoredQuote;
    const contacts = await this.cs.list('TRAINING', user.locale, tx);
    const params = {
      no: row.no,
      activityName: resolveText(article.title, user.locale, locales).value,
      contactName: row.contactName,
      count: String(row.participantCount),
      amount: new Intl.NumberFormat(user.locale, {
        style: 'currency',
        currency: quote.currency,
      }).format(quote.finalBase / 100),
      paymentInstructions: resolveText(config.paymentInstructions, user.locale, locales).value,
      contacts: contacts
        .map((c) => [c.name, c.phone, c.email, c.wechatId].filter(Boolean).join(' · '))
        .join('; '),
      reason: publicReason(row, action) ?? '',
      link: '/me/registrations?tab=activities',
    };
    await this.notifications.user(key, user, params, tx);
    if (action === 'SUBMIT')
      for (const email of config.adminNotifyEmails)
        await this.notifications.send(
          'ADMIN_NEW_ENROLLMENT',
          'EMAIL',
          email,
          'zh-CN',
          params,
          undefined,
          undefined,
          tx,
        );
  }
  private async changed(articleId: string) {
    const article = await this.db.client.article.findUnique({ where: { id: articleId } });
    if (article) await this.changes.changed('ARTICLE', article);
  }
  /** Seats taken by active sign-ups, counted in people. */
  private async taken(tx: Prisma.TransactionClient, articleId: string, exceptId?: string) {
    const sum = await tx.enrollment.aggregate({
      where: {
        articleId,
        status: { in: [...ACTIVE] },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      _sum: { participantCount: true },
    });
    return sum._sum.participantCount ?? 0;
  }
  async create(input: EnrollmentInputDto, req: HttpRequest, lang: string) {
    const p = req.principal!;
    await this.rate.submission('enrollment', p.id);
    await this.codes.target('SMS', input.contactPhone);
    const row = await this.db.client.$transaction(
      async (tx) => {
        await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
        if ((await this.consents.pending(p.id, lang, tx)).length)
          throw new BizException('CONSENT_REQUIRED');
        await tx.$queryRaw`SELECT id FROM articles WHERE id=${input.articleId} FOR UPDATE`;
        const article = await tx.article.findFirst({
          where: {
            id: input.articleId,
            deletedAt: null,
            status: 'PUBLISHED',
            publishedAt: { lte: new Date() },
          },
        });
        const activity = article ? this.activityOf(article) : null;
        if (!article || !activity) throw new BizException('NOT_FOUND');
        if (activity.registrationMode !== 'ONLINE')
          throw new BizException('REGISTRATION_CLOSED', 422, { reason: 'CONTACT_ONLY' });
        const now = Date.now();
        if (
          (activity.registrationClosesAt && Date.parse(activity.registrationClosesAt) <= now) ||
          (activity.endAt && Date.parse(activity.endAt) <= now) ||
          (!activity.endAt && activity.startAt && Date.parse(activity.startAt) <= now)
        )
          throw new BizException('REGISTRATION_CLOSED');
        if (input.participantCount > (activity.maxPerEnrollment ?? 10))
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'participantCount', message: 'Too many participants in one sign-up' },
          ]);
        const people = input.participants ?? [];
        if (activity.collectParticipants && people.length !== input.participantCount)
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'participants', message: 'List every participant' },
          ]);
        if (
          activity.quota !== null &&
          (await this.taken(tx, article.id)) + input.participantCount > activity.quota
        )
          throw new BizException('REGISTRATION_FULL');
        const activeKey = `ENROLL:${article.id}:${p.id}`;
        if (await tx.enrollment.findUnique({ where: { activeKey } }))
          throw new BizException('ALREADY_REGISTERED', 409, { reason: 'USER' });
        const unit = activity.priceBase ?? 0;
        const quote: StoredQuote = {
          unitPriceBase: unit,
          quantity: input.participantCount,
          finalBase: unit * input.participantCount,
          currency: 'CNY',
        };
        const participants: StoredParticipant[] = people.map((person) => {
          const id = person.idNumber?.replace(/\s+/g, '').toUpperCase() || null;
          return {
            name: person.name.trim(),
            birthDate: person.birthDate ?? null,
            gender: person.gender ?? null,
            idType: id ? (person.idType ?? 'OTHER') : null,
            idCipher: id ? encrypt(id, this.env) : null,
            idMasked: id ? mask(id) : null,
          };
        });
        const saved = await tx.enrollment.create({
          data: {
            id: ulid(),
            no: await nextNumber(tx, 'enrollment', new Date()),
            articleId: article.id,
            userId: p.id,
            contactName: input.contactName.trim(),
            contactPhoneCountry: input.contactPhone.countryCode,
            contactPhone: input.contactPhone.number,
            contactEmail: input.contactEmail?.toLowerCase() || null,
            organization: input.organization?.trim() || null,
            participantCount: input.participantCount,
            participants: participants as unknown as Prisma.InputJsonValue,
            remark: input.remark?.trim() || null,
            quote: quote as unknown as Prisma.InputJsonValue,
            status: 'SUBMITTED',
            activeKey,
            locale: lang,
            submittedAt: new Date(),
          },
        });
        await this.log(tx, saved, null, 'SUBMIT', { type: 'USER', id: p.id });
        await this.notify(tx, saved, 'ENROLLMENT_SUBMITTED', 'SUBMIT');
        return saved;
      },
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
    await this.changed(row.articleId);
    return this.view(row, lang);
  }
  filter(q: AdminEnrollmentQueryDto | MyEnrollmentQueryDto, userId?: string) {
    const admin = q as AdminEnrollmentQueryDto;
    return {
      userId,
      articleId: admin.articleId,
      status: q.status as Prisma.EnrollmentWhereInput['status'],
      ...(admin.q
        ? {
            OR: ['no', 'contactName', 'contactPhone', 'organization'].map((key) => ({
              [key]: { contains: admin.q },
            })),
          }
        : {}),
    } satisfies Prisma.EnrollmentWhereInput;
  }
  async list(q: AdminEnrollmentQueryDto | MyEnrollmentQueryDto, lang: string, userId?: string) {
    const where = this.filter(q, userId);
    const [rows, total] = await Promise.all([
      this.db.client.enrollment.findMany({
        where,
        orderBy: parseSort(q.sort, ['createdAt', 'submittedAt'], '-createdAt'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.enrollment.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((r) => this.view(r, lang, !userId))), total, q);
  }
  async detail(key: string, lang: string, userId?: string) {
    const row = await this.db.client.enrollment.findFirst({
      where: userId ? { no: key, userId } : { id: key },
    });
    if (!row) throw new BizException('NOT_FOUND');
    return this.view(row, lang, !userId);
  }
  async transition(id: string, input: EnrollmentTransitionDto, actor: Actor, lang: string) {
    const saved = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM enrollments WHERE id=${id} FOR UPDATE`;
        const row = await tx.enrollment.findUnique({ where: { id } });
        if (!row || (actor.type === 'USER' && row.userId !== actor.id))
          throw new BizException('NOT_FOUND');
        const allowed = (states: string[]) => {
          if (!states.includes(row.status)) throw new BizException('INVALID_STATE_TRANSITION');
        };
        const reason = () => {
          if (!input.reason?.trim())
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'reason', message: 'Reason required' },
            ]);
          return input.reason.trim();
        };
        let data: Prisma.EnrollmentUpdateInput, key: string;
        switch (input.action) {
          case 'APPROVE': {
            allowed(['SUBMITTED']);
            const free = (row.quote as unknown as StoredQuote).finalBase === 0;
            data = { status: free ? 'CONFIRMED' : 'AWAITING_PAYMENT', approvedAt: new Date() };
            key = free ? 'ENROLLMENT_CONFIRMED' : 'ENROLLMENT_APPROVED';
            break;
          }
          case 'REJECT':
            allowed(['SUBMITTED', 'AWAITING_PAYMENT']);
            data = { status: 'REJECTED', rejectReason: reason(), activeKey: null };
            key = 'ENROLLMENT_REJECTED';
            break;
          case 'CONFIRM_PAYMENT':
            allowed(['AWAITING_PAYMENT']);
            data = {
              status: 'CONFIRMED',
              paidAt: new Date(),
              paymentMethod: (input.paymentMethod ?? 'OTHER') as Enrollment['paymentMethod'],
              paymentRemark: input.paymentRemark ?? null,
            };
            key = 'ENROLLMENT_CONFIRMED';
            break;
          case 'CANCEL':
            allowed(
              actor.type === 'USER'
                ? ['SUBMITTED', 'AWAITING_PAYMENT']
                : ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED'],
            );
            data = {
              status: 'CANCELLED',
              cancelReason: actor.type === 'USER' ? (input.reason?.trim() ?? null) : reason(),
              cancelledBy: actor.type,
              activeKey: null,
            };
            key = 'ENROLLMENT_CANCELLED';
            break;
        }
        const saved = await tx.enrollment.update({ where: { id: row.id }, data });
        await this.log(tx, saved, row.status, input.action, actor);
        if (actor.audit)
          await this.audit.write(
            {
              ...actor.audit,
              action: 'enrollment.transition',
              resourceType: 'enrollments',
              resourceId: row.id,
              before: { status: row.status },
              after: { status: saved.status, action: input.action },
            },
            tx,
          );
        await this.notify(tx, saved, key, input.action);
        return saved;
      },
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
    await this.changed(saved.articleId);
    return this.view(saved, lang, actor.type === 'ADMIN');
  }
  async cancelMine(no: string, req: HttpRequest, reason: string | undefined, lang: string) {
    const row = await this.db.client.enrollment.findFirst({
      where: { no, userId: req.principal!.id },
    });
    if (!row) throw new BizException('NOT_FOUND');
    return this.transition(
      row.id,
      { action: 'CANCEL', reason },
      { type: 'USER', id: req.principal!.id },
      lang,
    );
  }
  async patch(id: string, adminRemark: string | undefined, actor: AuditActor, lang: string) {
    const row = await this.db.client.enrollment.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    const saved = await this.db.client.enrollment.update({
      where: { id },
      data: { adminRemark: adminRemark ?? row.adminRemark },
    });
    await this.audit.write({
      ...actor,
      action: 'enrollment.update',
      resourceType: 'enrollments',
      resourceId: id,
      before: { adminRemark: row.adminRemark },
      after: { adminRemark: saved.adminRemark },
    });
    return this.view(saved, lang, true);
  }
}
