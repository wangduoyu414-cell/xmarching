import { resultPublication, resultTeamVisible } from '../registrations/publication';
import { Injectable } from '@nestjs/common';
import { officialRanking, OfficialSortBy } from './official-ranking';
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
        const config =
          q.type === 'OFFICIAL'
            ? await this.settings.get<{ officialSortBy: OfficialSortBy }>('ranking.config')
            : null;
        const officialSortBy: OfficialSortBy =
          config?.officialSortBy === 'LATEST' ? 'LATEST' : 'AVG_LAST_3';
        const metadata = q.type === 'OFFICIAL' ? { officialSortBy } : {};
        const season = await this.db.client.season.findFirst({
          where: {
            ...(q.seasonId ? { id: q.seasonId } : { isCurrent: true }),
            status: 'PUBLISHED',
            deletedAt: null,
          },
        });
        if (!season) {
          if (q.seasonId) throw new BizException('NOT_FOUND');
          return { ...empty, ...metadata };
        }
        const base = {
          ...empty,
          ...metadata,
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
            select: { teamId: true, eventId: true, totalScore: true },
          }),
          teams = await this.db.client.team.findMany({
            where: {
              id: { in: results.map((r) => r.teamId) },
              deletedAt: null,
            },
          });
        const publication = await resultPublication(
          this.db.client,
          events.map((e) => e.id),
        );
        const visibleResults = results.filter((r) =>
          teams.some(
            (team) =>
              team.id === r.teamId &&
              resultTeamVisible(publication(r.eventId, r.teamId), team.status),
          ),
        );
        const rows = officialRanking(events, visibleResults, teams, officialSortBy);
        const entries = await Promise.all(
          rows.map(async ({ team, ...entry }) => ({
            ...entry,
            team: await this.review.teamRef(
              {
                ...team,
                ...(visibleResults.some(
                  (r) => r.teamId === team.id && publication(r.eventId, team.id) === 'NAME',
                )
                  ? { logoFileId: null }
                  : {}),
              },
              lang,
              locales,
            ),
          })),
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
