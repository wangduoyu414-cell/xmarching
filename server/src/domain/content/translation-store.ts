import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Article, Page, Prisma } from '../../generated/prisma/client';
import { articleDraftFields, readArticleDraft } from './article-draft';
import { rememberArticle } from './article-versions';
import { articleLocation, invalidateDecisions } from './editorial';
import { BizException } from '../../common/errors/biz.exception';
import { LText } from '../../common/i18n';
import { Jobs } from '../../jobs/jobs';
export const TRANSLATABLE = {
  ARTICLE: {
    model: 'article',
    table: 'articles',
    fields: ['title', 'summary', 'content', 'seo.title', 'seo.description', 'activity.location'],
    required: ['title', 'content'],
    rich: ['content'],
  },
  ARTICLE_CATEGORY: {
    model: 'articleCategory',
    table: 'article_categories',
    key: 'code',
    fields: ['name'],
    required: ['name'],
  },
  PAGE: {
    model: 'page',
    table: 'pages',
    key: 'key',
    fields: ['title', 'content'],
    required: ['title', 'content'],
    rich: ['content'],
  },
  SEASON: {
    model: 'season',
    table: 'seasons',
    fields: ['name', 'notice', 'scheduleNote'],
    required: ['name'],
    rich: ['notice'],
  },
  EVENT: {
    model: 'event',
    table: 'events',
    fields: [
      'name',
      'summary',
      'description',
      'city',
      'venue.name',
      'venue.address',
      'divisions[].name',
      'feeNote',
      'notes',
      'organizer',
      'seo.title',
      'seo.description',
    ],
    required: ['name'],
    rich: ['description', 'notes'],
  },
  BANNER: { model: 'banner', table: 'banners', fields: ['title', 'subtitle'], required: [] },
  PARTNER: { model: 'partner', table: 'partners', fields: ['name'], required: ['name'] },
  ABOUT_STAT: { model: 'aboutStat', table: 'about_stats', fields: ['label'], required: ['label'] },
  BASE: {
    model: 'base',
    table: 'bases',
    fields: ['name', 'region', 'summary', 'content', 'address'],
    required: ['name'],
    rich: ['content'],
  },
  LEADER: {
    model: 'leader',
    table: 'leaders',
    fields: ['name', 'positionLabel', 'region', 'bio'],
    required: ['name'],
  },
  EXPERT: {
    model: 'expert',
    table: 'experts',
    fields: ['name', 'city', 'title', 'bio'],
    required: ['name'],
    rich: ['bio'],
  },
  EXPERT_SPECIALTY: {
    model: 'expertSpecialty',
    table: 'expert_specialties',
    key: 'code',
    fields: ['name'],
    required: ['name'],
  },
  MEMBERSHIP_LEVEL: {
    model: 'membershipLevel',
    table: 'membership_levels',
    fields: ['name', 'description'],
    required: ['name'],
    rich: ['description'],
  },
  PRODUCT_CATEGORY: {
    model: 'productCategory',
    table: 'product_categories',
    fields: ['name'],
    required: ['name'],
  },
  PRODUCT: {
    model: 'product',
    table: 'products',
    fields: [
      'name',
      'subtitle',
      'description',
      'specs[].name',
      'specs[].values[].name',
      'seo.title',
      'seo.description',
    ],
    required: ['name'],
    rich: ['description'],
  },
  CUSTOMER_SERVICE: {
    model: 'customerService',
    table: 'customer_services',
    fields: ['name', 'workingHours', 'autoReply'],
    required: ['name'],
  },
  CURRENCY: {
    model: 'currency',
    table: 'currencies',
    key: 'code',
    fields: ['name'],
    required: ['name'],
  },
  COUNTRY: {
    model: 'country',
    table: 'countries',
    key: 'code',
    fields: ['name'],
    required: ['name'],
  },
  TEAM: {
    model: 'team',
    table: 'teams',
    fields: ['name', 'city', 'intro'],
    required: ['name'],
    rich: ['intro'],
  },
  WORK: { model: 'work', table: 'works', fields: ['title', 'description'], required: ['title'] },
  VOTE_CAMPAIGN: {
    model: 'voteCampaign',
    table: 'vote_campaigns',
    fields: ['title', 'description'],
    required: ['title'],
    rich: ['description'],
  },
  COURSE: {
    model: 'course',
    table: 'courses',
    fields: ['title', 'summary', 'description'],
    required: ['title'],
    rich: ['description'],
  },
  LESSON: { model: 'lesson', table: 'lessons', fields: ['title', 'summary'], required: ['title'] },
} as const;
export type TranslatableType = keyof typeof TRANSLATABLE;
export interface TranslationDefinition {
  model: string;
  table: string;
  key?: string;
  fields: readonly string[];
  required: readonly string[];
  rich?: readonly string[];
}
export type ContentRow = Record<string, unknown> & {
  updatedAt: Date;
  translationMeta: Prisma.JsonValue | null;
};
// The dynamic boundary is restricted to the above immutable registry, never request-selected table or field names.
interface Delegate {
  findUnique(args: object): Promise<ContentRow | null>;
  findMany(args: object): Promise<ContentRow[]>;
  update(args: object): Promise<ContentRow>;
}
export interface TextField {
  pattern: string;
  path: (string | number)[];
  value: LText;
  rich: boolean;
}
export function textFields(
  row: Record<string, unknown>,
  definition: TranslationDefinition,
): TextField[] {
  const result: TextField[] = [];
  for (const pattern of definition.fields) {
    const visit = (value: unknown, parts: string[], path: (string | number)[]) => {
      if (!parts.length) {
        result.push({
          pattern,
          path,
          value:
            value && typeof value === 'object' && !Array.isArray(value) ? (value as LText) : {},
          rich: definition.rich?.includes(pattern) ?? false,
        });
        return;
      }
      if (!value || typeof value !== 'object') return;
      const [part, ...rest] = parts,
        array = part.endsWith('[]'),
        name = array ? part.slice(0, -2) : part;
      const child = (value as Record<string, unknown>)[name];
      if (array) {
        if (Array.isArray(child))
          child.forEach((item, index) => visit(item, rest, [...path, name, index]));
      } else visit(child, rest, [...path, name]);
    };
    visit(row, pattern.split('.'), []);
  }
  return result;
}
export function translatedColumns(
  row: ContentRow,
  fields: { field: TextField; locale: string; text: string }[],
) {
  const data: Record<string, unknown> = {};
  for (const { field, locale, text } of fields) {
    const top = String(field.path[0]);
    if (!(top in data)) data[top] = structuredClone(row[top] ?? {});
    let node = data as Record<string | number, unknown>;
    for (const part of field.path.slice(0, -1)) {
      if (node[part] === null || node[part] === undefined) node[part] = {};
      node = node[part] as Record<string | number, unknown>;
    }
    const leaf = field.path.at(-1)!;
    node[leaf] = { ...((node[leaf] ?? {}) as LText), [locale]: text };
  }
  return data;
}
@Injectable()
export class TranslationStore {
  constructor(
    private readonly db: Db,
    private readonly jobs: Jobs,
  ) {}
  definition(type: TranslatableType): TranslationDefinition {
    if (!Object.hasOwn(TRANSLATABLE, type)) throw new BizException('VALIDATION_FAILED');
    return TRANSLATABLE[type];
  }
  private delegate(type: TranslatableType, tx: Prisma.TransactionClient = this.db.client) {
    return (tx as unknown as Record<string, Delegate>)[this.definition(type).model];
  }
  async get(type: TranslatableType, id: string, tx: Prisma.TransactionClient = this.db.client) {
    const row = await this.delegate(type, tx).findUnique({
      where: { [this.definition(type).key ?? 'id']: id },
    });
    if (!row || row.deletedAt) throw new BizException('NOT_FOUND');
    return row;
  }
  async lock(type: TranslatableType, id: string, tx: Prisma.TransactionClient) {
    const def = this.definition(type);
    await tx.$queryRaw(
      Prisma.sql`SELECT ${Prisma.raw('`' + (def.key ?? 'id') + '`')} FROM ${Prisma.raw('`' + def.table + '`')} WHERE ${Prisma.raw('`' + (def.key ?? 'id') + '`')}=${id} FOR UPDATE`,
    );
    return this.get(type, id, tx);
  }
  async write(
    type: TranslatableType,
    id: string,
    row: ContentRow,
    data: Record<string, unknown>,
    tx: Prisma.TransactionClient,
    actor: string | null = null,
  ) {
    if (
      type === 'ARTICLE' &&
      row.status === 'SCHEDULED' &&
      Object.keys(data).some((key) => key !== 'translationMeta')
    )
      throw new Error('CONCURRENT_EDIT');
    if (
      type === 'ARTICLE' &&
      row.status === 'PUBLISHED' &&
      Object.keys(data).some((key) => key !== 'translationMeta')
    ) {
      // A translation job may finish after a human has edited the pending revision.
      // Merge only its changed keys and never overwrite an editor's pending text.
      const old = row as unknown as Article;
      const draft = readArticleDraft(old);
      if (draft.fields && draft.baseVersion !== old.version) throw new Error('CONCURRENT_EDIT');
      const fields = structuredClone(draft.fields ?? articleDraftFields(old));
      const location = structuredClone(draft.location ?? articleLocation(old));
      const pending = textFields({ ...fields, activity: { location } }, TRANSLATABLE.ARTICLE);
      const live = textFields(row, TRANSLATABLE.ARTICLE);
      for (const next of textFields({ ...row, ...data }, TRANSLATABLE.ARTICLE)) {
        const current = live.find((f) => f.pattern === next.pattern)!;
        const target = pending.find((f) => f.pattern === next.pattern)!;
        for (const [code, value] of Object.entries(next.value)) {
          if (value === current.value[code]) continue;
          if (target.value[code] !== current.value[code]) throw new Error('CONCURRENT_EDIT');
          target.value[code] = value;
        }
      }
      const saved = await tx.article.update({
        where: { id },
        data: {
          editorialDraft: {
            baseVersion: old.version,
            draftVersion: draft.draftVersion + 1,
            fields,
            location,
          } as unknown as Prisma.InputJsonValue,
          updatedAt: old.updatedAt,
        },
      });
      await rememberArticle(tx, old, saved, 'translation.draft', actor);
      return saved;
    }
    if (type === 'ARTICLE' && readArticleDraft(row as unknown as Article).fields)
      throw new BizException('VERSION_CONFLICT', 409, { reason: 'PENDING_DRAFT' });
    const saved = await this.delegate(type, tx).update({
      where: { [this.definition(type).key ?? 'id']: id },
      data: { ...data, ...('version' in row ? { version: { increment: 1 } } : {}) },
    });
    if (type === 'ARTICLE')
      await rememberArticle(
        tx,
        row as unknown as Article,
        saved as unknown as Article,
        'translation',
        actor,
      );
    if (type === 'PAGE') await invalidateDecisions(tx, saved as unknown as Page);
    return saved;
  }
  async *scan(type: TranslatableType) {
    const key = this.definition(type).key ?? 'id';
    let after: string | undefined;
    for (;;) {
      const rows = await this.delegate(type).findMany({
        where: after ? { [key]: { gt: after } } : {},
        orderBy: { [key]: 'asc' },
        take: 200,
      });
      for (const row of rows) if (!row.deletedAt) yield row;
      if (rows.length < 200) break;
      after = String(rows.at(-1)![key]);
    }
  }
  async changed(
    type: TranslatableType,
    row: ContentRow,
    options?: { eventTargetChanged: boolean },
  ) {
    const tags: Record<TranslatableType, string[]> = {
      ARTICLE: ['articles', 'articles:' + row.categoryCode, 'article:' + row.slug, 'home'],
      ARTICLE_CATEGORY: ['articles', 'home'],
      PAGE: ['pages', 'page:' + row.key, 'site', ...(row.key === 'ABOUT_INTRO' ? ['about'] : [])],
      SEASON: ['seasons', 'season:' + row.year, 'site'],
      EVENT: ['events', 'event:' + row.slug, 'home', 'seasons'],
      BANNER: ['banners', 'home'],
      PARTNER: ['partners', 'home'],
      ABOUT_STAT: ['about', 'home'],
      BASE: ['about', 'base:' + row.slug],
      LEADER: ['about'],
      EXPERT: ['experts', 'expert:' + row.id, 'home'],
      EXPERT_SPECIALTY: ['experts', 'home'],
      MEMBERSHIP_LEVEL: ['membership-levels'],
      PRODUCT_CATEGORY: ['products', 'product-categories'],
      PRODUCT: ['products', 'product:' + row.slug, 'product-categories'],
      CUSTOMER_SERVICE: ['customer-services', 'articles', 'events', 'products'],
      CURRENCY: ['site'],
      COUNTRY: ['site', 'experts', 'events'],
      TEAM: ['teams', 'team:' + row.slug, 'works', 'rankings', 'events', 'home'],
      WORK: ['works', 'work:' + row.id, 'home', 'teams', 'events', 'votes', 'rankings'],
      VOTE_CAMPAIGN: ['votes', 'home', 'rankings', 'works'],
      COURSE: ['courses', 'course:' + row.slug, 'experts'],
      LESSON: ['courses'],
    };
    if (type === 'EVENT' && typeof row.seasonId === 'string') {
      const season = await this.db.client.season.findUnique({ where: { id: row.seasonId } });
      if (season) tags.EVENT.push('season:' + season.year);
    }
    // The locale catalogue stores only the partner link. Registrations and
    // time changes update event cards without changing that link.
    if (type === 'EVENT' && options?.eventTargetChanged && typeof row.id === 'string') {
      const locales = await this.db.client.websiteEntry.findMany({
        where: { slot: 'home.partnerEvent', live: { path: '$.eventId', equals: row.id } },
        select: { locale: true },
      });
      tags.EVENT.push(...locales.map(({ locale }) => 'website:' + locale));
    }
    await this.jobs.revalidate(tags[type]);
    if (
      type === 'ARTICLE' ||
      type === 'EVENT' ||
      type === 'PRODUCT' ||
      type === 'EXPERT' ||
      type === 'TEAM'
    )
      await this.jobs.kick('search.sync', { type, id: row.id });
  }
}
