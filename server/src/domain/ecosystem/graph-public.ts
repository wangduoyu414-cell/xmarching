import { resultPublication } from '../registrations/publication';
import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { Locale } from '../../generated/prisma/client';
import { ContentPresentation, localizedInfo } from '../content/presentation';
import { PublicReview } from '../review/public-review';
import { GraphCatalog } from './graph-catalog';
import { GraphRelations } from './graph-relations';
import { PlanListQueryDto } from './shared.dto';
import { orgMembershipStatus, recordOrgView } from './org-billing';
type Row = Record<string, unknown> & { id: string };

/** Explicit public views; administrative fields never enter these payloads. */
@Injectable()
export class GraphPublic {
  constructor(
    private readonly catalog: GraphCatalog,
    private readonly relations: GraphRelations,
    private readonly presentation: ContentPresentation,
    private readonly review: PublicReview,
  ) {}
  private get db() {
    return this.catalog.access.db.client;
  }
  private async orgView(r: Row, lang: string, locales: Locale[]) {
    return {
      id: r.id,
      slug: String(r.slug),
      name: resolveText(r.name, lang, locales).value,
      type: String(r.type),
      categories: r.categories,
      regionCode: String(r.regionCode),
      city: String(r.city ?? ''),
      logo: await this.presentation.image(
        r.logoFileId ? String(r.logoFileId) : null,
        lang,
        locales,
      ),
      intro: resolveText(r.intro, lang, locales).value,
      ...(r.website ? { website: String(r.website) } : {}),
      claimStatus: r.claimStatus === 'CLAIMED' ? 'CLAIMED' : 'UNCLAIMED',
      foundingPartner: r.foundingPartner === true,
      membershipStatus: await orgMembershipStatus(this.db, r.id),
      ...localizedInfo(r.name, lang, locales),
    };
  }
  async organizations(q: PlanListQueryDto, lang: string) {
    const [page, locales] = await Promise.all([
      this.catalog.list('orgs', q),
      this.db.locale.findMany(),
    ]);
    return {
      ...page,
      items: await Promise.all(page.items.map((r) => this.orgView(r as Row, lang, locales))),
    };
  }
  async organization(id: string, lang: string) {
    const [row, locales] = await Promise.all([
      this.catalog.detail('orgs', id),
      this.db.locale.findMany(),
    ]);
    await recordOrgView(this.db, (row as Row).id, 'org_profile_views');
    return this.orgView(row as Row, lang, locales);
  }
  async person(id: string, lang: string) {
    const [{ person: r, items, claimed }, locales] = await Promise.all([
      this.relations.resume(id, lang),
      this.db.locale.findMany(),
    ]);
    const row = r as Row,
      names = {
        'zh-CN': String(row.displayName),
        ...(row.names as Record<string, string> | undefined),
      };
    return {
      id: row.id,
      slug: String(row.slug),
      displayName: resolveText(names, lang, locales).value || String(row.displayName),
      claimed,
      bio: resolveText(row.bio, lang, locales).value,
      avatar: await this.presentation.image(
        row.avatarFileId ? String(row.avatarFileId) : null,
        lang,
        locales,
      ),
      ...(row.country ? { country: String(row.country) } : {}),
      ...(row.city ? { city: String(row.city) } : {}),
      ...localizedInfo(names, lang, locales),
      items,
    };
  }
  private async showCard(row: Row, lang: string, locales: Locale[]) {
    const [team, season] = await Promise.all([
      this.db.team.findFirst({
        where: { id: String(row.teamId), status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
      }),
      this.db.season.findFirst({
        where: { id: String(row.seasonId), deletedAt: null, status: 'PUBLISHED' },
      }),
    ]);
    if (!team || !season) throw new BizException('NOT_FOUND');
    return {
      id: row.id,
      teamId: team.id,
      seasonId: season.id,
      title: resolveText(row.title, lang, locales).value,
      theme: resolveText(row.theme, lang, locales).value,
      description: resolveText(row.description, lang, locales).value,
      cover: await this.presentation.image(
        row.coverFileId ? String(row.coverFileId) : null,
        lang,
        locales,
      ),
      ...(row.bpm != null ? { bpm: Number(row.bpm) } : {}),
      source: String(row.source),
      team: await this.review.teamRef(team, lang, locales),
      season: {
        id: season.id,
        year: season.year,
        name: resolveText(season.name, lang, locales).value,
      },
      ...localizedInfo(row.title, lang, locales),
    };
  }
  async teamShows(id: string, lang: string) {
    const [rows, locales] = await Promise.all([
      this.relations.teamShows(id),
      this.db.locale.findMany(),
    ]);
    const result = [];
    for (const row of rows) {
      try {
        result.push(await this.showCard(row as Row, lang, locales));
      } catch (e) {
        if (!(e instanceof BizException && e.code === 'NOT_FOUND')) throw e;
      }
    }
    return result;
  }
  async show(id: string, lang: string) {
    const [r, locales] = await Promise.all([
      this.catalog.detail('shows', id),
      this.db.locale.findMany(),
    ]);
    const card = await this.showCard(r as Row, lang, locales);
    const [credits, links] = await Promise.all([
      this.relations.credits(r.id, undefined, lang),
      this.relations.links(r.id),
    ]);
    const rows = await this.db.eventResult.findMany({
      where: { id: { in: links.resultIds }, published: true, teamId: card.teamId, showId: card.id },
    });
    const events = await this.db.event.findMany({
      where: {
        id: { in: rows.map((x) => x.eventId) },
        seasonId: card.seasonId,
        deletedAt: null,
        status: { in: ['PUBLISHED', 'ARCHIVED'] },
      },
    });
    const publication = await resultPublication(
      this.db,
      events.map((e) => e.id),
    );
    const results = rows.flatMap((row) => {
      if (publication(row.eventId, row.teamId) !== null) return [];
      const event = events.find((e) => e.id === row.eventId);
      if (!event) return [];
      const division = (event.divisions as { code: string; name: unknown }[]).find(
        (d) => d.code === row.divisionCode,
      );
      return [
        {
          id: row.id,
          event: {
            id: event.id,
            slug: event.slug,
            name: resolveText(event.name, lang, locales).value,
          },
          division: resolveText(division?.name, lang, locales).value || row.divisionCode,
          place: row.place,
          totalScore: Number(row.totalScore),
          award: row.award,
          awardLabel: resolveText(row.awardLabel, lang, locales).value,
        },
      ];
    });
    return {
      ...card,
      credits,
      music: links.music,
      works: await this.review.showWorks(links.workIds, card, lang, locales),
      results,
    };
  }
}
