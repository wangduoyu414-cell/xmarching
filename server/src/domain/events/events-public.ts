import { PublicReview, publishedWork } from '../review/public-review';
import { resultPublication, resultTeamVisible } from '../registrations/publication';
import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Event, Prisma } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText, LText, Locale } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { sha256 } from '../../common/crypto';
import { ContentPresentation, availableLocales, localizedInfo } from '../content/presentation';
import { Articles } from '../content/articles';
import { CustomerServices } from '../content/customer-services';
import { Prices } from '../site/prices';
import { Settings } from '../site/settings';
import { Events } from './events';
import { EventPreviewVersion } from './event-draft';
import { EventQueryDto, EventVenueDto, EventDivisionDto } from './event.dto';
import { EventPhotoDto, EventDocumentDto } from './event-public.dto';
import { eventState } from './event-state';
@Injectable()
export class PublicEvents {
  constructor(
    private readonly db: Db,
    private readonly events: Events,
    private readonly presentation: ContentPresentation,
    private readonly prices: Prices,
    private readonly settings: Settings,
    private readonly cs: CustomerServices,
    private readonly articles: Articles,
    private readonly providers: Providers,
    private readonly review: PublicReview,
  ) {}
  // The key changes at the exact phase/registration boundary even before the minute worker runs.
  // Versions prevent a request that read old timing from filling the new content's cache entry.
  async clockKey() {
    const now = new Date(),
      rows = await this.db.client.event.findMany({
        where: { deletedAt: null, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          version: true,
          startAt: true,
          endAt: true,
          registrationOpensAt: true,
          registrationClosesAt: true,
        },
      });
    return sha256(
      JSON.stringify(
        rows.map((r) => [
          r.id,
          r.version,
          ...[r.startAt, r.endAt, r.registrationOpensAt, r.registrationClosesAt].map((d) =>
            d === null ? null : d.getTime() <= now.getTime(),
          ),
        ]),
      ),
    );
  }
  async cards(
    rows: Event[],
    lang: string,
    occupied: ReadonlyMap<string, number>,
    now: Date,
    knownLocales?: Locale[],
    priceView?: ReturnType<Prices['displayForRequest']>,
  ) {
    if (!rows.length) return [];
    const [locales, countries] = await Promise.all([
      knownLocales ?? this.db.client.locale.findMany(),
      this.db.client.country.findMany({
        where: { code: { in: [...new Set(rows.map((r) => r.country))] } },
        select: { code: true, name: true },
      }),
    ]);
    const byCode = new Map(countries.map((c) => [c.code.toUpperCase(), c]));
    const cover = await this.presentation.covers(rows, lang, locales);
    const displayPrice = priceView ?? this.prices.displayForRequest();
    return Promise.all(
      rows.map(async (row) => {
        const country = byCode.get(row.country.toUpperCase());
        if (!country) throw new BizException('NOT_FOUND');
        const state = eventState(row, occupied.get(row.id) ?? 0, now);
        return {
          id: row.id,
          slug: row.slug,
          name: resolveText(row.name, lang, locales).value,
          summary: resolveText(row.summary, lang, locales).value,
          cover: cover(row.coverFileId),
          startAt: row.startAt,
          endAt: row.endAt,
          timezone: row.timezone,
          quarter: state.quarter,
          country: { code: country.code, name: resolveText(country.name, lang, locales).value },
          city: resolveText(row.city, lang, locales).value,
          phase: state.phase,
          registrationMode: row.registrationMode,
          allianceRole: row.allianceRole,
          organizer: resolveText(row.organizer, lang, locales).value,
          officialUrl: row.officialUrl,
          datePrecision: row.datePrecision,
          registrationStatus: state.registrationStatus,
          registrationOpensAt: row.registrationOpensAt,
          registrationClosesAt: row.registrationClosesAt,
          price:
            row.priceBase === null
              ? null
              : await displayPrice(row.priceBase, row.priceOverrides as Record<string, number>),
          feeUnit: row.feeUnit,
          featured: row.featured,
          ...localizedInfo(row.name, lang, locales),
        };
      }),
    );
  }
  async list(q: EventQueryDto, lang: string) {
    const where: Prisma.EventWhereInput = {
      status: 'PUBLISHED',
      deletedAt: null,
      seasonId: q.seasonId,
      country: q.country,
      featured: q.featured,
    };
    const rows = await this.db.client.event.findMany({
        where,
        orderBy: [...parseSort(q.sort, ['startAt'], 'startAt'), { id: 'asc' }],
      }),
      occupied = await this.events.occupied(rows.map((r) => r.id)),
      now = new Date();
    const filtered = rows.filter((r) => {
      const s = eventState(r, occupied.get(r.id) ?? 0, now);
      return (
        (q.year === undefined || s.year === q.year) &&
        (q.quarter === undefined || s.quarter === q.quarter) &&
        (q.phase === undefined || s.phase === q.phase) &&
        (q.registrationStatus === undefined || s.registrationStatus === q.registrationStatus)
      );
    });
    return pageResult(
      await this.cards(
        filtered.slice((q.page - 1) * q.pageSize, q.page * q.pageSize),
        lang,
        occupied,
        now,
      ),
      filtered.length,
      q,
    );
  }
  async detail(key: string, lang: string, preview?: EventPreviewVersion) {
    const row = preview
      ? await this.events.previewRow(key, preview)
      : await this.db.client.event.findFirst({
          where: { slug: key, status: { in: ['PUBLISHED', 'ARCHIVED'] }, deletedAt: null },
        });
    if (!row) throw new BizException('NOT_FOUND');
    const [locales, summary, season, schedule, media, categories, membership] = await Promise.all([
      this.db.client.locale.findMany(),
      this.events.registrationSummary([row.id]),
      this.db.client.season.findFirst({ where: { id: row.seasonId, deletedAt: null } }),
      this.db.client.eventScheduleItem.findMany({
        where: { eventId: row.id },
        orderBy: [{ sort: 'asc' }, { startAt: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.eventMedia.findMany({
        where: { eventId: row.id },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.articleCategory.findMany({ where: { channel: 'NEWS' } }),
      this.settings.get<{ defaultLevelCode: string }>('membership.config'),
    ]);
    const { occupied, maxAttachments } = summary;
    if (!season) throw new BizException('NOT_FOUND');
    const teamIds = [...new Set(schedule.flatMap((s) => (s.teamId ? [s.teamId] : [])))];
    const [teams, publication] = await Promise.all([
      teamIds.length
        ? this.db.client.team.findMany({ where: { id: { in: teamIds }, deletedAt: null } })
        : [],
      resultPublication(this.db.client, [row.id]),
    ]);
    const scheduleTeams = new Map(teams.map((team) => [team.id.toUpperCase(), team]));
    const now = new Date();
    const venue = (row.venue ?? {}) as unknown as EventVenueDto,
      seo = row.seo as { title: LText; description: LText },
      state = eventState(row, occupied.get(row.id) ?? 0, now);
    const level =
      row.registrationMode === 'ONLINE' && row.memberDiscountRate === null
        ? await this.db.client.membershipLevel.findFirst({
            where: { code: membership.defaultLevelCode, enabled: true, deletedAt: null },
          })
        : null;
    const discount = row.memberDiscountRate ?? level?.registrationDiscountRate ?? null;
    const related = await this.db.client.article.findMany({
      where: {
        seasonId: row.seasonId,
        categoryCode: { in: categories.map((c) => c.code) },
        status: 'PUBLISHED',
        deletedAt: null,
        publishedAt: { lte: new Date() },
      },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: 3,
    });
    const gallery: EventPhotoDto[] = [],
      documents: EventDocumentDto[] = [];
    const files = await this.db.client.file.findMany({
      where: { id: { in: media.map((m) => m.fileId) }, status: 'READY', bucket: 'PUBLIC' },
    });
    const mediaFiles = new Map(files.map((f) => [f.id.toUpperCase(), f]));
    for (const m of media) {
      const f = mediaFiles.get(m.fileId.toUpperCase());
      if (!f) continue;
      const caption = resolveText(m.caption, lang, locales).value;
      if (m.type === 'PHOTO') {
        const image = this.presentation.publicImage(f, lang, locales);
        if (image) gallery.push({ ...image, caption });
      } else
        documents.push({
          id: f.id,
          url: this.providers.storage.publicUrl(f.objectKey),
          name: f.originalName,
          size: f.size,
          mime: f.mime,
          caption,
        });
    }
    const displayPrice = this.prices.displayForRequest();
    const [card] = await this.cards([row], lang, occupied, now, locales, displayPrice);
    return {
      ...card,
      description: resolveText(row.description, lang, locales).value,
      venue: {
        name: resolveText(venue.name, lang, locales).value,
        address: resolveText(venue.address, lang, locales).value,
        lat: venue.lat ?? null,
        lng: venue.lng ?? null,
      },
      mapUrl: row.mapUrl,
      divisions: await Promise.all(
        (row.divisions as unknown as EventDivisionDto[]).map(async (d) => {
          const base = d.priceBase ?? row.priceBase;
          return {
            code: d.code,
            name: resolveText(d.name, lang, locales).value,
            price:
              base === null
                ? null
                : await displayPrice(base, {
                    ...(row.priceOverrides as Record<string, number>),
                    ...d.priceOverrides,
                  }),
          };
        }),
      ),
      feeNote: resolveText(row.feeNote, lang, locales).value,
      memberDiscountRate:
        row.registrationMode === 'ONLINE' && discount !== null ? Number(discount) : null,
      quota: state.quota,
      remainingQuota: state.remainingQuota,
      allowInvitationLetter: row.allowInvitationLetter,
      maxAttachments,
      notes: resolveText(row.notes, lang, locales).value,
      scheduleItems: await Promise.all(
        schedule.map(async (s) => {
          const team = s.teamId ? scheduleTeams.get(s.teamId.toUpperCase()) : null;
          const mode = team ? publication(row.id, team.id) : null;
          return {
            id: s.id,
            updatedAt: s.updatedAt,
            startAt: s.startAt,
            endAt: s.endAt,
            title: resolveText(s.title, lang, locales).value,
            description: resolveText(s.description, lang, locales).value,
            team:
              team && resultTeamVisible(mode, team.status)
                ? await this.review.teamRef(team, lang, locales, mode === 'NAME')
                : null,
          };
        }),
      ),
      gallery,
      documents,
      season: {
        id: season.id,
        year: season.year,
        name: resolveText(season.name, lang, locales).value,
      },
      customerServices: await this.cs.list('EVENT', lang, this.db.client, row.id),
      relatedArticles: await this.articles.cards(related, lang, locales),
      works: await this.review.workCards(
        (
          await this.db.client.work.findMany({
            where: { ...publishedWork(), eventId: row.id },
            orderBy: [{ sort: 'asc' }, { publishedAt: 'desc' }],
          })
        ).filter((work) => !work.teamId || publication(row.id, work.teamId) === null),
        lang,
        locales,
        publication,
      ),
      seo: {
        title: resolveText(seo.title, lang, locales).value,
        description: resolveText(seo.description, lang, locales).value,
      },
      availableLocales: availableLocales(row.name),
    };
  }
  async season(year: number | 'current', lang: string) {
    const season = await this.db.client.season.findFirst({
      where: {
        status: 'PUBLISHED',
        deletedAt: null,
        ...(year === 'current' ? { isCurrent: true } : { year }),
      },
    });
    if (!season) throw new BizException('NOT_FOUND');
    const [locales, rows, documents, seasons] = await Promise.all([
      this.db.client.locale.findMany(),
      this.db.client.event.findMany({
        where: { status: 'PUBLISHED', deletedAt: null, seasonId: season.id },
        orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.seasonDocument.findMany({
        where: { seasonId: season.id },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.season.findMany({
        where: { status: 'PUBLISHED', deletedAt: null },
        orderBy: { year: 'desc' },
      }),
    ]);
    const files = await this.db.client.file.findMany({
      where: { id: { in: documents.map((d) => d.fileId) }, status: 'READY', bucket: 'PUBLIC' },
    });
    const occupied = await this.events.occupied(rows.map((r) => r.id)),
      now = new Date();
    const cards = await this.cards(rows, lang, occupied, now, locales);
    return {
      id: season.id,
      year: season.year,
      name: resolveText(season.name, lang, locales).value,
      isCurrent: season.isCurrent,
      notice: resolveText(season.notice, lang, locales).value,
      scheduleNote: resolveText(season.scheduleNote, lang, locales).value,
      quarters: [1, 2, 3, 4]
        .map((quarter) => ({ quarter, events: cards.filter((c) => c.quarter === quarter) }))
        .filter((q) => q.events.length),
      registrationContacts: await this.cs.list('EVENT', lang),
      documents: documents.flatMap((d) => {
        const f = files.find((f) => f.id === d.fileId);
        return f
          ? [
              {
                id: d.id,
                title: resolveText(d.title, lang, locales).value || f.originalName,
                url: this.providers.storage.publicUrl(f.objectKey),
                name: f.originalName,
                size: f.size,
                mime: f.mime,
              },
            ]
          : [];
      }),
      seasons: seasons.map((s) => ({
        year: s.year,
        name: resolveText(s.name, lang, locales).value,
        isCurrent: s.isCurrent,
      })),
      planning: !rows.some((r) => r.datePrecision === 'DAY'),
      ...localizedInfo(season.name, lang, locales),
    };
  }
}
