import { Article, Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { LText, Locale, validateLText } from '../../common/i18n';
export { validateDraftFiles } from './display-files';

import { RichText } from './rich-text';
import { ArticleDraftFieldsDto, ArticleDraftVersionDto } from './article.dto';

export interface ArticleDraft {
  baseVersion: number;
  draftVersion: number;
  fields: ArticleDraftFieldsDto | null;
  // Retained internally when the first publication includes one language only.
  location?: LText;
}
export function readArticleDraft(row: Article): ArticleDraft {
  return row.editorialDraft
    ? (row.editorialDraft as unknown as ArticleDraft)
    : { baseVersion: row.version, draftVersion: 0, fields: null };
}
export function withoutArticleDraft(row: Article) {
  const { editorialDraft: _draft, ...published } = row;
  return published;
}
export function articleDraftFields(row: Article): ArticleDraftFieldsDto {
  const seo = row.seo as Partial<ArticleDraftFieldsDto['seo']> | null;
  return {
    title: row.title as LText,
    summary: row.summary as LText,
    content: row.content as LText,
    coverFileId: row.coverFileId,
    author: row.author,
    tags: row.tags as string[],
    seo: { title: seo?.title ?? {}, description: seo?.description ?? {} },
  };
}
export async function assertDraftArticle(
  tx: Prisma.TransactionClient,
  row: Article | null,
  allowLearning = false,
) {
  if (!row || row.deletedAt) throw new BizException('NOT_FOUND');
  if (row.status !== 'PUBLISHED') throw new BizException('INVALID_STATE_TRANSITION');
  await assertArticleChannel(tx, row, allowLearning);
  return row;
}

// Called after locking the article. A category can change channel without changing article.version.
export async function assertArticleChannel(
  tx: Prisma.TransactionClient,
  row: Article,
  allowLearning: boolean,
) {
  if (!allowLearning)
    await tx.$queryRaw`SELECT code FROM article_categories WHERE code=${row.categoryCode} FOR SHARE`;
  const category = await tx.articleCategory.findUnique({ where: { code: row.categoryCode } });
  if (category?.channel !== 'NEWS' && !(allowLearning && category?.channel === 'LEARNING'))
    throw new BizException('FORBIDDEN');
}
export function assertDraftVersions(row: Article, input: ArticleDraftVersionDto, discard = false) {
  const draft = readArticleDraft(row);
  if (
    input.baseVersion !== row.version ||
    input.draftVersion !== draft.draftVersion ||
    (!discard && draft.fields && draft.baseVersion !== row.version)
  )
    throw new BizException('VERSION_CONFLICT', 409, {
      version: row.version,
      draftVersion: draft.draftVersion,
      baseVersion: draft.baseVersion,
    });
  return draft;
}
export function normalizeDraftFields(
  fields: ArticleDraftFieldsDto,
  locales: Locale[],
  rich: RichText,
) {
  const allowed = ['title', 'summary', 'content', 'coverFileId', 'author', 'tags', 'seo'];
  if (Object.keys(fields).some((key) => !allowed.includes(key)))
    throw new BizException('FORBIDDEN');
  for (const key of ['title', 'summary', 'content'] as const)
    validateLText(fields[key], locales, key !== 'summary', key);
  validateLText(fields.seo.title, locales, false, 'seo.title');
  validateLText(fields.seo.description, locales, false, 'seo.description');
  const content = rich.localized(fields.content);
  validateLText(content, locales, true, 'content');
  return {
    ...fields,
    content,
    coverFileId: fields.coverFileId ?? null,
    author: fields.author ?? null,
  };
}
