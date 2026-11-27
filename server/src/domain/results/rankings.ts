import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { Db } from '../../infra/prisma';
import { TaggedCache } from '../../common/redis-tools';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { Settings } from '../site/settings';
import { Votes } from '../voting/votes';
import { PublicReview, campaignPhase, publishedWork, visibleVotes } from '../review/public-review';
import { RankingEntryDto, RankingQueryDto } from './ranking.dto';
@Injectable()
export class Rankings {
  constructor(
    private readonly db: Db,
    private readonly cache: TaggedCache,
    private readonly settings: Settings,
    private readonly votes: Votes,
    private readonly review: PublicReview,
  ) {}
  async view(q: RankingQueryDto, lang: string) {
    const campaign =
      q.type === 'POPULAR'
        ? q.campaignId
          ? await this.votes.publicRow(q.campaignId)
          : await this.votes.currentRow()
        : null;
    return this.cache.remember(
      'rankings',
      {
        ...q,
        campaign: campaign ? [campaign.id, campaign.version, campaignPhase(campaign)] : null,
      },
      lang,
      ['rankings', 'works', 'teams', 'votes', 'events', 'seasons', 'site'],
      60,
      async () => {
        const locales = await this.db.client.locale.findMany(),
          text = (v: unknown) => resolveText(v, lang, locales).value,
          empty = {
            type: q.type,
            campaign: null,
            season: null,
            division: null,
            entries: [] as RankingEntryDto[],
            updatedAt: new Date(),
          };
        if (q.type === 'POPULAR') {
          if (!campaign) return empty;
          const candidates = visibleVotes(campaign)
            ? await this.votes.candidates(campaign, lang)
            : [];
          return {
            ...empty,
            campaign: {
              id: campaign.id,
              title: text(campaign.title),
              phase: campaignPhase(campaign),
            },
            entries: candidates
              .filter((i) => i.rank !== null)
              .map((i) => ({
                rank: i.rank!,
                ...(i.work ? { work: i.work } : {}),
                ...(i.team
                  ? {
                      team: {
                        id: i.team.id,
                        slug: i.team.slug,
                        name: i.team.name,
                        logo: i.team.logo,
                        countryCode: i.team.countryCode,
                      },
                    }
                  : {}),
                voteCount: i.voteCount!,
              })),
          };
        }
        const season = await this.db.client.season.findFirst({
          where: {
            ...(q.seasonId ? { id: q.seasonId } : { isCurrent: true }),
            status: 'PUBLISHED',
            deletedAt: null,
          },
        });
        if (!season) {
          if (q.seasonId) throw new BizException('NOT_FOUND');
          return empty;
        }
        const base = {
          ...empty,
          season: { id: season.id, year: season.year, name: text(season.name) },
        };
        if (q.type === 'LIKES') {
          const works = await this.db.client.work.findMany({
            where: { ...publishedWork(), seasonId: season.id, likeCount: { gt: 0 } },
            orderBy: [{ likeCount: 'desc' }, { publishedAt: 'desc' }, { id: 'asc' }],
            take: 50,
          });
          let rank = 0,
            last: number | undefined;
          const entries = await Promise.all(
            works.map(async (w, i) => {
              if (last !== w.likeCount) {
                last = w.likeCount;
                rank = i + 1;
              }
              const r = rank;
              return {
                rank: r,
                work: await this.review.workCard(w, lang, locales),
                likeCount: w.likeCount,
              };
            }),
          );
          return { ...base, entries };
        }
        const events = await this.db.client.event.findMany({
            where: {
              seasonId: season.id,
              deletedAt: null,
              status: { in: ['PUBLISHED', 'ARCHIVED'] },
            },
            orderBy: [{ startAt: 'desc' }, { id: 'asc' }],
          }),
          results = await this.db.client.eventResult.findMany({
            where: {
              eventId: { in: events.map((e) => e.id) },
              published: true,
              divisionCode: q.division,
            },
            orderBy: [{ totalScore: 'desc' }, { id: 'asc' }],
          }),
          teams = await this.db.client.team.findMany({
            where: {
              id: { in: results.map((r) => r.teamId) },
              status: 'PUBLISHED',
              deletedAt: null,
            },
          });
        // If a team appears in several divisions of one event, the unfiltered board uses its best event score once.
        const scores = teams
          .map((team) => ({
            team,
            scores: events.flatMap((e) => {
              const found = results.find((r) => r.teamId === team.id && r.eventId === e.id);
              return found ? [Number(found.totalScore)] : [];
            }),
          }))
          .filter((t) => t.scores.length);
        const rows = scores.map(({ team, scores }) => ({
          team,
          latestScore: scores[0],
          avgLast3: new Decimal(scores.slice(0, 3).reduce((n, s) => n.plus(s), new Decimal(0)))
            .div(Math.min(3, scores.length))
            .toDecimalPlaces(3, Decimal.ROUND_HALF_UP)
            .toNumber(),
          eventsCount: scores.length,
        }));
        const config = await this.settings.get<{ officialSortBy: 'LATEST' | 'AVG_LAST_3' }>(
            'ranking.config',
          ),
          score = (r: (typeof rows)[number]) =>
            config.officialSortBy === 'LATEST' ? r.latestScore : r.avgLast3;
        rows.sort((a, b) => score(b) - score(a) || a.team.id.localeCompare(b.team.id));
        let rank = 0,
          last: number | undefined;
        const entries = await Promise.all(
          rows.map(async (r, i) => {
            const value = score(r);
            if (value !== last) {
              last = value;
              rank = i + 1;
            }
            const n = rank;
            return {
              rank: n,
              team: await this.review.teamRef(r.team, lang, locales),
              latestScore: r.latestScore,
              avgLast3: r.avgLast3,
              eventsCount: r.eventsCount,
            };
          }),
        );
        const definition = events
          .flatMap((e) => e.divisions as { code: string; name: unknown }[])
          .find((d) => d.code.toLowerCase() === q.division?.toLowerCase());
        return {
          ...base,
          division: q.division
            ? { code: definition?.code ?? q.division, name: text(definition?.name) || q.division }
            : null,
          entries,
        };
      },
    );
  }
}
