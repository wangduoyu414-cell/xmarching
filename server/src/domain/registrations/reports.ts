import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { exportTime, workbook } from '../../common/exports';
import { Registrations } from './registrations';
import {
  REGISTRATION_STATUSES,
  RegistrationQueryDto,
  RegistrationQuoteDto,
} from './registration.dto';
import { EventDivisionDto } from '../events/event.dto';
@Injectable()
export class RegistrationReports {
  constructor(
    private readonly db: Db,
    private readonly registrations: Registrations,
  ) {}
  async stats(eventId: string | undefined, lang: string) {
    const where = { targetType: 'EVENT' as const, targetId: eventId };
    const [statuses, divisions, countries, members, revenue, events, locales] = await Promise.all([
      this.db.client.registration.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.db.client.registration.groupBy({ by: ['divisionCode'], where, _count: { _all: true } }),
      this.db.client.registration.groupBy({ by: ['country'], where, _count: { _all: true } }),
      this.db.client.registration.groupBy({
        by: ['divisionCode'],
        where: { ...where, status: 'CONFIRMED' },
        _sum: { memberCount: true },
        _count: { _all: true },
      }),
      this.db.client.registration.aggregate({
        where: { ...where, status: { in: ['CONFIRMED', 'REFUNDED'] } },
        _sum: { paidAmountBase: true, refundAmountBase: true },
      }),
      this.db.client.event.findMany({
        where: eventId ? { id: eventId } : {},
        select: { id: true, divisions: true },
      }),
      this.db.client.locale.findMany(),
    ]);
    const byStatus = Object.fromEntries(
      REGISTRATION_STATUSES.map((s) => [s, statuses.find((r) => r.status === s)?._count._all ?? 0]),
    );
    const names = events.flatMap((e) => e.divisions as unknown as EventDivisionDto[]);
    const paidBase = revenue._sum.paidAmountBase ?? 0,
      refundBase = revenue._sum.refundAmountBase ?? 0;
    return {
      byStatus,
      byDivision: divisions.map((r) => {
        const name = names.find((d) => d.code === r.divisionCode)?.name;
        return {
          code: r.divisionCode,
          name: name ? resolveText(name, lang, locales).value : (r.divisionCode ?? ''),
          teams: r._count._all,
          members: members.find((m) => m.divisionCode === r.divisionCode)?._sum.memberCount ?? 0,
        };
      }),
      byCountry: countries.map((r) => ({ country: r.country, teams: r._count._all })),
      confirmedTeams: byStatus.CONFIRMED,
      confirmedMembers: members.reduce((n, r) => n + (r._sum.memberCount ?? 0), 0),
      paidBase,
      refundBase,
      netBase: paidBase - refundBase,
    };
  }
  async export(q: RegistrationQueryDto, lang: string) {
    const rows = await this.db.client.registration.findMany({
      where: this.registrations.filter(q),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50001,
    });
    if (rows.length > 50000) throw new BizException('EXPORT_TOO_LARGE');
    const [events, countries, locales, currencies] = await Promise.all([
      this.db.client.event.findMany({
        where: { id: { in: [...new Set(rows.map((r) => r.targetId))] } },
      }),
      this.db.client.country.findMany(),
      this.db.client.locale.findMany(),
      this.db.client.currency.findMany(),
    ]);
    const eventMap = new Map(events.map((e) => [e.id, e])),
      countryMap = new Map(countries.map((c) => [c.code, c]));
    const money = (amount: number | null, currency: string | null) =>
      amount === null || !currency
        ? ''
        : currency +
          ' ' +
          (amount / 10 ** (currencies.find((c) => c.code === currency)?.exponent ?? 2)).toFixed(
            currencies.find((c) => c.code === currency)?.exponent ?? 2,
          );
    const headers =
      lang === 'en'
        ? [
            'Registration number',
            'Submitted',
            'Status',
            'Event',
            'Division',
            'Team',
            'Organization',
            'Country / region',
            'City',
            'Leader',
            'Phone',
            'Email',
            'Members',
            'Program',
            'Invitation letter',
            'Member number',
            'Discount source',
            'Amount due (CNY)',
            'Display amount',
            'Paid amount',
            'Paid at',
            'Payment method',
            'Refund',
            'User remark',
            'Admin remark',
          ]
        : [
            '报名号',
            '提交时间',
            '状态',
            '赛事',
            '组别',
            '乐团名',
            '单位',
            '国家/地区',
            '城市',
            '领队',
            '电话',
            '邮箱',
            '人数',
            '节目名',
            '是否需要邀请函',
            '会员编号',
            '折扣来源',
            '应付（元）',
            '展示币种金额',
            '已收金额与币种',
            '收款时间',
            '收款方式',
            '退款金额',
            '用户备注',
            '后台备注',
          ];
    const data = rows.map((r) => {
      const event = eventMap.get(r.targetId)!,
        division = (event.divisions as unknown as EventDivisionDto[]).find(
          (d) => d.code === r.divisionCode,
        ),
        quote = r.quote as unknown as RegistrationQuoteDto;
      return [
        r.no,
        exportTime(r.submittedAt),
        r.status,
        resolveText(event.name, lang, locales).value,
        division ? resolveText(division.name, lang, locales).value : r.divisionCode,
        r.teamName,
        r.organization,
        resolveText(countryMap.get(r.country)?.name, lang, locales).value,
        r.city,
        r.leaderName,
        r.leaderPhoneCountryCode + r.leaderPhone,
        r.leaderEmail,
        r.memberCount,
        r.programTitle,
        r.needInvitationLetter ? (lang === 'en' ? 'Yes' : '是') : lang === 'en' ? 'No' : '否',
        r.memberNo,
        quote.discountSource,
        (quote.finalBase / 100).toFixed(2),
        money(quote.display.amount, quote.display.currency),
        money(r.paidAmount, r.paidCurrency),
        exportTime(r.paidAt),
        r.paymentMethod,
        money(r.refundAmount, r.paidCurrency),
        r.remark,
        r.adminRemark,
      ];
    });
    return { buffer: await workbook(headers, data), count: rows.length };
  }
}
