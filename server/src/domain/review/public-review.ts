import { Injectable } from '@nestjs/common';
import { resultPublication } from '../registrations/publication';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { Env } from '../../config/env';
import { Prisma, Locale, Team, Work } from '../../generated/prisma/client';
import { resolveText } from '../../common/i18n';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult, parseSort } from '../../common/pagination';
import { ContentPresentation, availableLocales, localizedInfo } from '../content/presentation';
import { PublicTeamsQueryDto, PublicWorksQueryDto, StoredVideo } from './review.dto';
import { activeRoles } from '../ecosystem/identity';
export const campaignPhase = (row: { startAt: Date; endAt: Date }, now = new Date()) =>
  now < row.startAt ? 'NOT_STARTED' : now < row.endAt ? 'ONGOING' : 'ENDED';
export const visibleVotes = (row: { rules: unknown; endAt: Date }, now = new Date()) => {
  const visibility = (row.rules as { resultVisibility: string }).resultVisibility;
  return visibility === 'ALWAYS' || (visibility === 'AFTER_END' && now >= row.endAt);
};
export const publishedWork = (): Prisma.WorkWhereInput => ({
  status: 'PUBLISHED',
  deletedAt: null,
  publishedAt: { lte: new Date() },
});
@Injectable()
export class PublicReview {
  constructor(
    private readonly db: Db,
    private readonly presentation: ContentPresentation,
    private readonly providers: Providers,
    private readonly env: Env,
  ) {}
  async teamRef(row: Team, lang: string, locales: Locale[]) {
    return {
      publicProfile: row.status === 'PUBLISHED',
      id: row.id,
      slug: row.slug,
      name: resolveText(row.name, lang, locales).value,
      logo: await this.presentation.image(row.logoFileId, lang, locales),
      countryCode: row.country,
    };
  }
  async teamCard(row: Team, lang: string, locales: Locale[]) {
    const country = await this.db.client.country.findUnique({ where: { code: row.country } });
    const { publicProfile: _publicProfile, ...reference } = await this.teamRef(row, lang, locales);
    void _publicProfile;
    return {
      ...reference,
      country: { code: row.country, name: resolveText(country?.name, lang, locales).value },
      city: resolveText(row.city, lang, locales).value,
      type: row.type,
      ...localizedInfo(row.name, lang, locales),
    };
  }
  async teams(q: PublicTeamsQueryDto, lang: string) {
    const where: Prisma.TeamWhereInput = {
      deletedAt: null,
      status: 'PUBLISHED',
      country: q.country,
    };
    const [rows, total, locales] = await Promise.all([
      this.db.client.team.findMany({
        where,
        orderBy: parseSort(q.sort, ['sort', 'createdAt'], 'sort'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.team.count({ where }),
      this.db.client.locale.findMany(),
    ]);
    return pageResult(
      await Promise.all(rows.map((r) => this.teamCard(r, lang, locales))),
      total,
      q,
    );
  }
  async team(key: string, lang: string, preview = false) {
    let row = await this.db.client.team.findUnique({
      where: preview ? { id: key } : { slug: key },
    });
    const seen = new Set<string>();
    while (row?.mergedIntoId && !seen.has(row.id)) {
      seen.add(row.id);
      row = await this.db.client.team.findUnique({ where: { id: row.mergedIntoId } });
    }
    if (!row || row.deletedAt || row.mergedIntoId || (!preview && row.status !== 'PUBLISHED'))
      throw new BizException('NOT_FOUND');
    const [locales, works, results, items, teamAdmins] = await Promise.all([
      this.db.client.locale.findMany(),
      this.db.client.work.findMany({
        where: { ...publishedWork(), teamId: row.id },
        orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
      }),
      this.db.client.eventResult.findMany({
        where: { teamId: row.id, published: true },
        orderBy: { place: 'asc' },
      }),
      this.db.client.voteItem.findMany({ where: { teamId: row.id } }),
      this.db.client.scopeRole.count({
        where: { ...activeRoles(), scopeType: 'TEAM', scopeId: row.id, role: 'TEAM_ADMIN' },
      }),
    ]);
    const campaigns = await this.db.client.voteCampaign.findMany({
      where: { id: { in: items.map((i) => i.campaignId) }, status: 'PUBLISHED', deletedAt: null },
      orderBy: { startAt: 'desc' },
    });
    const votes = await Promise.all(
      campaigns.map(async (c) => {
        const item = items.find((i) => i.campaignId === c.id)!;
        const visible = visibleVotes(c);
        const ahead =
          visible && item.voteCount > 0
            ? await this.db.client.voteItem.count({
                where: { campaignId: c.id, voteCount: { gt: item.voteCount } },
              })
            : null;
        return {
          campaignId: c.id,
          campaignTitle: resolveText(c.title, lang, locales).value,
          itemId: item.id,
          phase: campaignPhase(c),
          voteCount: visible ? item.voteCount : null,
          rank: ahead === null ? null : ahead + 1,
        };
      }),
    );
    const events = await this.db.client.event.findMany({
      where: {
        id: { in: results.map((r) => r.eventId) },
        deletedAt: null,
        status: { in: ['PUBLISHED', 'ARCHIVED'] },
      },
    });
    const publication = await resultPublication(
      this.db.client,
      events.map((e) => e.id),
    );
    const resultViews = results
      .filter((r) => publication(r.eventId, r.teamId) !== 'NONE')
      .flatMap((r) => {
        const e = events.find((e) => e.id === r.eventId);
        if (!e) return [];
        const division = (e.divisions as { code: string; name: unknown }[]).find(
          (d) => d.code === r.divisionCode,
        );
        return [
          {
            event: {
              id: e.id,
              slug: e.slug,
              name: resolveText(e.name, lang, locales).value,
              startAt: e.startAt,
            },
            division: r.divisionCode
              ? resolveText(division?.name, lang, locales).value || r.divisionCode
              : null,
            place: r.place,
            totalScore: Number(r.totalScore),
            award: r.award,
            awardLabel: resolveText(r.awardLabel, lang, locales).value,
          },
        ];
      })
      .sort((a, b) => b.event.startAt.getTime() - a.event.startAt.getTime());
    return {
      ...(await this.teamCard(row, lang, locales)),
      claimStatus: teamAdmins > 0 ? 'CLAIMED' : 'UNCLAIMED',
      intro: resolveText(row.intro, lang, locales).value,
      foundedYear: row.foundedYear,
      website: row.website,
      socials: row.socials,
      works: await Promise.all(works.map((w) => this.workCard(w, lang, locales))),
      results: resultViews,
      votes,
      availableLocales: availableLocales(row.name),
    };
  }
  async workCard(row: Work, lang: string, locales: Locale[]) {
    const [team, event, season, image] = await Promise.all([
      row.teamId
        ? this.db.client.team.findFirst({
            where: { id: row.teamId, deletedAt: null, status: 'PUBLISHED' },
          })
        : null,
      row.eventId
        ? this.db.client.event.findFirst({
            where: { id: row.eventId, deletedAt: null, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
          })
        : null,
      this.db.client.season.findUniqueOrThrow({ where: { id: row.seasonId } }),
      this.presentation.image(row.coverFileId, lang, locales),
    ]);
    const video = row.video as unknown as StoredVideo;
    return {
      id: row.id,
      title: resolveText(row.title, lang, locales).value,
      cover:
        image ??
        (video.snapshotUrl && video.provider === this.env.get('VOD_PROVIDER')
          ? {
              id: video.videoId,
              url: this.providers.vod.signSnapshotUrl(video.snapshotUrl, 7200),
              width: null,
              height: null,
              alt: resolveText(row.title, lang, locales).value,
            }
          : null),
      durationSec: video.durationSec ?? null,
      team: team ? await this.teamRef(team, lang, locales) : null,
      event: event
        ? { id: event.id, slug: event.slug, name: resolveText(event.name, lang, locales).value }
        : null,
      season: {
        id: season.id,
        year: season.year,
        name: resolveText(season.name, lang, locales).value,
      },
      likeCount: row.likeCount,
      favoriteCount: row.favoriteCount,
      viewCount: row.viewCount,
      featured: row.featured,
      publishedAt: row.publishedAt,
      ...localizedInfo(row.title, lang, locales),
    };
  }
  async works(q: PublicWorksQueryDto, lang: string) {
    if (q.sort && !['latest', 'hot', 'likes'].includes(q.sort))
      throw new BizException('VALIDATION_FAILED');
    const where: Prisma.WorkWhereInput = {
      ...publishedWork(),
      seasonId: q.seasonId,
      eventId: q.eventId,
      teamId: q.teamId,
      featured: q.featured,
    };
    let rows: Work[];
    if (q.sort === 'hot') {
      const ids = await this.db.client.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT id FROM works WHERE deleted_at IS NULL AND status='PUBLISHED' AND published_at<=NOW(3) ${q.seasonId ? Prisma.sql`AND season_id=${q.seasonId}` : Prisma.empty} ${q.eventId ? Prisma.sql`AND event_id=${q.eventId}` : Prisma.empty} ${q.teamId ? Prisma.sql`AND team_id=${q.teamId}` : Prisma.empty} ${q.featured !== undefined ? Prisma.sql`AND featured=${q.featured}` : Prisma.empty} ORDER BY (like_count*3+favorite_count*2+view_count/10) DESC,published_at DESC,id ASC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
      );
      const found = await this.db.client.work.findMany({
        where: { ...where, id: { in: ids.map((r) => r.id) } },
      });
      rows = ids.flatMap((id) => found.find((r) => r.id === id.id) ?? []);
    } else
      rows = await this.db.client.work.findMany({
        where,
        orderBy: [
          ...(q.sort === 'likes' ? [{ likeCount: 'desc' as const }] : []),
          { publishedAt: 'desc' },
          { id: 'asc' },
        ],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      });
    const [total, locales] = await Promise.all([
      this.db.client.work.count({ where }),
      this.db.client.locale.findMany(),
    ]);
    return pageResult(
      await Promise.all(rows.map((r) => this.workCard(r, lang, locales))),
      total,
      q,
    );
  }
  async work(id: string, lang: string, userId?: string, preview = false) {
    const row = await this.db.client.work.findFirst({
      where: { id, ...(preview ? { deletedAt: null } : publishedWork()) },
    });
    if (!row) throw new BizException('NOT_FOUND');
    const [locales, like, favorite, items] = await Promise.all([
      this.db.client.locale.findMany(),
      userId
        ? this.db.client.workLike.findUnique({
            where: { userId_workId: { userId, workId: row.id } },
          })
        : null,
      userId
        ? this.db.client.favorite.findUnique({
            where: { userId_targetType_targetId: { userId, targetType: 'WORK', targetId: row.id } },
          })
        : null,
      this.db.client.voteItem.findMany({ where: { workId: row.id }, orderBy: { sort: 'asc' } }),
    ]);
    const campaigns = await this.db.client.voteCampaign.findMany({
        where: { id: { in: items.map((i) => i.campaignId) }, status: 'PUBLISHED', deletedAt: null },
      }),
      video = row.video as unknown as StoredVideo;
    return {
      ...(await this.workCard(row, lang, locales)),
      description: resolveText(row.description, lang, locales).value,
      play:
        video.status === 'READY' && video.provider === this.env.get('VOD_PROVIDER')
          ? await this.providers.vod.signPlayUrl(video.videoId, 7200)
          : null,
      liked: !!like,
      favorited: !!favorite,
      votes: items.flatMap((i) => {
        const c = campaigns.find((c) => c.id === i.campaignId);
        return c
          ? [
              {
                campaignId: c.id,
                itemId: i.id,
                phase: campaignPhase(c),
                voteCount: visibleVotes(c) ? i.voteCount : null,
              },
            ]
          : [];
      }),
      availableLocales: availableLocales(row.title),
    };
  }
}
