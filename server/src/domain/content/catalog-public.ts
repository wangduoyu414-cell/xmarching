import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Banner, Base, Expert, Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { Locale, LText, resolveText } from '../../common/i18n';
import { pageResult } from '../../common/pagination';
import { ContentPresentation, availableLocales, localizedInfo } from './presentation';
import { Pages } from './pages';
import { leaderTitle } from './leader-titles';
import { ExpertPublicQueryDto, ExpertDistributionDto } from './catalog-public.dto';
@Injectable()
export class PublicCatalog {
  constructor(
    private readonly db: Db,
    private readonly presentation: ContentPresentation,
    private readonly pages: Pages,
  ) {}
  private async country(code: string, lang: string, locales: Locale[]) {
    const row = await this.db.client.country.findUniqueOrThrow({ where: { code } });
    return { code, name: resolveText(row.name, lang, locales).value };
  }
  private async bannerTarget(row: Banner) {
    if (row.linkType === 'NONE' || !row.linkTarget) return null;
    if (row.linkType === 'URL') return row.linkTarget;
    if (row.linkType === 'PAGE') {
      const page = await this.db.client.page.findFirst({
        where: { key: row.linkTarget, currentVersion: { gt: 0 }, publishedAt: { lte: new Date() } },
        select: { key: true, currentVersion: true },
      });
      if (!page) return null;
      const published = await this.db.client.pageVersion.findFirst({
        where: {
          pageKey: page.key,
          versionNo: page.currentVersion,
          publishedAt: { lte: new Date() },
        },
        select: { id: true },
      });
      return published ? page.key : null;
    }
    if (row.linkType === 'WORK') {
      const work = await this.db.client.work.findFirst({
        where: {
          id: row.linkTarget,
          deletedAt: null,
          status: 'PUBLISHED',
          publishedAt: { lte: new Date() },
        },
        select: { id: true },
      });
      return work?.id ?? null;
    }
    // The three delegates differ only in status for this read; use explicit branches for typed filters.
    const target =
      row.linkType === 'ARTICLE'
        ? await this.db.client.article.findFirst({
            where: {
              id: row.linkTarget,
              deletedAt: null,
              status: 'PUBLISHED',
              publishedAt: { lte: new Date() },
            },
          })
        : row.linkType === 'EVENT'
          ? await this.db.client.event.findFirst({
              where: {
                id: row.linkTarget,
                deletedAt: null,
                status: { in: ['PUBLISHED', 'ARCHIVED'] },
              },
            })
          : await this.db.client.product.findFirst({
              where: { id: row.linkTarget, deletedAt: null, status: 'ON_SALE' },
            });
    return target?.slug ?? null;
  }
  async banners(lang: string, position: 'HOME_HERO' = 'HOME_HERO') {
    const now = new Date();
    const [rows, locales] = await Promise.all([
      this.db.client.banner.findMany({
        where: {
          position,
          enabled: true,
          deletedAt: null,
          AND: [
            { OR: [{ startAt: null }, { startAt: { lte: now } }] },
            { OR: [{ endAt: null }, { endAt: { gt: now } }] },
          ],
        },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.locale.findMany(),
    ]);
    const def = locales.find((l) => l.isDefault)!.code;
    return Promise.all(
      rows.map(async (row) => {
        const pic = async (v: Prisma.JsonValue) => {
          const map = v as LText;
          return this.presentation.image(map[lang] || map[def], lang, locales);
        };
        return {
          id: row.id,
          title: resolveText(row.title, lang, locales).value,
          subtitle: resolveText(row.subtitle, lang, locales).value,
          imagePc: await pic(row.imagePc),
          imageMobile: await pic(row.imageMobile),
          link: {
            type: row.linkType,
            target: await this.bannerTarget(row),
            openInNewTab: row.openInNewTab,
          },
          ...localizedInfo(row.title, lang, locales),
        };
      }),
    );
  }
  async partners(lang: string) {
    const [rows, locales] = await Promise.all([
      this.db.client.partner.findMany({
        where: { enabled: true, deletedAt: null },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.locale.findMany(),
    ]);
    return Promise.all(
      rows.map(async (r) => ({
        id: r.id,
        name: resolveText(r.name, lang, locales).value,
        logo: await this.presentation.image(r.logoFileId, lang, locales),
        url: r.url,
      })),
    );
  }
  async stats(lang: string) {
    const [rows, locales] = await Promise.all([
      this.db.client.aboutStat.findMany({
        where: { enabled: true, deletedAt: null },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.locale.findMany(),
    ]);
    return rows.map((r) => ({ label: resolveText(r.label, lang, locales).value, value: r.value }));
  }
  private async baseCard(row: Base, lang: string, locales: Locale[]) {
    return {
      id: row.id,
      slug: row.slug,
      name: resolveText(row.name, lang, locales).value,
      region: resolveText(row.region, lang, locales).value,
      summary: resolveText(row.summary, lang, locales).value,
      cover: await this.presentation.image(row.coverFileId, lang, locales),
      ...localizedInfo(row.name, lang, locales),
    };
  }
  async bases(lang: string) {
    const [rows, locales] = await Promise.all([
      this.db.client.base.findMany({
        where: { deletedAt: null, status: 'PUBLISHED' },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.locale.findMany(),
    ]);
    return Promise.all(rows.map((r) => this.baseCard(r, lang, locales)));
  }
  async base(key: string, lang: string, preview = false) {
    const row = await this.db.client.base.findFirst({
      where: { ...(preview ? { id: key } : { slug: key, status: 'PUBLISHED' }), deletedAt: null },
    });
    if (!row) throw new BizException('NOT_FOUND');
    const locales = await this.db.client.locale.findMany();
    return {
      ...(await this.baseCard(row, lang, locales)),
      content: resolveText(row.content, lang, locales).value,
      address: resolveText(row.address, lang, locales).value,
      gallery: (
        await Promise.all(
          (row.gallery as string[]).map((id) => this.presentation.image(id, lang, locales)),
        )
      ).filter((x) => x !== null),
      lat: row.lat === null ? null : Number(row.lat),
      lng: row.lng === null ? null : Number(row.lng),
      availableLocales: availableLocales(row.name),
    };
  }
  async leaders(lang: string) {
    const [rows, locales] = await Promise.all([
      this.db.client.leader.findMany({
        where: { enabled: true, deletedAt: null },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.locale.findMany(),
    ]);
    return Promise.all(
      rows.map(async (r) => ({
        id: r.id,
        name: resolveText(r.name, lang, locales).value,
        avatar: await this.presentation.image(r.avatarFileId, lang, locales),
        country: await this.country(r.country, lang, locales),
        position: r.position,
        positionLabel:
          resolveText(r.positionLabel, lang, locales).value || leaderTitle(r.position, lang),
        region: resolveText(r.region, lang, locales).value,
        regionCode: r.regionCode,
        bio: resolveText(r.bio, lang, locales).value,
        ...localizedInfo(r.name, lang, locales),
      })),
    );
  }
  async about(lang: string) {
    const page = await this.db.client.page.findUnique({ where: { key: 'ABOUT_INTRO' } });
    const [stats, bases, leaders, intro] = await Promise.all([
      this.stats(lang),
      this.bases(lang),
      this.leaders(lang),
      page?.currentVersion ? this.pages.publicView('ABOUT_INTRO', lang) : null,
    ]);
    return { intro, stats, bases, leaders };
  }
  async specialties(lang: string) {
    const [rows, locales] = await Promise.all([
      this.db.client.expertSpecialty.findMany({
        where: { enabled: true },
        orderBy: [{ sort: 'asc' }, { code: 'asc' }],
      }),
      this.db.client.locale.findMany(),
    ]);
    return rows.map((r) => ({
      code: r.code,
      name: resolveText(r.name, lang, locales).value,
      track: r.track,
    }));
  }
  private async expertCard(row: Expert, lang: string, locales: Locale[]) {
    const specialties = await this.db.client.expertSpecialty.findMany({
      where: { code: { in: row.specialties as string[] } },
      orderBy: [{ sort: 'asc' }, { code: 'asc' }],
    });
    return {
      id: row.id,
      name: resolveText(row.name, lang, locales).value,
      photo: await this.presentation.image(row.photoFileId, lang, locales),
      country: await this.country(row.country, lang, locales),
      city: resolveText(row.city, lang, locales).value,
      specialties: specialties.map((r) => ({
        code: r.code,
        name: resolveText(r.name, lang, locales).value,
      })),
      title: resolveText(row.title, lang, locales).value,
      featured: row.featured,
      ...localizedInfo(row.name, lang, locales),
    };
  }
  async experts(q: ExpertPublicQueryDto, lang: string) {
    const where: Prisma.ExpertWhereInput = {
      status: 'PUBLISHED',
      deletedAt: null,
      featured: q.featured,
      country: q.country,
      ...(q.specialty ? { specialties: { array_contains: [q.specialty] } } : {}),
    };
    const [rows, total, locales] = await Promise.all([
      this.db.client.expert.findMany({
        where,
        orderBy: [{ featured: 'desc' }, { sort: 'asc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.expert.count({ where }),
      this.db.client.locale.findMany(),
    ]);
    return pageResult(
      await Promise.all(rows.map((r) => this.expertCard(r, lang, locales))),
      total,
      q,
    );
  }
  async expert(id: string, lang: string, preview = false) {
    const row = await this.db.client.expert.findFirst({
      where: { id, deletedAt: null, ...(preview ? {} : { status: 'PUBLISHED' }) },
    });
    if (!row) throw new BizException('NOT_FOUND');
    const locales = await this.db.client.locale.findMany();
    return {
      ...(await this.expertCard(row, lang, locales)),
      bio: resolveText(row.bio, lang, locales).value,
      availableLocales: availableLocales(row.name),
    };
  }
  async distribution(lang: string) {
    const [rows, locales, countries] = await Promise.all([
      this.db.client.expert.findMany({
        where: { status: 'PUBLISHED', deletedAt: null },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.locale.findMany(),
      this.db.client.country.findMany(),
    ]);
    const groups = new Map<string, ExpertDistributionDto['points'][number]>();
    for (const row of rows) {
      const country = countries.find((c) => c.code === row.country)!;
      const fallback = row.lat === null || row.lng === null,
        city = fallback ? '' : resolveText(row.city, lang, locales).value;
      const key = JSON.stringify([row.country, city]);
      let point = groups.get(key);
      if (!point) {
        point = {
          country: { code: country.code, name: resolveText(country.name, lang, locales).value },
          city,
          lat: Number(fallback ? country.lat : row.lat),
          lng: Number(fallback ? country.lng : row.lng),
          count: 0,
          experts: [],
        };
        groups.set(key, point);
      }
      const photo = await this.presentation.image(row.photoFileId, lang, locales);
      if (!photo) throw new BizException('FILE_NOT_READY');
      point.count++;
      point.experts.push({ id: row.id, name: resolveText(row.name, lang, locales).value, photo });
    }
    return {
      totalExperts: rows.length,
      totalCountries: new Set(rows.map((r) => r.country)).size,
      points: [...groups.values()],
    };
  }
}
