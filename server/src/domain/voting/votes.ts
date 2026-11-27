import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { Prisma, VoteCampaign } from '../../generated/prisma/client';
import { HttpRequest } from '../../common/http';
import { BizException } from '../../common/errors/biz.exception';
import { RateLimit } from '../../common/redis-tools';
import { pageResult, parseSort } from '../../common/pagination';
import { resolveText } from '../../common/i18n';
import { ContentPresentation, localizedInfo } from '../content/presentation';
import { PublicReview, campaignPhase, visibleVotes, publishedWork } from '../review/public-review';
import { lockAccount } from '../auth/account-state';
import { Consents } from '../auth/consents';
import { Settings, businessDate } from '../site/settings';
import { Jobs } from '../../jobs/jobs';
import { VoteInputDto, VoteRulesDto, PublicVotesQueryDto } from './vote.dto';
export const voteDay = () => new Date(businessDate() + 'T00:00:00Z');
@Injectable()
export class Votes {
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly consents: Consents,
    private readonly providers: Providers,
    private readonly rate: RateLimit,
    private readonly jobs: Jobs,
    private readonly presentation: ContentPresentation,
    private readonly review: PublicReview,
  ) {}
  async currentRow() {
    const now = new Date(),
      where: Prisma.VoteCampaignWhereInput = { deletedAt: null, status: 'PUBLISHED' };
    return (
      (await this.db.client.voteCampaign.findFirst({
        where: { ...where, startAt: { lte: now }, endAt: { gt: now } },
        orderBy: [{ startAt: 'desc' }, { sort: 'asc' }, { id: 'asc' }],
      })) ??
      (await this.db.client.voteCampaign.findFirst({
        where: { ...where, endAt: { lte: now } },
        orderBy: [{ endAt: 'desc' }, { sort: 'asc' }, { id: 'asc' }],
      }))
    );
  }
  async publicRow(id: string) {
    const row = await this.db.client.voteCampaign.findFirst({
      where: { id, deletedAt: null, status: 'PUBLISHED' },
    });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async card(row: VoteCampaign, lang: string) {
    const locales = await this.db.client.locale.findMany();
    return {
      id: row.id,
      title: resolveText(row.title, lang, locales).value,
      cover: await this.presentation.image(row.coverFileId, lang, locales),
      startAt: row.startAt,
      endAt: row.endAt,
      phase: campaignPhase(row),
      ...localizedInfo(row.title, lang, locales),
    };
  }
  async list(q: PublicVotesQueryDto, lang: string) {
    const now = new Date(),
      where: Prisma.VoteCampaignWhereInput = {
        deletedAt: null,
        status: 'PUBLISHED',
        ...(q.phase === 'NOT_STARTED'
          ? { startAt: { gt: now } }
          : q.phase === 'ONGOING'
            ? { startAt: { lte: now }, endAt: { gt: now } }
            : q.phase === 'ENDED'
              ? { endAt: { lte: now } }
              : {}),
      };
    const [rows, total] = await Promise.all([
      this.db.client.voteCampaign.findMany({
        where,
        orderBy: parseSort(q.sort, ['startAt', 'sort'], '-startAt'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.voteCampaign.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((r) => this.card(r, lang))), total, q);
  }
  async candidates(row: VoteCampaign, lang: string) {
    const items = await this.db.client.voteItem.findMany({
        where: { campaignId: row.id },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      ids = (key: 'workId' | 'teamId') => items.flatMap((i) => (i[key] ? [i[key]] : [])),
      [works, teams, locales] = await Promise.all([
        this.db.client.work.findMany({
          where: { ...publishedWork(), id: { in: ids('workId') } },
        }),
        this.db.client.team.findMany({
          where: { id: { in: ids('teamId') }, status: 'PUBLISHED', deletedAt: null },
        }),
        this.db.client.locale.findMany(),
      ]);
    const ordered = items.flatMap((item) => {
      const work = item.workId ? works.find((w) => w.id === item.workId) : undefined,
        team = item.teamId ? teams.find((t) => t.id === item.teamId) : undefined;
      return work || team ? [{ item, work: work ?? null, team: team ?? null }] : [];
    });
    const visible = visibleVotes(row);
    if (visible)
      ordered.sort(
        (a, b) =>
          b.item.voteCount - a.item.voteCount ||
          (b.work?.likeCount ?? 0) - (a.work?.likeCount ?? 0) ||
          a.item.sort - b.item.sort ||
          a.item.id.localeCompare(b.item.id),
      );
    let rank = 0,
      last: number | undefined;
    return Promise.all(
      ordered.map(async ({ item, work, team }, i) => {
        if (last !== item.voteCount) {
          rank = i + 1;
          last = item.voteCount;
        }
        const currentRank = rank;
        return {
          itemId: item.id,
          work: work ? await this.review.workCard(work, lang, locales) : null,
          team: team ? await this.review.teamCard(team, lang, locales) : null,
          voteCount: visible ? item.voteCount : null,
          rank: visible && item.voteCount > 0 ? currentRank : null,
        };
      }),
    );
  }
  private async captchaEnabled() {
    return (await this.settings.get<{ vote: boolean }>('captcha.scenes')).vote;
  }
  async view(row: VoteCampaign, lang: string, userId?: string) {
    const rules = row.rules as unknown as VoteRulesDto,
      [locales, items, counter, captcha] = await Promise.all([
        this.db.client.locale.findMany(),
        this.candidates(row, lang),
        userId
          ? this.db.client.voteDailyCounter.findUnique({
              where: {
                campaignId_userId_voteDate: { campaignId: row.id, userId, voteDate: voteDay() },
              },
            })
          : null,
        this.captchaEnabled(),
      ]);
    const total = counter?.total ?? 0;
    return {
      ...(await this.card(row, lang)),
      description: resolveText(row.description, lang, locales).value,
      rules,
      items,
      my: userId
        ? {
            votesToday: total,
            remainingToday: Math.max(0, rules.votesPerUserPerDay - total),
            perItem: counter?.perItem ?? {},
            captchaRequired:
              captcha && rules.captchaAfterVotes !== null && total >= rules.captchaAfterVotes,
          }
        : null,
    };
  }
  async cast(id: string, input: VoteInputDto, req: HttpRequest) {
    if (!(await this.settings.get<{ voting: boolean }>('features')).voting)
      throw new BizException('FEATURE_DISABLED');
    const campaign = await this.db.client.voteCampaign.findFirst({
      where: { id, deletedAt: null, status: 'PUBLISHED' },
    });
    if (!campaign || campaignPhase(campaign) !== 'ONGOING')
      throw new BizException('VOTE_NOT_ACTIVE');
    await this.rate.check('vote:user:' + req.principal!.id, 30, 60000);
    await this.rate.check('vote:ip:' + (req.ip ?? ''), 120, 60000);
    const lang = await this.settings.language(req),
      captcha = await this.captchaEnabled(),
      verified = input.captchaTicket
        ? await this.providers.captcha.verify({
            ticket: input.captchaTicket,
            ip: req.ip ?? '',
            scene: 'vote',
          })
        : false;
    const result = await this.db.client.$transaction(
      async (tx) => {
        const user = await lockAccount(tx, req.principal!.id, {
          active: true,
          sessionId: req.principal!.sessionId,
        });
        await tx.$queryRaw`SELECT id FROM vote_campaigns WHERE id=${campaign.id} FOR SHARE`;
        const c = await tx.voteCampaign.findUniqueOrThrow({ where: { id: campaign.id } });
        if (c.deletedAt || c.status !== 'PUBLISHED' || campaignPhase(c) !== 'ONGOING')
          throw new BizException('VOTE_NOT_ACTIVE');
        if ((await this.consents.pending(user.id, lang, tx)).length)
          throw new BizException('CONSENT_REQUIRED');
        const rules = c.rules as unknown as VoteRulesDto;
        if (rules.requirePhoneVerified && !user.phoneVerifiedAt)
          throw new BizException('CONTACT_NOT_VERIFIED', 422, { channel: 'SMS' });
        const item = await tx.voteItem.findFirst({ where: { id: input.itemId, campaignId: c.id } });
        if (!item) throw new BizException('NOT_FOUND');
        if (item.workId) {
          await tx.$queryRaw`SELECT id FROM works WHERE id=${item.workId} FOR SHARE`;
          if (!(await tx.work.findFirst({ where: { id: item.workId, ...publishedWork() } })))
            throw new BizException('NOT_FOUND');
        } else if (
          !item.teamId ||
          !(await tx.team.findFirst({
            where: { id: item.teamId, status: 'PUBLISHED', deletedAt: null },
          }))
        )
          throw new BizException('NOT_FOUND');
        const date = voteDay();
        await tx.$executeRaw`INSERT INTO vote_daily_counters(campaign_id,user_id,vote_date,total,per_item,created_at,updated_at) VALUES(${c.id},${user.id},${date},0,JSON_OBJECT(),NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE total=total`;
        const key = { campaignId: c.id, userId: user.id, voteDate: date },
          counter = await tx.voteDailyCounter.findUniqueOrThrow({
            where: { campaignId_userId_voteDate: key },
          }),
          perItem = counter.perItem as Record<string, number>;
        if (counter.total >= rules.votesPerUserPerDay) throw new BizException('VOTE_LIMIT_REACHED');
        if ((perItem[item.id] ?? 0) >= rules.maxVotesPerItemPerUserPerDay)
          throw new BizException('ALREADY_VOTED');
        if (
          captcha &&
          rules.captchaAfterVotes !== null &&
          counter.total >= rules.captchaAfterVotes
        ) {
          if (!input.captchaTicket) throw new BizException('CAPTCHA_REQUIRED');
          if (!verified) throw new BizException('CAPTCHA_FAILED');
        }
        const device = req.get('x-device-id');
        await tx.voteRecord.create({
          data: {
            id: ulid(),
            campaignId: c.id,
            itemId: item.id,
            userId: user.id,
            voteDate: date,
            ip: (req.ip ?? '').slice(0, 45) || null,
            deviceId: device && /^[A-Za-z0-9_-]{1,64}$/.test(device) ? device : null,
            ua: req.get('user-agent')?.slice(0, 255) ?? null,
            status: 'VALID',
          },
        });
        await tx.voteDailyCounter.update({
          where: { campaignId_userId_voteDate: key },
          data: {
            total: { increment: 1 },
            perItem: { ...perItem, [item.id]: (perItem[item.id] ?? 0) + 1 },
          },
        });
        const updated = await tx.voteItem.update({
            where: { id: item.id },
            data: { voteCount: { increment: 1 } },
          }),
          total = counter.total + 1;
        return {
          itemId: item.id,
          voteCount: visibleVotes(c) ? updated.voteCount : null,
          myVotesToday: total,
          remainingToday: rules.votesPerUserPerDay - total,
          captchaRequired:
            captcha && rules.captchaAfterVotes !== null && total >= rules.captchaAfterVotes,
        };
      },
      { isolationLevel: 'ReadCommitted', maxWait: 15000, timeout: 15000 },
    );
    await this.jobs.revalidate(['votes', 'rankings', 'works', 'home']);
    return result;
  }
}
