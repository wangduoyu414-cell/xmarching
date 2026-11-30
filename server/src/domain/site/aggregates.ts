import { HomeContent } from './home-content';
import { Votes } from '../voting/votes';
import { Rankings } from '../results/rankings';
import { campaignPhase } from '../review/public-review';
import { resolveText } from '../../common/i18n';
import { PublicReview } from '../review/public-review';
import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { TaggedCache } from '../../common/redis-tools';
import { sha256 } from '../../common/crypto';
import { Articles } from '../content/articles';
import { PublicCatalog } from '../content/catalog-public';
import { availableLocales, ContentPresentation } from '../content/presentation';
import { HomeHeroSettingDto } from './home-hero.dto';
import { PublicEvents } from '../events/events-public';
import { Events } from '../events/events';
import { SitemapEntryDto } from './aggregate.dto';
@Injectable()
export class SiteAggregates {
  constructor(
    private readonly db: Db,
    private readonly cache: TaggedCache,
    private readonly articles: Articles,
    private readonly catalog: PublicCatalog,
    private readonly events: PublicEvents,
    private readonly eventManagement: Events,
    private readonly review: PublicReview,
    private readonly votes: Votes,
    private readonly rankings: Rankings,
    private readonly presentation: ContentPresentation,
    private readonly content: HomeContent,
  ) {}
  async home(lang: string, authenticated: boolean) {
    // Banners are evaluated on every request so a cached home never outlives their window.
    const [banners, contentDoors] = await Promise.all([
      this.catalog.banners(lang),
      this.content.read(lang),
    ]);
    // Read the configured image outside the content cache so removing it takes effect immediately.
    const configured = await this.db.client.siteSetting.findUnique({ where: { key: 'homeHero' } });
    const value = configured?.value as unknown as HomeHeroSettingDto | undefined;
    const locales = value?.imageFileId ? await this.db.client.locale.findMany() : [];
    const image = await this.presentation.image(value?.imageFileId ?? null, lang, locales);
    const hero =
      image && value
        ? {
            image,
            width: value.width,
            height: value.height,
            performers: value.performers,
            lenses: value.lenses,
            caption: resolveText(value.caption, lang, locales).value,
          }
        : null;
    const campaign = await this.votes.currentRow();
    const load = async () => {
      const now = new Date();
      const [events, categories, experts, stats, partners] = await Promise.all([
        this.db.client.event.findMany({
          where: { status: 'PUBLISHED', deletedAt: null, endAt: { gt: now } },
          orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
          take: 3,
        }),
        this.db.client.articleCategory.findMany(),
        this.catalog.experts({ page: 1, pageSize: 6, featured: true }, lang),
        this.catalog.stats(lang),
        this.catalog.partners(lang),
      ]);
      const news = async (channel: 'NEWS' | 'LEARNING', take: number) => {
        const rows = await this.db.client.article.findMany({
          where: {
            status: 'PUBLISHED',
            deletedAt: null,
            publishedAt: { lte: now },
            categoryCode: {
              in: categories.filter((c) => c.channel === channel).map((c) => c.code),
            },
          },
          orderBy: [
            ...(channel === 'NEWS' ? [{ pinned: 'desc' as const }] : []),
            { publishedAt: 'desc' },
            { id: 'desc' },
          ],
          take,
        });
        return Promise.all(rows.map((row) => this.articles.card(row, lang)));
      };
      const [occupied, latestNews, latestLearning] = await Promise.all([
        this.eventManagement.occupied(events.map((e) => e.id)),
        news('NEWS', 6),
        news('LEARNING', 3),
      ]);
      return {
        upcomingEvents: await Promise.all(
          events.map((e) => this.events.card(e, lang, occupied.get(e.id) ?? 0, now)),
        ),
        latestNews,
        latestLearning,
        featuredExperts: experts.items,
        stats,
        partners,
        featuredWorks: (
          await this.review.works({ page: 1, pageSize: 6, featured: true, sort: 'latest' }, lang)
        ).items,
        currentVote: campaign
          ? {
              id: campaign.id,
              title: resolveText(campaign.title, lang, await this.db.client.locale.findMany())
                .value,
              phase: campaignPhase(campaign),
              endAt: campaign.endAt,
            }
          : null,
        topRanking: campaign
          ? (
              await this.rankings.view(
                { type: 'POPULAR', campaignId: campaign.id, page: 1, pageSize: 5 },
                lang,
              )
            ).entries.slice(0, 5)
          : [],
      };
    };
    if (authenticated) return { banners, hero, contentDoors, ...(await load()) };
    const clock = sha256(
      JSON.stringify([
        await this.events.clockKey(),
        await this.articleClock(),
        campaign ? [campaign.id, campaign.version, campaignPhase(campaign)] : null,
      ]),
    );
    const content = await this.cache.remember(
      '/home',
      { clock },
      lang,
      ['home', 'site', 'events', 'seasons', 'articles', 'experts', 'about', 'partners', 'fx'],
      60,
      load,
    );
    return { banners, hero, contentDoors, ...content };
  }
  private async articleClock() {
    const now = Date.now();
    const rows = await this.db.client.article.findMany({
      where: { status: 'PUBLISHED', deletedAt: null },
      select: { id: true, version: true, publishedAt: true },
      orderBy: { id: 'asc' },
    });
    return sha256(
      JSON.stringify(
        rows.map((a) => [
          a.id,
          a.version,
          a.publishedAt !== null && a.publishedAt.getTime() <= now,
        ]),
      ),
    );
  }
  async sitemap(authenticated = false) {
    if (authenticated) return this.loadSitemap();
    return this.cache.remember(
      '/sitemap',
      { clock: await this.articleClock() },
      '',
      [
        'site',
        'events',
        'articles',
        'products',
        'about',
        'experts',
        'pages',
        'seasons',
        'teams',
        'works',
      ],
      60,
      () => this.loadSitemap(),
    );
  }
  private async loadSitemap(): Promise<SitemapEntryDto[]> {
    const now = new Date(),
      db = this.db.client;
    const [events, articles, products, bases, experts, pages, seasons, locales] = await Promise.all(
      [
        db.event.findMany({
          where: { deletedAt: null, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
          select: { slug: true, name: true, updatedAt: true },
        }),
        db.article.findMany({
          where: { deletedAt: null, status: 'PUBLISHED', publishedAt: { lte: now } },
          select: { slug: true, title: true, updatedAt: true },
        }),
        db.product.findMany({
          where: { deletedAt: null, status: 'ON_SALE' },
          select: { slug: true, name: true, updatedAt: true },
        }),
        db.base.findMany({
          where: { deletedAt: null, status: 'PUBLISHED' },
          select: { slug: true, name: true, updatedAt: true },
        }),
        db.expert.findMany({
          where: { deletedAt: null, status: 'PUBLISHED' },
          select: { id: true, name: true, updatedAt: true },
        }),
        db.page.findMany({
          where: { currentVersion: { gt: 0 }, publishedAt: { lte: now } },
          select: { key: true, currentVersion: true },
        }),
        db.season.findMany({
          where: { deletedAt: null, status: 'PUBLISHED' },
          select: { year: true, name: true, updatedAt: true },
        }),
        db.locale.findMany({ where: { enabled: true }, select: { code: true } }),
      ],
    );
    const [teams, works] = await Promise.all([
      db.team.findMany({ where: { deletedAt: null, status: 'PUBLISHED' } }),
      db.work.findMany({
        where: { deletedAt: null, status: 'PUBLISHED', publishedAt: { lte: now } },
      }),
    ]);
    const enabled = new Set(locales.map((l) => l.code));
    const entries: SitemapEntryDto[] = [];
    const add = (type: SitemapEntryDto['type'], key: string, updatedAt: Date, title: unknown) =>
      entries.push({
        type,
        key,
        updatedAt,
        availableLocales: availableLocales(title).filter((l) => enabled.has(l)),
      });
    for (const r of teams) add('TEAM', r.slug, r.updatedAt, r.name);
    for (const r of works) add('WORK', r.id, r.updatedAt, r.title);
    for (const r of events) add('EVENT', r.slug, r.updatedAt, r.name);
    for (const r of articles) add('ARTICLE', r.slug, r.updatedAt, r.title);
    for (const r of products) add('PRODUCT', r.slug, r.updatedAt, r.name);
    for (const r of bases) add('BASE', r.slug, r.updatedAt, r.name);
    for (const r of experts) add('EXPERT', r.id, r.updatedAt, r.name);
    for (const r of seasons) add('SEASON', String(r.year), r.updatedAt, r.name);
    // Read only the current immutable version; unpublished edits must not change SEO entries.
    const snapshots = pages.length
      ? await db.pageVersion.findMany({
          where: {
            OR: pages.map((p) => ({ pageKey: p.key, versionNo: p.currentVersion })),
            publishedAt: { lte: now },
          },
        })
      : [];
    for (const r of snapshots) add('PAGE', r.pageKey, r.publishedAt, r.title);
    return entries.sort((a, b) => a.type.localeCompare(b.type) || a.key.localeCompare(b.key));
  }
}
