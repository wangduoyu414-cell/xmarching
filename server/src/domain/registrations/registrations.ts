import { Env } from '../../config/env';
import { Providers } from '../../infra/providers';
import { registrationPhotoReference } from './registration-photo';
import { requireOrderIntake } from '../orders/intake';
import { acquisitionCode } from '../marketing/sources';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Prisma, Registration, StatusLogActorType } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { nextNumber } from '../../common/concurrency';
import { RateLimit } from '../../common/redis-tools';
import { resolveText } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { HttpRequest } from '../../common/http';
import { lockAccount, requireStudentName } from '../auth/account-state';
import { lockConfigurationForRead } from '../site/configuration';
import { registrationSelection } from '../ecosystem/graph-registration';
import { Verification } from '../auth/verification';
import { Consents } from '../auth/consents';
import { Settings } from '../site/settings';
import { Notifications } from '../notifications/notifications';
import { Files } from '../files/files';
import { CustomerServices } from '../content/customer-services';
import { TranslationStore } from '../content/translation-store';
import { EventDivisionDto } from '../events/event.dto';
import { RegistrationQuotes } from './quotes';
import { hasPublicationDecision } from './publication';
import { ContentPresentation } from '../content/presentation';
import {
  RegistrationInputDto,
  RegistrationUpdateDto,
  RegistrationQuoteDto,
  RegistrationQueryDto,
} from './registration.dto';
export interface RegistrationConfig {
  paymentDeadlineDays: number;
  quotaCountsSubmitted: boolean;
  maxAttachments: number;
  paymentInstructions: Record<string, string>;
  adminNotifyEmails: string[];
}
export function teamNameKey(value: string) {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}
@Injectable()
export class Registrations {
  constructor(
    private readonly env: Env,
    private readonly db: Db,
    private readonly quotes: RegistrationQuotes,
    private readonly settings: Settings,
    private readonly codes: Verification,
    private readonly consents: Consents,
    private readonly files: Files,
    private readonly notifications: Notifications,
    private readonly cs: CustomerServices,
    private readonly changes: TranslationStore,
    private readonly rate: RateLimit,
    private readonly presentation: ContentPresentation,
    private readonly providers: Providers,
  ) {}
  /** Called only after the owner/admin registration read boundary has been checked. */
  private async photo(
    row: Registration,
    lang: string,
    locales: Awaited<ReturnType<Db['client']['locale']['findMany']>>,
  ) {
    if (!row.teamPhotoFileId) return null;
    const file = await this.db.client.file.findFirst({
      where: {
        id: row.teamPhotoFileId,
        status: 'READY',
        bucket: 'PRIVATE',
        purpose: 'REGISTRATION_ATTACHMENT',
        ownerType: 'USER',
        ownerId: row.userId,
        mime: { in: ['image/jpeg', 'image/png'] },
      },
    });
    if (!file) return this.presentation.image(row.teamPhotoFileId, lang, locales);
    return {
      id: file.id,
      url: await this.providers.storage.signGetUrl('PRIVATE', file.objectKey, 300),
      width: file.width,
      height: file.height,
      alt: '',
    };
  }
  async view(row: Registration, lang: string, admin = false) {
    const [event, country, locales, files, logs, config, customerServices, documents, team] =
      await Promise.all([
        this.db.client.event.findUniqueOrThrow({ where: { id: row.targetId } }),
        this.db.client.country.findUniqueOrThrow({ where: { code: row.country } }),
        this.db.client.locale.findMany(),
        this.db.client.file.findMany({ where: { id: { in: row.attachments as string[] } } }),
        this.db.client.statusLog.findMany({
          where: { entityType: 'REGISTRATION', entityId: row.id },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        }),
        this.settings.get<RegistrationConfig>('registration.config'),
        this.cs.list('EVENT', lang),
        this.db.client.registrationDocument.findMany({
          where: { registrationId: row.id },
          orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
        }),
        row.teamId
          ? this.db.client.team.findFirst({
              where: { id: row.teamId, deletedAt: null },
            })
          : null,
      ]);
    const documentFiles = await this.db.client.file.findMany({
      where: { id: { in: documents.map((d) => d.fileId) }, status: 'READY' },
    });
    const division = (event.divisions as unknown as EventDivisionDto[]).find(
      (d) => d.code === row.divisionCode,
    );
    const timeline = (publicOnly: boolean) =>
      logs.map((l) => ({
        status: l.toStatus,
        action: l.action,
        at: l.createdAt,
        remark: publicOnly && ['CONFIRM_PAYMENT', 'REFUND'].includes(l.action) ? null : l.remark,
      }));
    const value = {
      teamId: row.teamId,
      showId: row.showId,
      no: row.no,
      status: row.status,
      event: {
        id: event.id,
        slug: event.slug,
        name: resolveText(event.name, lang, locales).value,
        startAt: event.startAt,
        timezone: event.timezone,
      },
      teamName: row.teamName,
      organization: row.organization,
      country: { code: country.code, name: resolveText(country.name, lang, locales).value },
      city: row.city,
      leaderName: row.leaderName,
      leaderPhone: { countryCode: row.leaderPhoneCountryCode, number: row.leaderPhone },
      leaderEmail: row.leaderEmail,
      memberCount: row.memberCount,
      division: row.divisionCode
        ? {
            code: row.divisionCode,
            name: division ? resolveText(division.name, lang, locales).value : row.divisionCode,
          }
        : null,
      programTitle: row.programTitle,
      needInvitationLetter: row.needInvitationLetter,
      attachments: (row.attachments as string[]).flatMap((id) => {
        const f = files.find((f) => f.id === id);
        return f
          ? [
              {
                id: f.id,
                url: null,
                name: f.originalName,
                mime: f.mime,
                size: f.size,
                width: f.width,
                height: f.height,
              },
            ]
          : [];
      }),
      memberNo: row.memberNo,
      quote: row.quote as unknown as RegistrationQuoteDto,
      paymentDeadlineAt: row.paymentDeadlineAt,
      paymentInstructions:
        row.status === 'AWAITING_PAYMENT'
          ? resolveText(config.paymentInstructions, lang, locales).value
          : null,
      paidAmount:
        row.paidAmount !== null && row.paidCurrency
          ? { amount: row.paidAmount, currency: row.paidCurrency }
          : null,
      paidAt: row.paidAt,
      refundAmount:
        row.refundAmount !== null && row.paidCurrency
          ? { amount: row.refundAmount, currency: row.paidCurrency }
          : null,
      refundedAt: row.refundedAt,
      rejectReason: row.rejectReason,
      cancelReason: row.cancelReason,
      remark: row.remark,
      submittedAt: row.submittedAt,
      approvedAt: row.approvedAt,
      timeline: timeline(true),
      customerServices,
      teamPhoto: await this.photo(row, lang, locales),
      teamIntro: row.teamIntro,
      documents: documents.flatMap((d) => {
        const f = documentFiles.find((f) => f.id === d.fileId);
        return f
          ? [
              {
                id: d.id,
                kind: d.kind,
                title: d.title,
                name: f.originalName,
                mime: f.mime,
                size: f.size,
                createdAt: d.createdAt,
              },
            ]
          : [];
      }),
      teamSlug: team?.status === 'PUBLISHED' ? team.slug : null,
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
      publicationTeamName: team ? resolveText(team.name, lang, locales).value : undefined,
      publication: row.publication,
      updatedAt: row.updatedAt,
      adminRemark: row.adminRemark,
      teamId: row.teamId,
      statusLogs: timeline(false),
    };
  }
  async detail(key: string, lang: string, userId?: string) {
    const row = await this.db.client.registration.findFirst({
      where: { targetType: 'EVENT', ...(userId ? { no: key, userId } : { id: key }) },
    });
    if (!row) throw new BizException('NOT_FOUND');
    return this.view(row, lang, !userId);
  }
  filter(q: RegistrationQueryDto, userId?: string): Prisma.RegistrationWhereInput {
    const date = (s: string, end = false) =>
      /^\d{4}-\d{2}-\d{2}$/.test(s)
        ? new Date(s + (end ? 'T23:59:59.999+08:00' : 'T00:00:00+08:00'))
        : new Date(s);
    if (
      (q.from && q.from.length > 10 && !/(Z|[+-]\d{2}:\d{2})$/.test(q.from)) ||
      (q.to && q.to.length > 10 && !/(Z|[+-]\d{2}:\d{2})$/.test(q.to)) ||
      (q.from && q.to && date(q.from) > date(q.to, true))
    )
      throw new BizException('VALIDATION_FAILED');
    return {
      targetType: 'EVENT',
      userId,
      targetId: q.eventId,
      status: q.status,
      divisionCode: q.divisionCode,
      country: q.country,
      needInvitationLetter: q.needInvitationLetter,
      ...(q.from || q.to
        ? {
            createdAt: {
              gte: q.from ? date(q.from) : undefined,
              lte: q.to ? date(q.to, true) : undefined,
            },
          }
        : {}),
      ...(q.q
        ? {
            OR: ['no', 'teamName', 'leaderName', 'leaderPhone', 'leaderEmail'].map((key) => ({
              [key]: { contains: q.q },
            })),
          }
        : {}),
    };
  }
  async list(q: RegistrationQueryDto, lang: string, userId?: string) {
    const where = this.filter(q, userId);
    const [rows, total] = await Promise.all([
      this.db.client.registration.findMany({
        where,
        orderBy: parseSort(q.sort, ['createdAt', 'submittedAt', 'paidAt'], '-createdAt'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.registration.count({ where }),
    ]);
    return pageResult(
      await Promise.all(rows.map((row) => this.view(row, lang, !userId))),
      total,
      q,
    );
  }
  async log(
    tx: Prisma.TransactionClient,
    row: Registration,
    from: string | null,
    action: string,
    actorType: StatusLogActorType,
    actorId: string | null,
    remark?: string,
  ) {
    await tx.statusLog.create({
      data: {
        id: ulid(),
        entityType: 'REGISTRATION',
        entityId: row.id,
        fromStatus: from,
        toStatus: row.status,
        action,
        actorType,
        actorId,
        remark,
      },
    });
  }
  async notify(tx: Prisma.TransactionClient, row: Registration, key: string, admin = false) {
    const [user, event, locales, config] = await Promise.all([
      tx.user.findUniqueOrThrow({ where: { id: row.userId } }),
      tx.event.findUniqueOrThrow({ where: { id: row.targetId } }),
      tx.locale.findMany(),
      this.settings.get<RegistrationConfig>('registration.config', tx),
    ]);
    const quote = row.quote as unknown as RegistrationQuoteDto;
    const currency = await tx.currency.findUniqueOrThrow({
      where: { code: quote.display.currency },
    });
    const contacts = await this.cs.list('EVENT', user.locale, tx);
    const params = {
      contacts: contacts
        .map((c) =>
          [c.name, c.phone, c.email, c.wechatId, c.workingHours].filter(Boolean).join(' · '),
        )
        .join('; '),
      no: row.no,
      registrationNo: row.no,
      eventName: resolveText(event.name, user.locale, locales).value,
      teamName: row.teamName,
      amount: new Intl.NumberFormat(user.locale, {
        style: 'currency',
        currency: currency.code,
      }).format(quote.display.amount / 10 ** currency.exponent),
      paymentDeadlineAt: row.paymentDeadlineAt
        ? new Intl.DateTimeFormat(user.locale, {
            timeZone: event.timezone,
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(row.paymentDeadlineAt)
        : '',
      paymentInstructions: resolveText(config.paymentInstructions, user.locale, locales).value,
      reason:
        key === 'REGISTRATION_REJECTED'
          ? (row.rejectReason ?? '')
          : key === 'REGISTRATION_CANCELLED'
            ? (row.cancelReason ?? '')
            : '',
      link: '/me/registrations/' + row.no,
    };
    await this.notifications.user(key, user, params, tx);
    if (admin)
      for (const email of config.adminNotifyEmails)
        await this.notifications.send(
          'ADMIN_NEW_REGISTRATION',
          'EMAIL',
          email,
          'zh-CN',
          params,
          undefined,
          undefined,
          tx,
        );
  }
  async changed(eventId: string) {
    const event = await this.db.client.event.findUniqueOrThrow({ where: { id: eventId } });
    await this.changes.changed('EVENT', event);
  }
  async save(
    input: RegistrationInputDto | RegistrationUpdateDto,
    req: HttpRequest,
    lang: string,
    no?: string,
  ) {
    const p = req.principal!;
    await this.rate.submission('registration', p.id);
    if (!no) await this.quotes.requireFeature();
    await this.codes.target('SMS', input.leaderPhone);
    if (!(await this.db.client.country.findUnique({ where: { code: input.country } })))
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'country', message: 'Unknown country' },
      ]);
    const teamKey = teamNameKey(input.teamName);
    if (teamKey.length < 2 || teamKey.length > 100) throw new BizException('VALIDATION_FAILED');
    let row: Registration;
    try {
      row = await this.db.client.$transaction(
        async (tx) => {
          await lockConfigurationForRead(tx);
          requireStudentName(await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId }));
          if ((await this.consents.pending(p.id, lang, tx)).length)
            throw new BizException('CONSENT_REQUIRED');
          const old = no
            ? await tx.registration.findFirst({ where: { no, userId: p.id, targetType: 'EVENT' } })
            : null;
          if (no && !old) throw new BizException('NOT_FOUND');
          if (old && !['SUBMITTED', 'REJECTED'].includes(old.status))
            throw new BizException('INVALID_STATE_TRANSITION');
          const eventId = old?.targetId ?? (input as RegistrationInputDto).eventId;
          await tx.$queryRaw`SELECT id FROM events WHERE id=${eventId} FOR UPDATE`;
          const event = await tx.event.findUnique({ where: { id: eventId } });
          if (!event) throw new BizException('NOT_FOUND');
          const selectedTeamId = input.teamId ?? old?.teamId ?? null;
          const decided = old && hasPublicationDecision(old.publication);
          if (decided && selectedTeamId?.toUpperCase() !== old.teamId?.toUpperCase())
            throw new BizException('INVALID_STATE_TRANSITION');
          const selectedShowId = input.showId ?? old?.showId ?? null;
          if (input.teamId || input.showId || selectedShowId)
            await registrationSelection(tx, p.id, event.seasonId, selectedTeamId, selectedShowId);
          const occupied =
            !old || old.status === 'REJECTED'
              ? await this.quotes.requireOpen(event, tx, old?.id)
              : null;
          const config = await this.settings.get<RegistrationConfig>('registration.config', tx);
          if (
            (input.attachments?.length ?? 0) > config.maxAttachments ||
            (input.needInvitationLetter && !event.allowInvitationLetter)
          )
            throw new BizException('VALIDATION_FAILED');
          const teamPhotoFileId = await registrationPhotoReference(
            tx,
            this.files,
            p,
            input.teamPhotoFileId,
            old?.teamPhotoFileId ?? null,
          );
          const attachments: string[] = [];
          for (const id of input.attachments ?? [])
            attachments.push(
              (await this.files.reference(tx, p, id, ['REGISTRATION_ATTACHMENT'])).id,
            );
          if (new Set(attachments).size !== attachments.length)
            throw new BizException('VALIDATION_FAILED');
          const quote = await this.quotes.calculate(event, p.id, { ...input, eventId }, tx);
          const previous = old?.quote as unknown as RegistrationQuoteDto | undefined;
          const paidBefore = (previous?.finalBase ?? 0) > 0 || (previous?.display?.amount ?? 0) > 0;
          if (
            (!paidBefore || old?.status === 'REJECTED') &&
            (quote.quote.finalBase > 0 || quote.quote.display.amount > 0)
          )
            requireOrderIntake(this.env.get('ORDER_INTAKE_CLOSED'), 'REGISTRATION');
          const activeKey = `EVENT:${event.id}:${p.id}`,
            teamActiveKey = `EVENT:${event.id}:${teamKey}`;
          const conflict = await tx.registration.findFirst({
            where: {
              ...(old ? { id: { not: old.id } } : {}),
              OR: [{ activeKey }, { teamActiveKey }],
            },
          });
          if (conflict)
            throw new BizException('ALREADY_REGISTERED', 409, {
              reason: conflict.activeKey === activeKey ? 'USER' : 'TEAM',
            });
          const data = {
            teamId: selectedTeamId,
            showId: selectedShowId,
            teamName: input.teamName.trim(),
            teamNameKey: teamKey,
            organization: input.organization ?? null,
            country: input.country,
            city: input.city,
            leaderName: input.leaderName,
            leaderPhoneCountryCode: input.leaderPhone.countryCode,
            leaderPhone: input.leaderPhone.number,
            leaderEmail: input.leaderEmail.toLowerCase(),
            memberCount: input.memberCount,
            divisionCode: input.divisionCode ?? null,
            programTitle: input.programTitle ?? null,
            needInvitationLetter: input.needInvitationLetter ?? false,
            attachments,
            memberNo: quote.memberNo,
            membershipId: quote.membershipId,
            quote: quote.quote as unknown as Prisma.InputJsonValue,
            remark: input.remark ?? null,
            teamPhotoFileId,
            teamIntro:
              input.teamIntro === undefined
                ? (old?.teamIntro ?? null)
                : input.teamIntro?.trim() || null,
            ...(!decided ? { publication: { mode: 'NONE' } } : {}),
            status: 'SUBMITTED' as const,
            activeKey,
            teamActiveKey,
            locale: lang,
            rejectReason: null,
          };
          // The event row stays locked, but file, price and number lookups can cross the deadline.
          const submissionTime = () => {
            const now = new Date();
            if (occupied !== null) this.quotes.requireWindow(event, occupied, now);
            return now;
          };
          const saved = old
            ? await tx.registration.update({
                where: { id: old.id },
                data: {
                  ...data,
                  ...(old.status === 'REJECTED' ? { submittedAt: submissionTime() } : {}),
                },
              })
            : await tx.registration.create({
                data: {
                  sourceCode: await acquisitionCode(tx, req),
                  ...data,
                  id: ulid(),
                  no: await nextNumber(tx, 'registration', new Date()),
                  targetType: 'EVENT',
                  targetId: event.id,
                  userId: p.id,
                  submittedAt: submissionTime(),
                },
              });
          await this.log(
            tx,
            saved,
            old?.status ?? null,
            old ? (old.status === 'REJECTED' ? 'RESUBMIT' : 'UPDATE') : 'SUBMIT',
            'USER',
            p.id,
          );
          if (!old || old.status === 'REJECTED')
            await this.notify(tx, saved, 'REGISTRATION_SUBMITTED', true);
          return saved;
        },
        { isolationLevel: 'ReadCommitted', timeout: 15000 },
      );
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') {
        const found = await this.db.client.registration.findFirst({
          where: {
            userId: p.id,
            targetType: 'EVENT',
            targetId: 'eventId' in input ? input.eventId : undefined,
            activeKey: { not: null },
          },
        });
        throw new BizException('ALREADY_REGISTERED', 409, { reason: found ? 'USER' : 'TEAM' });
      }
      throw e;
    }
    await this.changed(row.targetId);
    return this.view(row, lang);
  }
}
