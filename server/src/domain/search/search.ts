import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Meilisearch, EnqueuedTaskPromise, Settings as MeiliSettings } from 'meilisearch';
import sanitizeHtml from 'sanitize-html';
import type { Locale } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { Env } from '../../config/env';
import { RedisStore } from '../../infra/redis';
import { Jobs } from '../../jobs/jobs';
import { Notifications } from '../notifications/notifications';
import { ContentPresentation } from '../content/presentation';
import { resolveText } from '../../common/i18n';
import { TaggedCache } from '../../common/redis-tools';
import { BizException } from '../../common/errors/biz.exception';
import { logger } from '../../common/logging';
import { SearchQueryDto, SearchType, SEARCH_TYPES, GRAPH_SEARCH_TYPES } from './search.dto';
import { GraphAccess } from '../ecosystem/graph-access';
import { searchSynonyms } from '../ecosystem/community-terms';
export const escapeSearchHtml = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export const searchHighlight = (s: string, open: string, close: string) =>
  escapeSearchHtml(s).replaceAll(open, '<mark>').replaceAll(close, '</mark>');
const plain = (s: string) =>
  sanitizeHtml(s, { allowedTags: [], allowedAttributes: {} }).replace(
    /&(?:amp|lt|gt|quot|#39);/g,
    (e) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })[e]!,
  );
interface SearchDocument extends Record<string, unknown> {
  id: string;
  type: SearchType;
  entityId: string;
  slug: string;
  category: string | null;
  title: string;
  summary: string;
  body: string;
  tags: string[];
  date: number;
  cover: string | null;
  coverFileId: string | null;
  isFallback: boolean;
  categoryId?: string;
  inStock?: boolean;
}
@Injectable()
export class Search implements OnApplicationBootstrap {
  readonly client: Meilisearch;
  readonly prefix: string;
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly jobs: Jobs,
    private readonly presentation: ContentPresentation,
    private readonly redis: RedisStore,
    private readonly cache: TaggedCache,
    private readonly notifications: Notifications,
    private readonly graph: GraphAccess,
  ) {
    this.client = new Meilisearch({
      host: env.get('MEILI_HOST'),
      apiKey: env.get('MEILI_MASTER_KEY'),
      timeout: 5000,
      defaultWaitOptions: { timeout: 30000, interval: 50 },
    });
    // Test content must never overwrite the local development site's indexes.
    this.prefix = env.get('NODE_ENV') === 'test' ? 'test_content_' : 'content_';
    jobs.register('search.sync', async (data) => {
      const p = data as { type: SearchType; id: string };
      if (!SEARCH_TYPES.includes(p.type) || typeof p.id !== 'string')
        throw new Error('Invalid search job');
      await this.sync(p.type, p.id);
    });
    jobs.register('search.rebuild', () => this.rebuild());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('search.rebuild', '0 3 * * *');
  }
  async enqueue(type: SearchType, id: string) {
    return this.jobs.kick('search.sync', { type, id });
  }
  async requestRebuild() {
    return this.jobs.kick('search.rebuild');
  }
  private async completed(task: EnqueuedTaskPromise) {
    const result = await task.waitTask();
    if (result.status !== 'succeeded') throw new Error('Search task failed: ' + result.error?.code);
  }
  private async alert() {
    logger.error({ service: 'search' }, 'Search upstream unavailable');
    if (await this.redis.client.set('search-alert', '1', 'EX', 600, 'NX'))
      await this.notifications.adminAlert('Search upstream unavailable');
  }
  private async guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      await this.alert().catch(() => undefined);
      throw error;
    }
  }
  // A DB row lock serializes all index mutations across workers/processes. Content writes
  // never take this lock; their queued sync always re-reads the latest committed source.
  private async exclusive<T>(work: () => Promise<T>): Promise<T> {
    return this.guarded(() =>
      this.db.client.$transaction(
        async (tx) => {
          // Acquire an exclusive lock immediately. INSERT IGNORE first takes a shared
          // duplicate-key lock and concurrent upgrades to FOR UPDATE can deadlock.
          await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES ('search-index',0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=value`;
          return work();
        },
        { isolationLevel: 'ReadCommitted', timeout: 600000, maxWait: 10000 },
      ),
    );
  }
  private async synonyms() {
    const terms = await this.db.client.communityTerm.findMany({ orderBy: { id: 'asc' } });
    const linkedIds = terms.flatMap((term) => (term.glossaryTermId ? [term.glossaryTermId] : []));
    const rows = linkedIds.length
      ? await this.db.client.glossaryTerm.findMany({
          where: { enabled: true, id: { in: linkedIds } },
          select: { id: true, term: true, translations: true },
        })
      : [];
    const glossary = new Map(rows.map((row) => [row.id, row]));
    return searchSynonyms(
      terms.map((t) => {
        const linked = t.glossaryTermId ? glossary.get(t.glossaryTermId) : undefined;
        return [
          t.term,
          ...(t.synonyms as string[]),
          ...(linked
            ? [linked.term, ...Object.values(linked.translations as Record<string, string>)]
            : []),
        ];
      }),
    );
  }
  private settings(lang: string, synonyms: Record<string, string[]>): MeiliSettings {
    const languages: Record<string, string> = {
      'zh-CN': 'cmn',
      'zh-TW': 'cmn',
      en: 'eng',
      ja: 'jpn',
      ko: 'kor',
      fr: 'fra',
      de: 'deu',
      es: 'spa',
      pt: 'por',
      ru: 'rus',
      ar: 'ara',
      th: 'tha',
      vi: 'vie',
      id: 'ind',
      it: 'ita',
      nl: 'nld',
    };
    return {
      synonyms,
      searchableAttributes: ['title', 'summary', 'tags', 'body'],
      filterableAttributes: ['id', 'type', 'category', 'categoryId', 'inStock'],
      sortableAttributes: ['date'],
      pagination: { maxTotalHits: 50000 },
      localizedAttributes: languages[lang]
        ? [
            {
              attributePatterns: ['title', 'summary', 'tags', 'body'],
              locales: [
                languages[lang] as NonNullable<
                  MeiliSettings['localizedAttributes']
                >[number]['locales'][number],
              ],
            },
          ]
        : [],
    };
  }
  private async ensure(uid: string, lang: string, synonyms: Record<string, string[]>) {
    const expected = this.settings(lang, synonyms);
    let actual: MeiliSettings | null = null;
    try {
      actual = await this.client.index(uid).getSettings();
    } catch (e) {
      if ((e as { cause?: { code?: string } }).cause?.code !== 'index_not_found') throw e;
      await this.completed(this.client.createIndex(uid, { primaryKey: 'id' }));
    }
    // Recover an index whose creation succeeded but settings task failed. Compare only
    // settings owned here so unrelated engine defaults do not trigger needless rewrites.
    if (
      !actual ||
      Object.entries(expected).some(
        ([key, value]) =>
          JSON.stringify(actual![key as keyof MeiliSettings]) !== JSON.stringify(value),
      )
    )
      await this.completed(this.client.index(uid).updateSettings(expected));
  }
  private async graphVisibleIds(type: SearchType, ids?: string[]): Promise<string[]> {
    if (ids?.length === 0) return [];
    const db = this.db.client;
    if (!(await db.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled) return [];
    const where = {
      deletedAt: null,
      mergedIntoId: null,
      status: 'PUBLISHED',
      ...(ids ? { id: { in: ids } } : {}),
    };
    if (type === 'TEAM')
      return (
        await db.team.findMany({ where: { ...where, status: 'PUBLISHED' }, select: { id: true } })
      ).map((r) => r.id);
    if (type === 'SHOW') {
      const teams = await db.team.findMany({
        where: { deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
        select: { id: true },
      });
      return (
        await db.show.findMany({
          where: { ...where, teamId: { in: teams.map((t) => t.id) } },
          select: { id: true },
        })
      ).map((r) => r.id);
    }
    if (type === 'ORG') {
      if (!(await db.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled)
        return [];
      return (await db.organization.findMany({ where, select: { id: true } })).map((r) => r.id);
    }
    const rows = await db.person.findMany({
      where: { ...where, visibility: 'PUBLIC', isMinor: false },
    });
    const visible: string[] = [];
    for (const row of rows) if (await this.graph.personPublic(db, row)) visible.push(row.id);
    return visible;
  }
  async documents(type: SearchType, lang: string, ids?: string[], languages?: Locale[]) {
    if (ids?.length === 0) return [];
    const common = { deletedAt: null, ...(ids ? { id: { in: ids } } : {}) },
      locales = languages ?? (await this.db.client.locale.findMany()),
      docs: SearchDocument[] = [];
    const text = (value: unknown) => resolveText(value, lang, locales).value;
    const image = async (id: string | null) =>
      (await this.presentation.image(id, lang, locales))?.url ?? null;
    if (type === 'ARTICLE')
      for (const row of await this.db.client.article.findMany({
        where: { ...common, status: 'PUBLISHED', publishedAt: { lte: new Date() } },
      })) {
        const title = resolveText(row.title, lang, locales);
        docs.push({
          id: type + '_' + row.id,
          type,
          entityId: row.id,
          slug: row.slug,
          category: row.categoryCode,
          title: title.value,
          summary: text(row.summary),
          body: plain(text(row.content)).slice(0, 5000),
          tags: row.tags as string[],
          date: Math.floor(row.publishedAt!.getTime() / 1000),
          cover: await image(row.coverFileId),
          coverFileId: row.coverFileId,
          isFallback: title.locale !== lang,
        });
      }
    if (type === 'EVENT')
      for (const row of await this.db.client.event.findMany({
        where: { ...common, status: 'PUBLISHED' },
      })) {
        const title = resolveText(row.name, lang, locales);
        docs.push({
          id: type + '_' + row.id,
          type,
          entityId: row.id,
          slug: row.slug,
          category: null,
          title: title.value,
          summary: text(row.summary),
          body: plain(text(row.description)).slice(0, 5000),
          tags: [],
          date: Math.floor(row.startAt.getTime() / 1000),
          cover: await image(row.coverFileId),
          coverFileId: row.coverFileId,
          isFallback: title.locale !== lang,
        });
      }
    if (type === 'EXPERT')
      for (const row of await this.db.client.expert.findMany({
        where: { ...common, status: 'PUBLISHED' },
      })) {
        const name = resolveText(row.name, lang, locales);
        docs.push({
          id: type + '_' + row.id,
          type,
          entityId: row.id,
          slug: row.id,
          category: null,
          title: name.value,
          summary: text(row.title),
          body: plain(text(row.bio)).slice(0, 5000),
          tags: [],
          date: Math.floor(row.createdAt.getTime() / 1000),
          cover: await image(row.photoFileId),
          coverFileId: row.photoFileId,
          isFallback: name.locale !== lang,
        });
      }
    if (type === 'PRODUCT')
      for (const row of await this.db.client.product.findMany({
        where: { ...common, status: 'ON_SALE' },
      })) {
        const title = resolveText(row.name, lang, locales),
          coverFileId = (row.images as string[])[0] ?? null;
        docs.push({
          id: type + '_' + row.id,
          type,
          entityId: row.id,
          slug: row.slug,
          category: null,
          title: title.value,
          summary: text(row.subtitle),
          body: plain(text(row.description)).slice(0, 5000),
          tags: row.badges as string[],
          date: Math.floor(row.createdAt.getTime() / 1000),
          cover: await image(coverFileId),
          coverFileId,
          isFallback: title.locale !== lang,
          categoryId: row.categoryId,
          inStock: !!(await this.db.client.productSku.count({
            where: { productId: row.id, enabled: true, stock: { gt: 0 } },
          })),
        });
      }
    if ((GRAPH_SEARCH_TYPES as readonly string[]).includes(type)) {
      const where = { id: { in: await this.graphVisibleIds(type, ids) } };
      const rows =
        type === 'TEAM'
          ? (await this.db.client.team.findMany({ where })).map((r) => ({
              ...r,
              title: r.name,
              summary: r.intro,
              fileId: r.logoFileId,
            }))
          : type === 'SHOW'
            ? (await this.db.client.show.findMany({ where })).map((r) => ({
                ...r,
                slug: r.id,
                summary: r.description,
                fileId: r.coverFileId,
              }))
            : type === 'ORG'
              ? (await this.db.client.organization.findMany({ where })).map((r) => ({
                  ...r,
                  title: r.name,
                  summary: r.intro,
                  fileId: r.logoFileId,
                }))
              : (await this.db.client.person.findMany({ where })).map((r) => ({
                  ...r,
                  title: { 'zh-CN': r.displayName, ...((r.names as object) ?? {}) },
                  summary: r.bio,
                  fileId: r.avatarFileId,
                }));
      for (const row of rows) {
        const title = resolveText(row.title, lang, locales),
          summary = plain(text(row.summary));
        docs.push({
          id: type + '_' + row.id,
          type,
          entityId: row.id,
          slug: row.slug,
          category: null,
          title: title.value,
          summary: summary.slice(0, 300),
          body: summary.slice(0, 5000),
          tags: [],
          date: Math.floor(row.createdAt.getTime() / 1000),
          cover: await image(row.fileId),
          coverFileId: row.fileId,
          isFallback: title.locale !== lang,
        });
      }
    }
    return docs;
  }
  async sync(type: SearchType, id: string) {
    await this.exclusive(async () => {
      const locales = await this.db.client.locale.findMany();
      const synonyms = await this.synonyms();
      const pending: EnqueuedTaskPromise[] = [];
      // 顺序提交后再核对每个任务，避免为每种语言单独空等轮询周期。
      for (const locale of locales) {
        if (!locale.enabled) continue;
        const uid = this.prefix + locale.code;
        await this.ensure(uid, locale.code, synonyms);
        const docs = await this.documents(type, locale.code, [id], locales);
        const index = this.client.index(uid);
        const task = docs.length
          ? index.addDocuments(docs)
          : index.deleteDocument(type + '_' + id.toUpperCase());
        await task;
        pending.push(task);
      }
      for (const task of pending) await this.completed(task);
    });
    await this.cache.invalidate(['search', 'products']);
  }
  async rebuild() {
    await this.exclusive(async () => {
      const languages = await this.db.client.locale.findMany(),
        locales = languages.filter((locale) => locale.enabled),
        synonyms = await this.synonyms(),
        suffix = randomUUID().replaceAll('-', ''),
        staging: string[] = [];
      try {
        const swaps: { indexes: [string, string]; rename: boolean }[] = [];
        for (const locale of locales) {
          const live = this.prefix + locale.code,
            temp = live + '_build_' + suffix;
          staging.push(temp);
          await this.ensure(live, locale.code, synonyms);
          await this.ensure(temp, locale.code, synonyms);
          for (const type of SEARCH_TYPES) {
            const docs = await this.documents(type, locale.code, undefined, languages);
            for (let i = 0; i < docs.length; i += 500)
              await this.completed(this.client.index(temp).addDocuments(docs.slice(i, i + 500)));
          }
          swaps.push({ indexes: [live, temp], rename: false });
        }
        if (swaps.length) await this.completed(this.client.swapIndexes(swaps));
        const indexes = await this.client.getIndexes({ limit: 1000 }),
          active = new Set(locales.map((l) => this.prefix + l.code));
        for (const index of indexes.results)
          if (index.uid.startsWith(this.prefix) && !active.has(index.uid))
            await this.completed(this.client.deleteIndex(index.uid));
      } catch (error) {
        for (const uid of staging)
          await this.completed(this.client.deleteIndex(uid)).catch(() => undefined);
        throw error;
      }
    });
    await this.cache.invalidate(['search', 'products']);
  }
  private async find(
    q: { q: string; page: number; pageSize: number; type?: SearchType; category?: string },
    lang: string,
    categoryId?: string,
  ) {
    // A short shared circuit breaker avoids waiting on a failed search server for every visitor.
    if (await this.redis.client.get('search:unavailable').catch(() => null))
      throw this.unavailable();
    const filter: string[] = [];
    if (q.type) filter.push('type = ' + JSON.stringify(q.type));
    if (q.category)
      filter.push(
        'category IN [' +
          q.category
            .split(',')
            .map((c) => JSON.stringify(c))
            .join(',') +
          ']',
      );
    if (categoryId) filter.push('categoryId = ' + JSON.stringify(categoryId));
    const marker = 'hl' + randomUUID().replaceAll('-', ''),
      open = marker + 'a',
      close = marker + 'b';
    try {
      // Filter current visibility in the engine as well, so totals/facets cannot reveal
      // private archives while a queued index removal is still pending.
      if (!q.type || (GRAPH_SEARCH_TYPES as readonly string[]).includes(q.type)) {
        const allowed: string[] = [];
        for (const type of GRAPH_SEARCH_TYPES)
          if (!q.type || q.type === type)
            allowed.push(...(await this.graphVisibleIds(type)).map((id) => type + '_' + id));
        const archives = allowed.length
          ? 'id IN [' + allowed.map((id) => JSON.stringify(id)).join(',') + ']'
          : 'id = "__no_public_archive__"';
        filter.push(
          q.type
            ? archives
            : '(type IN ["ARTICLE","EVENT","PRODUCT","EXPERT"] OR ' + archives + ')',
        );
      }
      const result = await this.client.index<SearchDocument>(this.prefix + lang).search(q.q, {
        page: q.page,
        hitsPerPage: q.pageSize,
        filter,
        facets: ['type', 'category'],
        attributesToHighlight: ['title', 'summary'],
        highlightPreTag: open,
        highlightPostTag: close,
      });
      return { result, open, close };
    } catch {
      await this.redis.client.set('search:unavailable', '1', 'EX', 30).catch(() => undefined);
      await this.alert().catch(() => undefined);
      throw this.unavailable();
    }
  }
  private unavailable() {
    return new BizException(
      'UPSTREAM_UNAVAILABLE',
      503,
      {
        reason: 'SEARCH_UNAVAILABLE',
        fallbackPaths: ['/'],
      },
      30,
    );
  }
  async productIds(
    q: { q: string; page: number; pageSize: number; category?: string },
    lang: string,
  ) {
    const category = q.category
      ? await this.db.client.productCategory.findFirst({
          where: { slug: q.category, deletedAt: null },
        })
      : null;
    if (q.category && !category) return { ids: [], total: 0 };
    const { result } = await this.find(
      { ...q, type: 'PRODUCT', category: undefined },
      lang,
      category?.id,
    );
    return { ids: result.hits.map((h) => h.entityId), total: result.totalHits ?? 0 };
  }
  async query(q: SearchQueryDto, lang: string) {
    if (q.type && !(SEARCH_TYPES as readonly string[]).includes(q.type))
      throw new BizException('VALIDATION_FAILED');
    const { result, open, close } = await this.find(
        { ...q, type: q.type as SearchType | undefined },
        lang,
      ),
      locales = await this.db.client.locale.findMany(),
      categories = await this.db.client.articleCategory.findMany();
    const visible = new Map<string, SearchDocument>();
    // Re-read visibility before returning any indexed content (a queued removal may not have run yet).
    for (const type of SEARCH_TYPES)
      for (const doc of await this.documents(
        type,
        lang,
        result.hits.filter((h) => h.type === type).map((h) => h.entityId),
      ))
        visible.set(doc.id, doc);
    const items = [];
    for (const hit of result.hits) {
      const doc = visible.get(hit.id);
      if (!doc) continue;
      const cat = categories.find((c) => c.code === doc.category),
        highlight: Record<string, string> = {};
      for (const field of ['title', 'summary'] as const) {
        const value = hit._formatted?.[field];
        // Do not return old indexed wording after an edit; escaped current text is a safe fallback.
        highlight[field] =
          typeof value === 'string' && hit[field] === doc[field]
            ? searchHighlight(value, open, close)
            : escapeSearchHtml(doc[field]);
      }
      items.push({
        type: doc.type,
        id: doc.entityId,
        slug: doc.slug,
        title: doc.title,
        summary: doc.summary,
        highlight,
        category: cat
          ? {
              code: cat.code,
              channel: cat.channel,
              name: resolveText(cat.name, lang, locales).value,
            }
          : null,
        date: doc.type === 'EXPERT' ? null : new Date(doc.date * 1000).toISOString(),
        cover: await this.presentation.image(doc.coverFileId, lang, locales),
        isFallback: doc.isFallback,
      });
    }
    return {
      items,
      total: result.totalHits ?? 0,
      page: q.page,
      pageSize: q.pageSize,
      facets: {
        types: result.facetDistribution?.type ?? {},
        categories: result.facetDistribution?.category ?? {},
      },
    };
  }
}
