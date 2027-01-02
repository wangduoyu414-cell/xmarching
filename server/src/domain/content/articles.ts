import { EcosystemOperations } from '../ecosystem/operations';
import { dispatchArticle, retryArticles, syncIssues } from './article-dispatch';
import { exampleRows, campSlot } from './camp-examples';
import { rememberArticle, readSnapshot } from './article-versions';
import {
  articleLocation,
  checkLanguage,
  clearDecisions,
  editorialState,
  invalidField,
  localizedArticle,
  mergeLanguage,
  recordDecision,
  requireBulkApproval,
  requireVersion,
} from './editorial';
import { EditorialVersionDto, EditorialReviewDto, EditorialLocaleDto } from './editorial.dto';
import {
  assertEditorFields,
  assertArticleEditable,
  assertContentPublishVersion,
} from './editor-policy';
import { Translations } from './translations';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { businessRange } from '../../common/date-range';
import { ulid } from 'ulid';
import { logger } from '../../common/logging';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { Article, ArticleCategory, Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { Audit, AuditActor } from '../../common/audit';
import { LText, Locale, resolveText, validateLText } from '../../common/i18n';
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
  assertArticleChannel,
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
const visible = () =>
  ({
    status: 'PUBLISHED',
    deletedAt: null,
    publishedAt: { lte: new Date() },
  }) satisfies Prisma.ArticleWhereInput;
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
    private readonly ops: EcosystemOperations,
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
      true,
    );
    return this.draftView(row);
  }
  async prepareDraft(
    tx: Prisma.TransactionClient,
    old: Article,
    input: ArticleDraftSaveDto,
    p: Principal,
  ) {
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
    return { prior, fields };
  }
  async persistDraft(
    tx: Prisma.TransactionClient,
    old: Article,
    { prior, fields }: Awaited<ReturnType<Articles['prepareDraft']>>,
    actor: AuditActor,
    receipt?: { batchId: string; grantId?: string },
  ) {
    const editorialDraft = {
      baseVersion: old.version,
      draftVersion: prior.draftVersion + 1,
      ...(prior.location ? { location: prior.location } : {}),
      fields,
    };
    const saved = await tx.article.update({
      where: { id: old.id },
      data: {
        editorialDraft: editorialDraft as unknown as Prisma.InputJsonValue,
        updatedAt: old.updatedAt,
      },
    });
    await rememberArticle(tx, old, saved, 'draft.save', actor.adminId);
    await this.audit.write(
      {
        ...actor,
        action: 'article.draft.save',
        resourceType: 'articles',
        resourceId: old.id,
        after: {
          ...receipt,
          baseVersion: editorialDraft.baseVersion,
          draftVersion: editorialDraft.draftVersion,
        },
      },
      tx,
    );
    return saved;
  }
  async saveDraftIn(
    tx: Prisma.TransactionClient,
    id: string,
    input: ArticleDraftSaveDto,
    p: Principal,
    actor: AuditActor,
  ) {
    if (!p.permissions.some((grant) => ['article:content', 'article:write'].includes(grant)))
      throw new BizException('FORBIDDEN');
    await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR UPDATE`;
    const old = await assertDraftArticle(
      tx,
      await tx.article.findUnique({ where: { id } }),
      p.permissions.includes('article:write'),
    );
    const prepared = await this.prepareDraft(tx, old, input, p);
    const saved = await this.persistDraft(tx, old, prepared, actor);
    return saved;
  }
  async saveDraft(id: string, input: ArticleDraftSaveDto, p: Principal, actor: AuditActor) {
    const row = await this.db.client.$transaction(
      (tx) => this.saveDraftIn(tx, id, input, p, actor),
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
        const old = await assertDraftArticle(
          tx,
          await tx.article.findUnique({ where: { id } }),
          p.permissions.includes('article:write'),
        );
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
        await clearDecisions(tx, saved);
        await rememberArticle(tx, old, saved, 'draft.discard', actor.adminId);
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
        const old = await assertDraftArticle(
          tx,
          await tx.article.findUnique({ where: { id } }),
          p.permissions.includes('article:write'),
        );
        const draft = assertDraftVersions(old, input);
        await requireBulkApproval(tx, old);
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
        const activity =
          draft.location && old.activity
            ? { ...(old.activity as Prisma.JsonObject), location: draft.location }
            : old.activity;
        const meta = manualTranslationMeta(
          texts(old),
          texts({ ...old, ...fields, activity }),
          Object.keys(texts(old)),
          old.translationMeta,
          locales,
        );
        const saved = await tx.article.update({
          where: { id },
          data: {
            ...fields,
            ...(draft.location && activity ? { activity } : {}),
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
        await clearDecisions(tx, saved);
        await rememberArticle(tx, old, saved, 'draft.apply', actor.adminId);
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
  private async lockedArticle(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR UPDATE`;
    const row = await tx.article.findUnique({ where: { id } });
    if (!row || row.deletedAt) throw new BizException('NOT_FOUND');
    return row;
  }
  async versions(id: string) {
    const row = await this.db.client.article.findUnique({ where: { id } });
    if (!row || row.deletedAt) throw new BizException('NOT_FOUND');
    return (
      await this.db.client.articleVersion.findMany({
        where: { articleId: id },
        orderBy: [{ version: 'desc' }, { draftVersion: 'desc' }],
      })
    ).map(readSnapshot);
  }
  async editorial(id: string) {
    return this.db.client.$transaction(async (tx) => {
      const row = await this.lockedArticle(tx, id);
      return (await editorialState(tx, row)).state;
    });
  }
  async review(id: string, input: EditorialReviewDto, p: Principal, actor: AuditActor) {
    if (!p.permissions.includes('article:publish')) throw new BizException('FORBIDDEN');
    return this.db.client.$transaction(
      async (tx) => {
        const row = await this.lockedArticle(tx, id);
        await assertArticleChannel(tx, row, p.permissions.includes('article:write'));
        return recordDecision(tx, row, input, actor, this.audit);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
  async restoreVersion(
    id: string,
    versionId: string,
    input: EditorialVersionDto,
    p: Principal,
    actor: AuditActor,
  ) {
    assertEditorFields(p, 'article', {});
    const row = await this.db.client.$transaction(
      async (tx) => {
        const old = await this.lockedArticle(tx, id);
        await assertArticleChannel(tx, old, p.permissions.includes('article:write'));
        requireVersion(old, input);
        if (old.status === 'SCHEDULED') throw new BizException('INVALID_STATE_TRANSITION');
        const draft = readArticleDraft(old);
        if (draft.fields && draft.baseVersion !== old.version)
          throw new BizException('VERSION_CONFLICT', 409, { reason: 'DISCARD_DRAFT_FIRST' });
        const target = await tx.articleVersion.findFirst({
          where: { id: versionId, articleId: id },
        });
        if (!target) throw new BizException('NOT_FOUND');
        const locales = await tx.locale.findMany();
        const fields = normalizeDraftFields(readSnapshot(target).fields, locales, this.rich);
        await validateDraftFiles(
          tx,
          p,
          fields,
          [articleDraftFields(old), fields],
          this.files,
          this.rich,
        );
        const live = old.status === 'PUBLISHED';
        const saved = await tx.article.update({
          where: { id },
          data: live
            ? {
                editorialDraft: {
                  baseVersion: old.version,
                  draftVersion: draft.draftVersion + 1,
                  fields,
                } as unknown as Prisma.InputJsonValue,
                updatedAt: old.updatedAt,
              }
            : {
                ...fields,
                seo: fields.seo as unknown as Prisma.InputJsonValue,
                translationMeta: manualTranslationMeta(
                  texts(old),
                  texts({ ...old, ...fields }),
                  Object.keys(texts(old)),
                  old.translationMeta,
                  locales,
                ) as unknown as Prisma.InputJsonValue,
                version: { increment: 1 },
                updatedBy: actor.adminId,
              },
        });
        await rememberArticle(
          tx,
          old,
          saved,
          live ? 'draft.restore' : 'restoreVersion',
          actor.adminId,
        );
        await this.audit.write(
          {
            ...actor,
            action: 'article.version.restore',
            resourceType: 'articles',
            resourceId: id,
            after: {
              source: versionId,
              version: saved.version,
              draftVersion: readArticleDraft(saved).draftVersion,
            },
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.adminView(row);
  }
  async publishLocale(id: string, input: EditorialLocaleDto, p: Principal, actor: AuditActor) {
    if (!p.permissions.includes('article:publish')) throw new BizException('FORBIDDEN');
    const row = await this.db.client.$transaction(
      async (tx) => {
        const old = await this.lockedArticle(tx, id);
        await assertArticleChannel(tx, old, p.permissions.includes('article:write'));
        const review = await editorialState(tx, old);
        const locale = checkLanguage(review, input, true);
        const draft = readArticleDraft(old);
        if (old.status !== 'PUBLISHED' && draft.fields) throw new BizException('VERSION_CONFLICT');
        const fields = localizedArticle(review.live, review.state.fields, locale);
        const normalized = normalizeDraftFields(fields, review.locales, this.rich);
        // Preserve the exact markup of every untouched language, including legacy HTML.
        normalized.content = mergeLanguage(
          review.live?.content ?? {},
          normalized.content,
          locale.code,
        );
        if (!normalized.content[locale.code]?.trim())
          invalidField('content.' + locale.code, 'Content required');
        await validateDraftFiles(
          tx,
          p,
          {
            content: { [locale.code]: normalized.content[locale.code] },
            coverFileId: locale.isDefault ? normalized.coverFileId : null,
          },
          [articleDraftFields(old), review.state.fields],
          this.files,
          this.rich,
        );
        const activity = old.activity
          ? {
              ...(old.activity as Prisma.JsonObject),
              location: mergeLanguage(
                review.live ? articleLocation(old) : {},
                review.state.location,
                locale.code,
              ),
            }
          : null;
        const remaining = review.languages.some(
          (lang) => lang.changed && lang.locale !== locale.code,
        );
        const editorialDraft = {
          baseVersion: old.version + 1,
          draftVersion: draft.draftVersion + 1,
          fields: remaining ? review.state.fields : null,
          ...(remaining && activity ? { location: review.state.location } : {}),
        };
        const saved = await tx.article.update({
          where: { id },
          data: {
            ...normalized,
            seo: normalized.seo as unknown as Prisma.InputJsonValue,
            ...(activity ? { activity } : {}),
            translationMeta: manualTranslationMeta(
              texts(old),
              texts({ ...old, ...normalized, activity }),
              Object.keys(texts(old)),
              old.translationMeta,
              review.locales,
            ) as unknown as Prisma.InputJsonValue,
            editorialDraft: editorialDraft as unknown as Prisma.InputJsonValue,
            status: 'PUBLISHED',
            scheduledAt: null,
            publishedAt: review.live ? old.publishedAt : new Date(),
            updatedBy: actor.adminId,
            version: { increment: 1 },
          },
        });
        if (!remaining) await clearDecisions(tx, saved);
        await rememberArticle(tx, old, saved, 'publish.' + locale.code, actor.adminId);
        await this.audit.write(
          {
            ...actor,
            action: 'article.locale.publish',
            resourceType: 'articles',
            resourceId: id,
            after: {
              locale: locale.code,
              version: saved.version,
              draftVersion: editorialDraft.draftVersion,
            },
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
      ...(q.queue === 'REVIEW'
        ? {
            AND: [
              {
                OR: [
                  { status: 'DRAFT' as const },
                  {
                    status: 'PUBLISHED' as const,
                    editorialDraft: { path: '$.fields', not: Prisma.AnyNull },
                  },
                ],
              },
            ],
          }
        : {}),
      seasonId: q.seasonId,
      categoryCode: categories
        ? { in: categories.map((c) => c.code), equals: q.categoryCode }
        : q.categoryCode,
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
    beforeCreate?: (tx: Prisma.TransactionClient) => Promise<void>,
  ) {
    assertEditorFields(p, 'article', input, !id);
    const locales = await this.db.client.locale.findMany(),
      defaultLocale = locales.find((l) => l.isDefault)!.code;
    for (const field of ['title', 'summary', 'content'] as const)
      if (input[field] !== undefined) validateLText(input[field], locales, false, field);
    if (input.seo) {
      validateLText(input.seo.title, locales, false, 'seo.title');
      validateLText(input.seo.description, locales, false, 'seo.description');
    }
    if (input.activity) {
      validateLText(input.activity.location, locales, false, 'activity.location');
      await this.prices.validate(input.activity.priceBase, input.activity.priceOverrides);
      if (input.activity.timezone) {
        try {
          new Intl.DateTimeFormat('en', { timeZone: input.activity.timezone }).format();
        } catch {
          invalidField('activity.timezone', 'Invalid time zone');
        }
      }
      if (
        input.activity.startAt &&
        input.activity.endAt &&
        new Date(input.activity.startAt) >= new Date(input.activity.endAt)
      )
        invalidField('activity.endAt', 'End time must follow start time');
    }
    let row: Article;
    try {
      row = await this.db.client.$transaction(
        async (tx) => {
          if (!id) await beforeCreate?.(tx);
          let old: Article | null = null;
          if (id) {
            await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR UPDATE`;
            old = await tx.article.findUnique({ where: { id } });
            if (!old) throw new BizException('NOT_FOUND');
            if (old.deletedAt) throw new BizException('INVALID_STATE_TRANSITION');
            assertArticleEditable(old.status, p.permissions);
            if (!p.permissions.includes('article:write')) {
              if (old.status === 'PUBLISHED')
                throw new BizException('FORBIDDEN', 403, { reason: 'USE_EDITORIAL_DRAFT' });
              if (old.status === 'SCHEDULED')
                throw new BizException('FORBIDDEN', 403, { reason: 'WITHDRAW_BEFORE_EDITING' });
            }
            if (old.status === 'PUBLISHED' && readArticleDraft(old).fields)
              throw new BizException('VERSION_CONFLICT', 409, {
                reason: 'PENDING_DRAFT',
                version: old.version,
              });
            if (old.version !== (input as ArticlePatchDto).version)
              throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
          }
          const categoryCode = input.categoryCode ?? old!.categoryCode;
          await tx.$queryRaw`SELECT code FROM article_categories WHERE code=${categoryCode} FOR UPDATE`;
          const category = await tx.articleCategory.findUnique({ where: { code: categoryCode } });
          if (
            !p.permissions.includes('article:write') &&
            (category?.channel !== 'NEWS' || (!id && !category.enabled))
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
                { field: field + '.' + defaultLocale, message: 'Default language text required' },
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
          await rememberArticle(tx, old, saved, old ? 'update' : 'create', actor.adminId);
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
    await this.changed(row);
    return this.adminView(row);
  }
  async publish(
    id: string,
    scheduledAt: string | undefined,
    actor: AuditActor,
    principal: Principal,
    expectedVersion?: number,
  ) {
    if (!principal.permissions.includes('article:publish')) throw new BizException('FORBIDDEN');
    const at = scheduledAt ? new Date(scheduledAt) : null;
    if (at && at <= new Date()) throw new BizException('VALIDATION_FAILED');
    const row = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR UPDATE`;
        const old = await tx.article.findUnique({ where: { id } });
        if (!old || old.deletedAt) throw new BizException('NOT_FOUND');
        await assertArticleChannel(tx, old, principal.permissions.includes('article:write'));
        assertContentPublishVersion(principal, 'article', old.version, expectedVersion);
        if (readArticleDraft(old).fields && old.status === 'PUBLISHED')
          throw new BizException('INVALID_STATE_TRANSITION');
        await requireBulkApproval(tx, old);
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
        await clearDecisions(tx, saved);
        await rememberArticle(tx, old, saved, at ? 'schedule' : 'publish', actor.adminId);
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
    expectedVersion?: number,
  ) {
    if (!p.permissions.includes(action === 'offline' ? 'article:publish' : 'article:write'))
      throw new BizException('FORBIDDEN');
    const row = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR UPDATE`;
        const old = await tx.article.findUnique({ where: { id } });
        if (!old) throw new BizException('NOT_FOUND');
        assertArticleEditable(old.status, p.permissions);
        if (action === 'restore' ? !old.deletedAt : !!old.deletedAt)
          throw new BizException('INVALID_STATE_TRANSITION');
        if (action === 'offline') {
          await assertArticleChannel(tx, old, p.permissions.includes('article:write'));
          assertContentPublishVersion(p, 'article', old.version, expectedVersion);
          if (!['PUBLISHED', 'SCHEDULED'].includes(old.status))
            throw new BizException('INVALID_STATE_TRANSITION');
        }
        const draft = readArticleDraft(old);
        const data: Prisma.ArticleUpdateInput =
          action === 'offline'
            ? {
                status: 'OFFLINE',
                scheduledAt: null,
                // Keep the public text. rememberArticle snapshots the locked pre-withdrawal row.
                ...(draft.fields
                  ? {
                      editorialDraft: {
                        baseVersion: old.version + 1,
                        draftVersion: draft.draftVersion + 1,
                        fields: null,
                      },
                    }
                  : {}),
              }
            : action === 'delete'
              ? { deletedAt: new Date() }
              : { deletedAt: null };
        const saved = await tx.article.update({
          where: { id },
          data: { ...data, version: { increment: 1 }, updatedBy: actor.adminId },
        });
        if (action === 'offline') await clearDecisions(tx, saved);
        await rememberArticle(tx, old, saved, action, actor.adminId);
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
    if (!p.permissions.includes('article:write')) throw new BizException('FORBIDDEN');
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
          await rememberArticle(tx, row, changed[changed.length - 1], 'sort', actor.adminId);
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
  async cards(
    rows: Article[],
    lang: string,
    knownLocales?: Locale[],
    knownCategories?: ArticleCategory[],
  ) {
    if (!rows.length) return [];
    const activities = rows.map((row) => row.activity as unknown as ActivityInputDto | null);
    const limited = rows.filter(
      (_, i) => activities[i]?.registrationMode === 'ONLINE' && activities[i]?.quota != null,
    );
    const [locales, categories, totals] = await Promise.all([
      knownLocales ?? this.db.client.locale.findMany(),
      knownCategories ??
        this.db.client.articleCategory.findMany({
          where: { code: { in: [...new Set(rows.map((row) => row.categoryCode))] } },
        }),
      limited.length
        ? this.db.client.enrollment.groupBy({
            by: ['articleId'],
            where: {
              articleId: { in: limited.map((row) => row.id) },
              status: { in: ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED'] },
            },
            _sum: { participantCount: true },
          })
        : [],
    ]);
    const byCode = new Map(categories.map((c) => [c.code.toUpperCase(), c]));
    const taken = new Map(totals.map((t) => [t.articleId, t._sum.participantCount]));
    const cover = await this.presentation.covers(rows, lang, locales);
    const displayPrice = this.prices.displayForRequest();
    const now = Date.now();
    return Promise.all(
      rows.map(async (row, i) => {
        const category = byCode.get(row.categoryCode.toUpperCase());
        if (!category) throw new BizException('NOT_FOUND');
        const activity = activities[i];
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
          cover: cover(row.coverFileId),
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
                    : await displayPrice(activity.priceBase, activity.priceOverrides ?? null),
                quota: activity.quota,
                ...this.enrollmentState(activity, taken.get(row.id) ?? 0, now),
              }
            : null,
        };
      }),
    );
  }
  private enrollmentState(activity: ActivityInputDto, taken: number, now: number) {
    const mode = activity.registrationMode ?? 'CONTACT',
      online = mode === 'ONLINE';
    const remaining =
      online && activity.quota !== null ? Math.max(0, activity.quota - taken) : null;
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
    if (campSlot(q)) {
      const rows = await exampleRows(this.db.client, lang);
      return pageResult(
        await this.cards(rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), lang),
        rows.length,
        q,
      );
    }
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
      return pageResult(await this.cards(rows, lang, undefined, categories), total, q);
    };
    return authenticated
      ? load()
      : this.cache.remember('articles', q, lang, ['articles'], 60, load);
  }
  async recordView(slug: string, viewer: string) {
    const published = visible();
    const row = await this.db.client.article.findFirst({
      where: { slug, ...published },
      select: { id: true },
    });
    if (!row) throw new BizException('NOT_FOUND');
    const key = 'article-view:' + row.id + ':' + sha256(viewer);
    const visit = ulid();
    if (await this.redis.client.set(key, visit, 'EX', 1800, 'NX')) {
      // Keep content version/timestamps unchanged; reading must not invalidate page caches.
      const changed = await this.db.client.$executeRaw`UPDATE articles SET view_count=view_count+1
        WHERE id=${row.id} AND slug=${slug} AND status='PUBLISHED' AND deleted_at IS NULL AND published_at<=${published.publishedAt.lte}`;
      if (!changed)
        await this.redis.client.eval(
          "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
          1,
          key,
          visit,
        );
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
      const [article, ...relatedCards] = await this.cards([row, ...related], lang, locales, [
        category,
      ]);
      return {
        ...article,
        content: resolveText(row.content, lang, locales).value,
        author: row.author,
        viewCount: row.viewCount,
        prev: neighbor(prev),
        next: neighbor(next),
        related: relatedCards,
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
  syncIssues() {
    return syncIssues(this.db);
  }
  async syncRetry(articleId: string, version: number, actor: AuditActor) {
    await dispatchArticle(
      this.db,
      this.jobs,
      this.ops,
      { articleId, version },
      { actor, audit: this.audit },
    );
  }
  async changed(row: Article) {
    try {
      await dispatchArticle(this.db, this.jobs, this.ops, {
        articleId: row.id,
        version: row.version,
      });
    } catch {
      logger.warn(
        { articleId: row.id, version: row.version },
        'Pending publication will be retried',
      );
    }
  }
  async publishScheduled() {
    await retryArticles(this.db, this.jobs, this.ops);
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
          await rememberArticle(tx, current, result, 'scheduled', null);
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
