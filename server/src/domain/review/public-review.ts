import { Injectable } from '@nestjs/common';
import {
  resultPublication,
  resultTeamVisible,
  restrictedWorkTeams,
} from '../registrations/publication';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { Env } from '../../config/env';
import { Prisma, Locale, Team, Work } from '../../generated/prisma/client';
import { resolveText } from '../../common/i18n';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult, parseSort } from '../../common/pagination';
import { ContentPresentation, availableLocales, localizedInfo } from '../content/presentation';
import {
  PublicShowRefDto,
  TeamRefDto,
  PublicTeamsQueryDto,
  PublicWorksQueryDto,
  StoredVideo,
} from './review.dto';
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
type ShowLink = Pick<Work, 'id' | 'teamId' | 'seasonId' | 'showId' | 'eventId'>;
type TeamSummary = Pick<Team, 'id' | 'name' | 'logoFileId' | 'country' | 'slug' | 'status'>;
type Publication = Awaited<ReturnType<typeof resultPublication>>;
@Injectable()
export class PublicReview {
  constructor(
    private readonly db: Db,
    private readonly presentation: ContentPresentation,
    private readonly providers: Providers,
    private readonly env: Env,
  ) {}
  /** A grant is scoped to an event and team, even when a show appears at several events. */
  async showRefs(rows: ShowLink[], lang: string, locales: Locale[], publication?: Publication) {
    const refs = new Map<string, PublicShowRefDto>();
    const db = this.db.client;
    const candidates = rows.filter((r) => r.showId && r.teamId && r.seasonId);
    if (
      !candidates.length ||
      !(await db.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled
    )
      return refs;
    const eventIds = [...new Set(candidates.flatMap((r) => (r.eventId ? [r.eventId] : [])))];
    const mode =
      publication ?? (eventIds.length ? await resultPublication(db, eventIds) : undefined);
    const links = candidates.filter((r) => !r.eventId || mode?.(r.eventId, r.teamId!) === null);
    if (!links.length) return refs;
    const published = { status: 'PUBLISHED' as const, deletedAt: null, mergedIntoId: null };
    const [shows, teams, seasons] = await Promise.all([
      db.show.findMany({
        where: { ...published, id: { in: [...new Set(links.map((r) => r.showId!))] } },
        select: { id: true, title: true, teamId: true, seasonId: true, coverFileId: true },
      }),
      db.team.findMany({
        where: { ...published, id: { in: [...new Set(links.map((r) => r.teamId!))] } },
        select: { id: true },
      }),
      db.season.findMany({
        where: {
          status: 'PUBLISHED',
          deletedAt: null,
          id: { in: [...new Set(links.map((r) => r.seasonId))] },
        },
        select: { id: true },
      }),
    ]);
    const teamIds = new Set(teams.map((t) => t.id));
    const seasonIds = new Set(seasons.map((s) => s.id));
    const visible = shows.filter((s) => teamIds.has(s.teamId) && seasonIds.has(s.seasonId));
    const byId = new Map(visible.map((s) => [s.id, s]));
    const covers = await this.presentation.images(
      visible.flatMap((s) => (s.coverFileId ? [s.coverFileId] : [])),
      lang,
      locales,
    );
    for (const link of links) {
      const show = byId.get(link.showId!);
      if (!show || show.teamId !== link.teamId || show.seasonId !== link.seasonId) continue;
      refs.set(link.id, {
        id: show.id,
        title: resolveText(show.title, lang, locales).value,
        cover: (show.coverFileId && covers.get(show.coverFileId)) || null,
      });
    }
    return refs;
  }
  async teamRefs(
    eventId: string,
    teamIds: string[],
    lang: string,
    locales: Locale[],
    publication: Publication,
  ) {
    const unique = [...new Set(teamIds)];
    const refs = new Map<string, TeamRefDto>();
    const batch = 500;
    for (let i = 0; i < unique.length; i += batch) {
      const teams = await this.db.client.team.findMany({
        where: { id: { in: unique.slice(i, i + batch) }, deletedAt: null },
        select: { id: true, name: true, slug: true, status: true, logoFileId: true, country: true },
      });
      const visible = teams.filter((t) => resultTeamVisible(publication(eventId, t.id), t.status));
      const logos = await this.presentation.images(
        visible.flatMap((t) =>
          publication(eventId, t.id) === null && t.logoFileId ? [t.logoFileId] : [],
        ),
        lang,
        locales,
      );
      for (const team of visible) {
        const nameOnly = publication(eventId, team.id) === 'NAME';
        const logo = team.logoFileId && !nameOnly ? (logos.get(team.logoFileId) ?? null) : null;
        refs.set(team.id, this.presentTeam(team, lang, locales, nameOnly, logo));
      }
    }
    return refs;
  }
  async teamRef(row: Team, lang: string, locales: Locale[], nameOnly = false) {
    const logo = nameOnly ? null : await this.presentation.image(row.logoFileId, lang, locales);
    return this.presentTeam(row, lang, locales, nameOnly, logo);
  }
  private presentTeam(
    row: TeamSummary,
    lang: string,
    locales: Locale[],
    nameOnly: boolean,
    logo: TeamRefDto['logo'],
  ) {
    if (nameOnly)
      return { publicProfile: false, name: resolveText(row.name, lang, locales).value, logo: null };
    return {
      publicProfile: row.status === 'PUBLISHED',
      ...this.teamFields(row, lang, locales, logo),
    };
  }
  private teamFields(row: TeamSummary, lang: string, locales: Locale[], logo: TeamRefDto['logo']) {
    return {
      id: row.id,
      slug: row.slug,
      name: resolveText(row.name, lang, locales).value,
      logo,
      countryCode: row.country,
    };
  }
  async teamCard(row: Team, lang: string, locales: Locale[]) {
    const country = await this.db.client.country.findUnique({ where: { code: row.country } });
    return {
      ...this.teamFields(
        row,
        lang,
        locales,
        await this.presentation.image(row.logoFileId, lang, locales),
      ),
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
    const eventById = new Map(events.map((e) => [e.id, e]));
    const shows = await this.showRefs(
      results.flatMap((r) => {
        const event = eventById.get(r.eventId);
        return event ? [{ ...r, seasonId: event.seasonId }] : [];
      }),
      lang,
      locales,
      publication,
    );
    const resultViews = results
      .filter((r) => publication(r.eventId, r.teamId) === null)
      .flatMap((r) => {
        const e = eventById.get(r.eventId);
        if (!e) return [];
        const division = (e.divisions as { code: string; name: unknown }[]).find(
          (d) => d.code === r.divisionCode,
        );
        return [
          {
            ...(shows.has(r.id) ? { show: shows.get(r.id) } : {}),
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
      works: await this.workCards(works, lang, locales),
      results: resultViews,
      votes,
      availableLocales: availableLocales(row.name),
    };
  }
  async workCards(rows: Work[], lang: string, locales: Locale[], publication?: Publication) {
    const mode =
      publication ??
      (await resultPublication(this.db.client, [
        ...new Set(rows.flatMap((r) => (r.eventId && r.teamId ? [r.eventId] : []))),
      ]));
    const shows = await this.showRefs(rows, lang, locales, mode);
    return Promise.all(
      rows.map((row) => this.workCard(row, lang, locales, shows.get(row.id), mode)),
    );
  }
  async workCard(
    row: Work,
    lang: string,
    locales: Locale[],
    show?: PublicShowRefDto,
    publication?: Publication,
  ) {
    // Keep the independent work and team while removing links back to a restricted event.
    const eventVisible =
      !row.eventId ||
      !row.teamId ||
      (publication ?? (await resultPublication(this.db.client, [row.eventId])))(
        row.eventId,
        row.teamId,
      ) === null;
    const [team, event, season, image] = await Promise.all([
      row.teamId
        ? this.db.client.team.findFirst({
            where: { id: row.teamId, deletedAt: null, status: 'PUBLISHED' },
          })
        : null,
      row.eventId && eventVisible
        ? this.db.client.event.findFirst({
            where: { id: row.eventId, deletedAt: null, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
          })
        : null,
      this.db.client.season.findUniqueOrThrow({ where: { id: row.seasonId } }),
      this.presentation.image(row.coverFileId, lang, locales),
    ]);
    const video = row.video as unknown as StoredVideo;
    return {
      ...(show && (!row.eventId || event?.seasonId === season.id) ? { show } : {}),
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
    const restricted = q.eventId ? await restrictedWorkTeams(this.db.client, q.eventId) : [];
    const where: Prisma.WorkWhereInput = {
      ...publishedWork(),
      seasonId: q.seasonId,
      eventId: q.eventId,
      teamId: q.teamId,
      featured: q.featured,
      ...(restricted.length ? { OR: [{ teamId: null }, { teamId: { notIn: restricted } }] } : {}),
    };
    let rows: Work[];
    if (q.sort === 'hot') {
      const ids = await this.db.client.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT id FROM works WHERE deleted_at IS NULL AND status='PUBLISHED' AND published_at<=NOW(3)
          ${q.seasonId ? Prisma.sql`AND season_id=${q.seasonId}` : Prisma.empty}
          ${q.eventId ? Prisma.sql`AND event_id=${q.eventId}` : Prisma.empty}
          ${q.teamId ? Prisma.sql`AND team_id=${q.teamId}` : Prisma.empty}
          ${restricted.length ? Prisma.sql`AND (team_id IS NULL OR team_id NOT IN (${Prisma.join(restricted)}))` : Prisma.empty}
          ${q.featured !== undefined ? Prisma.sql`AND featured=${q.featured}` : Prisma.empty}
          ORDER BY (like_count*3+favorite_count*2+view_count/10) DESC,published_at DESC,id ASC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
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
    return pageResult(await this.workCards(rows, lang, locales), total, q);
  }
  async showWorks(
    ids: string[],
    show: { id: string; teamId: string; seasonId: string },
    lang: string,
    locales: Locale[],
  ) {
    if (!ids.length) return [];
    const rows = await this.db.client.work.findMany({
      where: {
        ...publishedWork(),
        id: { in: ids },
        showId: show.id,
        teamId: show.teamId,
        seasonId: show.seasonId,
      },
      orderBy: [{ sort: 'asc' }, { publishedAt: 'desc' }, { id: 'asc' }],
    });
    // The parent show has already checked the event grants for this set of works.
    return Promise.all(rows.map((row) => this.workDetail(row, lang, locales)));
  }
  async work(id: string, lang: string, userId?: string, preview = false) {
    const row = await this.db.client.work.findFirst({
      where: { id, ...(preview ? { deletedAt: null } : publishedWork()) },
    });
    if (!row) throw new BizException('NOT_FOUND');
    const locales = await this.db.client.locale.findMany();
    const shows = await this.showRefs([row], lang, locales);
    return this.workDetail(row, lang, locales, userId, shows.get(row.id));
  }
  private async workDetail(
    row: Work,
    lang: string,
    locales: Locale[],
    userId?: string,
    show?: PublicShowRefDto,
  ) {
    const [like, favorite, items] = await Promise.all([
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
      ...(await this.workCard(row, lang, locales, show)),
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
