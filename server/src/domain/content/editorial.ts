import { Audit, AuditActor } from '../../common/audit';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { LText, Locale } from '../../common/i18n';
import { Article, Page, Prisma } from '../../generated/prisma/client';
import { articleDraftFields, readArticleDraft } from './article-draft';
import { ArticleDraftFieldsDto } from './article.dto';
import {
  EditorialLocaleDto,
  EditorialReviewDto,
  EditorialStateDto,
  EditorialVersionDto,
} from './editorial.dto';

export function invalidField(field: string, message: string): never {
  throw new BizException('VALIDATION_FAILED', 400, [{ field, message }]);
}

export function requireVersion(row: Article | Page, input: EditorialVersionDto) {
  const draftVersion = 'slug' in row ? readArticleDraft(row).draftVersion : 0;
  if (input.expectedVersion !== row.version || input.draftVersion !== draftVersion)
    throw new BizException('VERSION_CONFLICT', 409, { version: row.version, draftVersion });
}

export function mergeLanguage(live: LText, draft: LText, code: string): LText {
  const merged = { ...live };
  if (Object.hasOwn(draft, code)) merged[code] = draft[code];
  else delete merged[code];
  return merged;
}

export function localizedArticle(
  live: ArticleDraftFieldsDto | null,
  draft: ArticleDraftFieldsDto,
  locale: Locale,
): ArticleDraftFieldsDto {
  const text = (a: LText | undefined, b: LText) => mergeLanguage(a ?? {}, b, locale.code);
  // Only the default language can release changes to shared artwork and credits.
  return {
    ...(locale.isDefault || !live ? draft : live),
    title: text(live?.title, draft.title),
    summary: text(live?.summary, draft.summary),
    content: text(live?.content, draft.content),
    seo: {
      title: text(live?.seo.title, draft.seo.title),
      description: text(live?.seo.description, draft.seo.description),
    },
  };
}

const pageFields = (row: { title: unknown; content: unknown }): ArticleDraftFieldsDto => ({
  title: row.title as LText,
  content: row.content as LText,
  summary: {},
  seo: { title: {}, description: {} },
  tags: [],
  author: null,
  coverFileId: null,
});
export function editorialContext(row: Article | Page) {
  return 'slug' in row
    ? { kind: 'ARTICLE', resourceId: row.id }
    : { kind: 'PAGE', resourceId: row.key };
}
export function articleLocation(row: Article) {
  return (row.activity as { location?: LText } | null)?.location ?? {};
}
function digest(fields: ArticleDraftFieldsDto, location: LText, locale: Locale) {
  const code = locale.code;
  return sha256(
    JSON.stringify([
      fields.title[code] ?? '',
      fields.content[code] ?? '',
      fields.summary[code] ?? '',
      fields.seo.title[code] ?? '',
      fields.seo.description[code] ?? '',
      location[code] ?? '',
      ...(locale.isDefault ? [fields.author ?? null, fields.coverFileId ?? null, fields.tags] : []),
    ]),
  );
}

export async function editorialState(tx: Prisma.TransactionClient, row: Article | Page) {
  const context = editorialContext(row);
  const [locales, decisions] = await Promise.all([
    tx.locale.findMany(),
    tx.editorialReview.findMany({ where: context }),
  ]);
  const article = 'slug' in row ? row : null;
  const page = 'key' in row ? row : null;
  const draft = article ? readArticleDraft(article) : null;
  const prior = page?.currentVersion
    ? await tx.pageVersion.findUniqueOrThrow({
        where: { pageKey_versionNo: { pageKey: page.key, versionNo: page.currentVersion } },
      })
    : null;
  const live =
    article?.status === 'PUBLISHED'
      ? articleDraftFields(article)
      : prior
        ? pageFields(prior)
        : null;
  const fields = article ? (draft?.fields ?? articleDraftFields(article)) : pageFields(row);
  const liveLocation = article?.status === 'PUBLISHED' ? articleLocation(article) : {};
  const location = article ? (draft?.location ?? articleLocation(article)) : {};
  const languages = locales.map((locale) => {
    const code = locale.code;
    const current = digest(fields, location, locale);
    const previous = decisions.find((r) => r.locale === code);
    const decision = previous?.digest === current ? previous : null;
    const published = !!live?.title[code]?.trim() && !!live.content[code]?.trim();
    const changed =
      current !== digest(live ?? pageFields({ title: {}, content: {} }), liveLocation, locale);
    const ready = !!fields.title[code]?.trim() && !!fields.content[code]?.trim();
    return {
      locale: code,
      changed,
      published,
      token: sha256(
        JSON.stringify([
          context,
          row.version,
          draft?.draftVersion ?? 0,
          code,
          current,
          previous ?? null,
        ]),
      ),
      status:
        !changed && published
          ? 'LIVE'
          : !ready
            ? 'MISSING'
            : decision
              ? decision.approved
                ? 'APPROVED'
                : 'REJECTED'
              : 'PENDING',
      note: decision?.note ?? null,
      reviewedBy: decision?.reviewedBy ?? null,
      reviewedAt: decision?.reviewedAt ?? null,
    };
  });
  const state: EditorialStateDto = {
    expectedVersion: row.version,
    draftVersion: draft?.draftVersion ?? 0,
    stale:
      (!!draft?.fields && draft.baseVersion !== row.version) || article?.status === 'SCHEDULED',
    firstPublication: !live,
    requiresConsent: page?.requiresConsent ?? false,
    fields,
    location,
    languages: languages.filter((_, i) => locales[i].enabled),
  };
  return { state, live, prior, locales, decisions, languages, context };
}
type Review = Awaited<ReturnType<typeof editorialState>>;
export function checkLanguage(review: Review, input: EditorialLocaleDto, publishing: boolean) {
  const { state, locales } = review;
  const item = state.languages.find((v) => v.locale === input.locale);
  if (!item) invalidField('locale', 'Choose an enabled language');
  if (
    state.stale ||
    state.expectedVersion !== input.expectedVersion ||
    state.draftVersion !== input.draftVersion ||
    item.token !== input.token
  )
    throw new BizException('VERSION_CONFLICT', 409, {
      version: state.expectedVersion,
      draftVersion: state.draftVersion,
    });
  const locale = locales.find((l) => l.code === input.locale)!;
  if (!item.changed) throw new BizException('INVALID_STATE_TRANSITION');
  if (publishing && state.firstPublication && !locale.isDefault)
    invalidField('locale', 'Publish the default language first');
  if (!state.fields.title[input.locale]?.trim())
    invalidField('title.' + input.locale, 'Title required');
  if (!state.fields.content[input.locale]?.trim())
    invalidField('content.' + input.locale, 'Content required');
  if (publishing && item.status !== 'APPROVED')
    invalidField('locale', 'Review this language before publishing');
  return locale;
}
export async function recordDecision(
  tx: Prisma.TransactionClient,
  row: Article | Page,
  input: EditorialReviewDto,
  actor: AuditActor,
  audit: Audit,
) {
  const review = await editorialState(tx, row);
  const locale = checkLanguage(review, input, false);
  const key = { ...review.context, locale: locale.code };
  const decision = {
    digest: digest(review.state.fields, review.state.location, locale),
    approved: input.approved,
    note: input.note?.trim() || null,
    reviewedAt: new Date(),
    reviewedBy: actor.adminId,
  };
  await tx.editorialReview.upsert({
    where: { kind_resourceId_locale: key },
    create: { ...key, ...decision },
    update: decision,
  });
  const type = key.kind.toLowerCase();
  await audit.write(
    {
      ...actor,
      action: type + '.locale.review',
      resourceType: type + 's',
      resourceId: key.resourceId,
      after: {
        locale: key.locale,
        approved: input.approved,
        version: row.version,
        draftVersion: input.draftVersion,
      },
      reason: decision.note ?? undefined,
    },
    tx,
  );
  return (await editorialState(tx, row)).state;
}

// Existing whole-document publishing remains available until language review begins.
export async function requireBulkApproval(tx: Prisma.TransactionClient, row: Article | Page) {
  if (!(await tx.editorialReview.count({ where: editorialContext(row) }))) return;
  const review = await editorialState(tx, row);
  if (!review.decisions.length) return;
  const pending = review.languages.find((l) => l.changed && l.status !== 'APPROVED');
  if (pending)
    invalidField(
      'title.' + pending.locale,
      'Complete the language review before publishing all languages',
    );
}
export async function clearDecisions(tx: Prisma.TransactionClient, row: Article | Page) {
  await tx.editorialReview.deleteMany({ where: editorialContext(row) });
}

// Do not resurrect an old approval when reverting an edit (A → B → A).
export async function invalidateDecisions(tx: Prisma.TransactionClient, row: Article | Page) {
  const context = editorialContext(row);
  if (!(await tx.editorialReview.count({ where: context }))) return;
  const { languages, decisions } = await editorialState(tx, row);
  const invalid = decisions
    .filter((d) => !languages.find((l) => l.locale === d.locale)?.reviewedAt)
    .map((d) => d.locale);
  if (invalid.length)
    await tx.editorialReview.updateMany({
      where: { ...context, locale: { in: invalid } },
      data: { digest: '0'.repeat(64) },
    });
}
