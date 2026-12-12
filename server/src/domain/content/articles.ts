import {
  assertEditorFields,
  assertArticleEditable,
  assertContentPublishVersion,
} from './editor-policy';
import { Translations } from './translations';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { businessRange } from '../../common/date-range';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { Article, Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { Audit, AuditActor } from '../../common/audit';
import { LText, resolveText, validateLText } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { TaggedCache } from '../../common/redis-tools';
import { sha256 } from '../../common/crypto';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { Prices } from '../site/prices';
import { Jobs } from '../../jobs/jobs';
import { RichText } from './rich-text';
import { ContentPresentation, availableLocales, localizedInfo } from './presentation';
import { CustomerServices } from './customer-services';
import { manualTranslationMeta } from './translation-meta';
import {
  articleDraftFields,
  assertDraftArticle,
  assertDraftVersions,
  normalizeDraftFields,
  readArticleDraft,
  validateDraftFiles,
  withoutArticleDraft,
} from './article-draft';
import {
  ActivityInputDto,
  AdminArticleQueryDto,
  ArticleInputDto,
  ArticlePatchDto,
  ArticleQueryDto,
  ArticleDraftSaveDto,
  ArticleDraftVersionDto,
} from './article.dto';
const visible = (): Prisma.ArticleWhereInput => ({
  status: 'PUBLISHED',
  deletedAt: null,
  publishedAt: { lte: new Date() },
});
function texts(row: {
  title: unknown;
  summary: unknown;
  content: unknown;
  seo: unknown;
  activity: unknown;
}) {
  const seo = row.seo as { title?: unknown; description?: unknown } | null,
    activity = row.activity as { location?: unknown } | null;
  return {
    title: row.title,
    summary: row.summary,
    content: row.content,
    'seo.title': seo?.title,
    'seo.description': seo?.description,
    'activity.location': activity?.location,
  };
}
@Injectable()
export class Articles implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly cache: TaggedCache,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly files: Files,
    private readonly rich: RichText,
    private readonly presentation: ContentPresentation,
    private readonly prices: Prices,
    private readonly cs: CustomerServices,
    private readonly translations: Translations,
  ) {
    jobs.register('content.publishScheduled', () => this.publishScheduled());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('content.publishScheduled', 60000);
  }
  private async adminView(row: Article) {
    return {
      ...withoutArticleDraft(row),
      hasDraft: !!readArticleDraft(row).fields,
      coverFileId: await this.presentation.fileRef(row.coverFileId),
      ...(await this.presentation.metadata(row, [row.title, row.content])),
    };
  }
  async adminDetail(id: string) {
    const row = await this.db.client.article.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return this.adminView(row);
  }
  private async draftView(row: Article) {
    const draft = readArticleDraft(row);
    const fields = draft.fields ?? articleDraftFields(row);
    return {
      articleVersion: row.version,
      baseVersion: draft.fields ? draft.baseVersion : row.version,
      draftVersion: draft.draftVersion,
      hasDraft: !!draft.fields,
      fields,
      cover: await this.presentation.fileRef(fields.coverFileId ?? null),
    };
  }
  async draft(id: string) {
    const row = await assertDraftArticle(
      this.db.client,
      await this.db.client.article.findUnique({ where: { id } }),
    );
    return this.draftView(row);
  }
  async saveDraft(id: string, input: ArticleDraftSaveDto, p: Principal, actor: AuditActor) {
    if (!p.permissions.some((grant) => ['article:content', 'article:write'].includes(grant)))
      throw new BizException('FORBIDDEN');
    const row = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR UPDATE`;
        const old = await assertDraftArticle(tx, await tx.article.findUnique({ where: { id } }));
        const prior = assertDraftVersions(old, input);
        const fields = normalizeDraftFields(input.fields, await tx.locale.findMany(), this.rich);
        await validateDraftFiles(
          tx,
          p,
          fields,
          [articleDraftFields(old), ...(prior.fields ? [prior.fields] : [])],
          this.files,
          this.rich,
        );
        const editorialDraft = {
          baseVersion: old.version,
          draftVersion: prior.draftVersion + 1,
          fields,
        };
        const saved = await tx.article.update({
          where: { id },
          data: {
            editorialDraft: editorialDraft as unknown as Prisma.InputJsonValue,
            updatedAt: old.updatedAt,
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'article.draft.save',
            resourceType: 'articles',
            resourceId: id,
            after: {
              baseVersion: editorialDraft.baseVersion,
              draftVersion: editorialDraft.draftVersion,
            },
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.draftView(row);
  }
  async discardDraft(id: string, input: ArticleDraftVersionDto, p: Principal, actor: AuditActor) {
    if (!p.permissions.some((grant) => ['article:content', 'article:write'].includes(grant)))
      throw new BizException('FORBIDDEN');
    const row = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR UPDATE`;
        const old = await assertDraftArticle(tx, await tx.article.findUnique({ where: { id } }));
        const prior = assertDraftVersions(old, input, true);
        const saved = await tx.article.update({
          where: { id },
          data: {
            editorialDraft: {
              baseVersion: old.version,
              draftVersion: prior.draftVersion + 1,
              fields: null,
            },
            updatedAt: old.updatedAt,
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'article.draft.discard',
            resourceType: 'articles',
            resourceId: id,
            after: { draftVersion: prior.draftVersion + 1 },
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.draftView(row);
  }
  async applyDraft(id: string, input: ArticleDraftVersionDto, p: Principal, actor: AuditActor) {
    if (!p.permissions.includes('article:publish')) throw new BizException('FORBIDDEN');
    const row = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR UPDATE`;
        const old = await assertDraftArticle(tx, await tx.article.findUnique({ where: { id } }));
        const draft = assertDraftVersions(old, input);
        if (!draft.fields) throw new BizException('INVALID_STATE_TRANSITION');
        const locales = await tx.locale.findMany();
        const fields = normalizeDraftFields(draft.fields, locales, this.rich);
        await validateDraftFiles(
          tx,
          p,
          fields,
          [articleDraftFields(old), draft.fields],
          this.files,
          this.rich,
        );
        const meta = manualTranslationMeta(
          texts(old),
          texts({ ...old, ...fields }),
          Object.keys(texts(old)),
          old.translationMeta,
          locales,
        );
        const saved = await tx.article.update({
          where: { id },
          data: {
            ...fields,
            seo: fields.seo as unknown as Prisma.InputJsonValue,
            translationMeta: meta as unknown as Prisma.InputJsonValue,
            editorialDraft: {
              baseVersion: old.version + 1,
              draftVersion: draft.draftVersion + 1,
              fields: null,
            },
            version: { increment: 1 },
            updatedBy: actor.adminId,
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'article.draft.apply',
            resourceType: 'articles',
            resourceId: id,
            before: { ...articleDraftFields(old), version: old.version },
            after: { ...articleDraftFields(saved), version: saved.version },
          },
          tx,
        );
        await this.translations.prepareAuto(tx, 'ARTICLE', id, actor);
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(row);
    await this.translations.wake();
    return this.adminView(row);
  }
  async adminList(q: AdminArticleQueryDto) {
    const range = businessRange(q);
    const [locale, categories] = await Promise.all([
      this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } }),
      q.channel ? this.db.client.articleCategory.findMany({ where: { channel: q.channel } }) : null,
    ]);
    const where: Prisma.ArticleWhereInput = {
      deletedAt: q.deleted ? { not: null } : null,
      status: q.status,
      pinned: q.pinned,
      seasonId: q.seasonId,
      categoryCode:
        q.categoryCode ?? (categories ? { in: categories.map((c) => c.code) } : undefined),
      ...(q.from || q.to ? { publishedAt: range } : {}),
      ...(q.q
        ? {
            OR: [
              { title: { path: `$."${locale.code}"`, string_contains: q.q } },
              { title: { path: '$.en', string_contains: q.q } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.article.findMany({
        where,
        orderBy: parseSort(q.sort, ['publishedAt', 'createdAt', 'sort', 'viewCount'], '-createdAt'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.article.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((r) => this.adminView(r))), total, q);
  }
  async save(
    input: ArticleInputDto | ArticlePatchDto,
    p: Principal,
    actor: AuditActor,
    id?: string,
  ) {
    assertEditorFields(p, 'article', input, !id);
    const locales = await this.db.client.locale.findMany(),
      defaultLocale = locales.find((l) => l.isDefault)!.code;
    for (const field of ['title', 'summary', 'content'] as const)
      if (input[field] !== undefined) validateLText(input[field], locales, false, field);
    if (input.seo) {
      validateLText(input.seo.title, locales);
      validateLText(input.seo.description, locales);
    }
    if (input.activity) {
      validateLText(input.activity.location, locales);
      await this.prices.validate(input.activity.priceBase, input.activity.priceOverrides);
      if (input.activity.timezone) {
        try {
          new Intl.DateTimeFormat('en', { timeZone: input.activity.timezone }).format();
        } catch {
          throw new BizException('VALIDATION_FAILED');
        }
      }
      if (
        input.activity.startAt &&
        input.activity.endAt &&
        new Date(input.activity.startAt) >= new Date(input.activity.endAt)
      )
        throw new BizException('VALIDATION_FAILED');
    }
    let row: Article,
      oldRow: Article | null = null;
    try {
      row = await this.db.client.$transaction(
        async (tx) => {
          let old: Article | null = null;
          if (id) {
            await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR UPDATE`;
            old = await tx.article.findUnique({ where: { id } });
            if (!old) throw new BizException('NOT_FOUND');
            if (old.deletedAt) throw new BizException('INVALID_STATE_TRANSITION');
            assertArticleEditable(old.status, p.permissions);
            if (old.status === 'PUBLISHED' && !p.permissions.includes('article:write'))
              throw new BizException('FORBIDDEN', 403, { reason: 'USE_EDITORIAL_DRAFT' });
            if (old.version !== (input as ArticlePatchDto).version)
              throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
          }
          oldRow = old;
          const categoryCode = input.categoryCode ?? old!.categoryCode;
          await tx.$queryRaw`SELECT code FROM article_categories WHERE code=${categoryCode} FOR UPDATE`;
          const category = await tx.articleCategory.findUnique({ where: { code: categoryCode } });
          if (
            !id &&
            !p.permissions.includes('article:write') &&
            (category?.channel !== 'NEWS' || !category.enabled)
          )
            throw new BizException('FORBIDDEN');
          if (!category)
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'categoryCode', message: 'Category not found' },
            ]);
          let seasonId = input.seasonId === undefined ? (old?.seasonId ?? null) : input.seasonId;
          if (seasonId) {
            await tx.$queryRaw`SELECT id FROM seasons WHERE id=${seasonId} FOR UPDATE`;
            const season = await tx.season.findFirst({ where: { id: seasonId, deletedAt: null } });
            if (!season)
              throw new BizException('VALIDATION_FAILED', 400, [
                { field: 'seasonId', message: 'Existing season required' },
              ]);
            seasonId = season.id;
          }
          if (input.coverFileId)
            await this.files.reference(
              tx,
              p,
              input.coverFileId,
              ['CONTENT_IMAGE'],
              old?.coverFileId ? [old.coverFileId] : [],
            );
          const title = { ...((old?.title ?? {}) as LText), ...input.title },
            summary = { ...((old?.summary ?? {}) as LText), ...input.summary },
            content = {
              ...((old?.content ?? {}) as LText),
              ...(input.content ? this.rich.localized(input.content) : {}),
            };
          for (const [field, value] of Object.entries({ title, content }))
            if (!value[defaultLocale]?.trim())
              throw new BizException('VALIDATION_FAILED', 400, [
                { field, message: 'Default language text required' },
              ]);
          const oldSeo = (old?.seo ?? {}) as { title?: LText; description?: LText };
          const seo = {
            title: { ...oldSeo.title, ...input.seo?.title },
            description: { ...oldSeo.description, ...input.seo?.description },
          };
          const activity =
            input.activity === undefined
              ? (old?.activity ?? null)
              : input.activity === null
                ? null
                : {
                    startAt: input.activity.startAt ?? null,
                    endAt: input.activity.endAt ?? null,
                    timezone: input.activity.timezone ?? null,
                    location: input.activity.location,
                    priceBase: input.activity.priceBase ?? null,
                    priceOverrides: input.activity.priceOverrides ?? null,
                    quota: input.activity.quota ?? null,
                    registrationMode: input.activity.registrationMode ?? 'CONTACT',
                    registrationClosesAt: input.activity.registrationClosesAt ?? null,
                    collectParticipants: input.activity.collectParticipants ?? false,
                    maxPerEnrollment: input.activity.maxPerEnrollment ?? 10,
                  };
          const after = { title, summary, content, seo, activity },
            meta = manualTranslationMeta(
              old ? texts(old) : {},
              texts(after),
              Object.keys(texts(after)),
              old?.translationMeta,
              locales,
            );
          const fields = {
            slug: input.slug,
            categoryCode,
            seasonId,
            title,
            summary,
            content,
            seo,
            activity: activity === null ? Prisma.JsonNull : (activity as Prisma.InputJsonValue),
            coverFileId: input.coverFileId,
            author: input.author,
            tags: input.tags,
            pinned: input.pinned,
            sort: input.sort,
            translationMeta: meta as unknown as Prisma.InputJsonValue,
            updatedBy: actor.adminId,
          };
          const saved = old
            ? await tx.article.update({
                where: { id: old.id },
                data: { ...fields, version: { increment: 1 } },
              })
            : await tx.article.create({
                data: {
                  ...fields,
                  id: ulid(),
                  slug: input.slug!,
                  tags: input.tags!,
                  pinned: input.pinned!,
                  status: 'DRAFT',
                  createdBy: actor.adminId,
                },
              });
          await this.audit.write(
            {
              ...actor,
              action: old ? 'article.update' : 'article.create',
              resourceType: 'articles',
              resourceId: saved.id,
              before: old ? withoutArticleDraft(old) : undefined,
              after: withoutArticleDraft(saved),
            },
            tx,
          );
          return saved;
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new BizException('SLUG_TAKEN');
      throw e;
    }
    await this.changed(row, oldRow);
    return this.adminView(row);
  }
  async publish(
    id: string,
    scheduledAt: string | undefined,
    actor: AuditActor,
    principal: Principal,
    expectedVersion?: number,
  ) {
    const at = scheduledAt ? new Date(scheduledAt) : null;
    if (at && at <= new Date()) throw new BizException('VALIDATION_FAILED');
    const row = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR UPDATE`;
        const old = await tx.article.findUnique({ where: { id } });
        if (!old || old.deletedAt) throw new BizException('NOT_FOUND');
        assertContentPublishVersion(principal, 'article', old.version, expectedVersion);
        const locales = await tx.locale.findMany();
        validateLText(old.title, locales, true, 'title');
        validateLText(old.content, locales, true, 'content');
        const saved = await tx.article.update({
          where: { id },
          data: {
            status: at ? 'SCHEDULED' : 'PUBLISHED',
            scheduledAt: at,
            publishedAt: at ? old.publishedAt : new Date(),
            version: { increment: 1 },
            updatedBy: actor.adminId,
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'article.publish',
            resourceType: 'articles',
            resourceId: id,
            before: { status: old.status },
            after: { status: saved.status, scheduledAt: at },
          },
          tx,
        );
        if (!at) await this.translations.prepareAuto(tx, 'ARTICLE', id, actor);
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(row);
    await this.translations.wake();
    return this.adminView(row);
  }
  async action(
    id: string,
    action: 'offline' | 'delete' | 'restore',
    actor: AuditActor,
    p: Principal,
  ) {
    const row = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR UPDATE`;
        const old = await tx.article.findUnique({ where: { id } });
        if (!old) throw new BizException('NOT_FOUND');
        assertArticleEditable(old.status, p.permissions);
        if (action === 'restore' ? !old.deletedAt : !!old.deletedAt)
          throw new BizException('INVALID_STATE_TRANSITION');
        const data: Prisma.ArticleUpdateInput =
          action === 'offline'
            ? { status: 'OFFLINE', scheduledAt: null }
            : action === 'delete'
              ? { deletedAt: new Date() }
              : { deletedAt: null };
        const saved = await tx.article.update({
          where: { id },
          data: { ...data, version: { increment: 1 }, updatedBy: actor.adminId },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'article.' + action,
            resourceType: 'articles',
            resourceId: id,
            before: { status: old.status, deletedAt: old.deletedAt },
            after: { status: saved.status, deletedAt: saved.deletedAt },
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(row);
    return this.adminView(row);
  }
  async sort(items: { id: string; sort: number }[], actor: AuditActor, p: Principal) {
    const rows = await this.db.client.$transaction(
      async (tx) => {
        const changed: Article[] = [];
        for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
          await tx.$queryRaw`SELECT id FROM articles WHERE id=${item.id} FOR UPDATE`;
          const row = await tx.article.findUnique({ where: { id: item.id } });
          if (!row || row.deletedAt) throw new BizException('NOT_FOUND');
          assertArticleEditable(row.status, p.permissions);
          changed.push(
            await tx.article.update({
              where: { id: item.id },
              data: { sort: item.sort, version: { increment: 1 }, updatedBy: actor.adminId },
            }),
          );
        }
        await this.audit.write(
          { ...actor, action: 'article.sort', resourceType: 'articles', after: { items } },
          tx,
        );
        return changed;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    for (const row of rows) await this.changed(row);
  }
  async card(row: Article, lang: string) {
    const [locales, category] = await Promise.all([
        this.db.client.locale.findMany(),
        this.db.client.articleCategory.findUniqueOrThrow({ where: { code: row.categoryCode } }),
      ]),
      activity = row.activity as unknown as ActivityInputDto | null;
    return {
      id: row.id,
      slug: row.slug,
      category: {
        code: category.code,
        channel: category.channel,
        name: resolveText(category.name, lang, locales).value,
      },
      title: resolveText(row.title, lang, locales).value,
      summary: resolveText(row.summary, lang, locales).value,
      cover: await this.presentation.image(row.coverFileId, lang, locales),
      publishedAt: row.publishedAt,
      pinned: row.pinned,
      tags: row.tags as string[],
      ...localizedInfo(row.title, lang, locales),
      activity: activity
        ? {
            startAt: activity.startAt,
            endAt: activity.endAt,
            timezone: activity.timezone,
            location: resolveText(activity.location, lang, locales).value,
            price:
              activity.priceBase === null
                ? null
                : await this.prices.view(activity.priceBase, activity.priceOverrides),
            quota: activity.quota,
            ...(await this.enrollmentState(row.id, activity)),
          }
        : null,
    };
  }
  /** Online sign-up state for training and study-tour articles (people-based quota). */
  async enrollmentState(articleId: string, activity: ActivityInputDto) {
    const mode = activity.registrationMode ?? 'CONTACT',
      online = mode === 'ONLINE';
    const taken =
      online && activity.quota !== null
        ? ((
            await this.db.client.enrollment.aggregate({
              where: {
                articleId,
                status: { in: ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED'] },
              },
              _sum: { participantCount: true },
            })
          )._sum.participantCount ?? 0)
        : 0;
    const remaining =
      online && activity.quota !== null ? Math.max(0, activity.quota - taken) : null;
    const now = Date.now();
    const closed =
      (activity.registrationClosesAt && Date.parse(activity.registrationClosesAt) <= now) ||
      (activity.endAt && Date.parse(activity.endAt) <= now) ||
      (!activity.endAt && activity.startAt && Date.parse(activity.startAt) <= now);
    return {
      registrationMode: mode,
      registrationClosesAt: activity.registrationClosesAt ?? null,
      collectParticipants: activity.collectParticipants ?? false,
      maxPerEnrollment: activity.maxPerEnrollment ?? 10,
      remainingQuota: remaining,
      registrationStatus: !online
        ? 'CONTACT_ONLY'
        : closed
          ? 'CLOSED'
          : remaining === 0
            ? 'FULL'
            : 'OPEN',
    };
  }
  async list(q: ArticleQueryDto, lang: string, authenticated = false) {
    const load = async () => {
      const categories = await this.db.client.articleCategory.findMany({
        where: {
          channel: q.channel,
          ...(q.category ? { code: { in: q.category.split(',') } } : {}),
        },
      });
      const season = q.season
        ? await this.db.client.season.findFirst({
            where: { year: q.season, status: 'PUBLISHED', deletedAt: null },
          })
        : null;
      const where: Prisma.ArticleWhereInput = {
        ...visible(),
        categoryCode: { in: categories.map((c) => c.code) },
        ...(q.tag ? { tags: { array_contains: [q.tag] } } : {}),
        ...(q.season ? { seasonId: season?.id ?? '-' } : {}),
      };
      const [rows, total] = await Promise.all([
        this.db.client.article.findMany({
          where,
          orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }, { id: 'desc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        this.db.client.article.count({ where }),
      ]);
      return pageResult(await Promise.all(rows.map((r) => this.card(r, lang))), total, q);
    };
    return authenticated
      ? load()
      : this.cache.remember('articles', q, lang, ['articles'], 60, load);
  }
  async recordView(slug: string, viewer: string) {
    const row = await this.db.client.article.findFirst({
      where: { slug, ...visible() },
      select: { id: true },
    });
    if (!row) throw new BizException('NOT_FOUND');
    if (
      await this.redis.client.set(
        'article-view:' + row.id + ':' + sha256(viewer),
        '1',
        'EX',
        1800,
        'NX',
      )
    ) {
      // Keep content version/timestamps unchanged; reading must not invalidate page caches.
      await this.db.client.$executeRaw`UPDATE articles SET view_count=view_count+1
        WHERE id=${row.id} AND status='PUBLISHED' AND deleted_at IS NULL AND published_at<=NOW(3)`;
    }
  }
  async detail(key: string, lang: string, authenticated = false, preview = false) {
    const row = await this.db.client.article.findFirst({
      where: preview ? { id: key, deletedAt: null } : { slug: key, ...visible() },
    });
    if (!row) throw new BizException('NOT_FOUND');
    const load = async () => {
      const [locales, category, prev, next, related] = await Promise.all([
        this.db.client.locale.findMany(),
        this.db.client.articleCategory.findUniqueOrThrow({ where: { code: row.categoryCode } }),
        row.publishedAt
          ? this.db.client.article.findFirst({
              where: {
                ...visible(),
                categoryCode: row.categoryCode,
                publishedAt: { lt: row.publishedAt },
              },
              orderBy: { publishedAt: 'desc' },
            })
          : null,
        row.publishedAt
          ? this.db.client.article.findFirst({
              where: {
                ...visible(),
                categoryCode: row.categoryCode,
                publishedAt: { gt: row.publishedAt, lte: new Date() },
              },
              orderBy: { publishedAt: 'asc' },
            })
          : null,
        this.db.client.article.findMany({
          where: { ...visible(), categoryCode: row.categoryCode, id: { not: row.id } },
          orderBy: { publishedAt: 'desc' },
          take: 3,
        }),
      ]);
      const neighbor = (r: Article | null) =>
          r ? { slug: r.slug, title: resolveText(r.title, lang, locales).value } : null,
        seo = row.seo as { title: LText; description: LText };
      return {
        ...(await this.card(row, lang)),
        content: resolveText(row.content, lang, locales).value,
        author: row.author,
        viewCount: row.viewCount,
        prev: neighbor(prev),
        next: neighbor(next),
        related: await Promise.all(related.map((r) => this.card(r, lang))),
        customerServices: await this.cs.list(
          category.customerServiceScene,
          lang,
          this.db.client,
          row.id,
        ),
        showAutoReply: category.showAutoReply,
        seo: {
          title: resolveText(seo.title, lang, locales).value,
          description: resolveText(seo.description, lang, locales).value,
        },
        availableLocales: availableLocales(row.title),
      };
    };
    const data =
      authenticated || preview
        ? await load()
        : await this.cache.remember(
            'article:' + row.slug,
            { version: row.version },
            lang,
            ['articles', 'article:' + row.slug],
            60,
            load,
          );
    return { ...data, viewCount: row.viewCount };
  }
  async changed(row: Article, old?: Article | null) {
    await this.jobs.revalidate([
      ...new Set([
        'articles',
        'articles:' + row.categoryCode,
        'article:' + row.slug,
        'home',
        ...(old ? ['articles:' + old.categoryCode, 'article:' + old.slug] : []),
      ]),
    ]);
    await this.jobs.kick('search.sync', { type: 'ARTICLE', id: row.id });
  }
  async publishScheduled() {
    const rows = await this.db.client.article.findMany({
      where: { status: 'SCHEDULED', deletedAt: null, scheduledAt: { lte: new Date() } },
      take: 100,
      orderBy: { scheduledAt: 'asc' },
    });
    for (const row of rows) {
      const published = await this.db.client.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM articles WHERE id=${row.id} FOR UPDATE`;
          const current = await tx.article.findUniqueOrThrow({ where: { id: row.id } });
          if (
            current.status !== 'SCHEDULED' ||
            current.deletedAt ||
            !current.scheduledAt ||
            current.scheduledAt > new Date()
          )
            return null;
          const result = await tx.article.update({
            where: { id: row.id },
            data: {
              status: 'PUBLISHED',
              publishedAt: current.scheduledAt,
              version: { increment: 1 },
            },
          });
          await this.audit.write(
            {
              adminId: null,
              action: 'article.publish_scheduled',
              resourceType: 'articles',
              resourceId: row.id,
              after: { status: 'PUBLISHED' },
              ip: '',
              ua: '',
            },
            tx,
          );
          await this.translations.prepareAuto(tx, 'ARTICLE', row.id, null);
          return result;
        },
        { isolationLevel: 'ReadCommitted' },
      );
      if (published) {
        await this.changed(published);
        await this.translations.wake();
      }
    }
  }
}
