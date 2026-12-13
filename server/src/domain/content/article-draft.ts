import { Article, Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { LText, Locale, validateLText } from '../../common/i18n';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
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
  return {
    title: row.title as LText,
    summary: row.summary as LText,
    content: row.content as LText,
    coverFileId: row.coverFileId,
    author: row.author,
    tags: row.tags as string[],
    seo: row.seo as unknown as ArticleDraftFieldsDto['seo'],
  };
}
export async function assertDraftArticle(
  tx: Prisma.TransactionClient,
  row: Article | null,
  allowLearning = false,
) {
  if (!row || row.deletedAt) throw new BizException('NOT_FOUND');
  if (row.status !== 'PUBLISHED') throw new BizException('INVALID_STATE_TRANSITION');
  const category = await tx.articleCategory.findUnique({ where: { code: row.categoryCode } });
  if (category?.channel !== 'NEWS' && !(allowLearning && category?.channel === 'LEARNING'))
    throw new BizException('FORBIDDEN');
  return row;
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

/** Recheck at apply time too. Publisher may retain an editor's already approved draft files. */
export async function validateDraftFiles(
  tx: Prisma.TransactionClient,
  p: Principal,
  fields: Pick<ArticleDraftFieldsDto, 'coverFileId' | 'content'>,
  retained: Pick<ArticleDraftFieldsDto, 'coverFileId' | 'content'>[],
  files: Files,
  rich: RichText,
) {
  const retainedKeys = new Set(retained.flatMap((entry) => rich.imageKeys(entry.content)));
  const retainedIds = retained.map((entry) => entry.coverFileId).filter((v): v is string => !!v);
  const validate = async (fileId: string, keep: boolean) => {
    await tx.$queryRaw`SELECT id FROM files WHERE id=${fileId} FOR SHARE`;
    const file = await files.reference(tx, p, fileId, ['CONTENT_IMAGE'], keep ? [fileId] : []);
    if (file.bucket !== 'PUBLIC' || !file.mime.startsWith('image/') || file.ownerType !== 'ADMIN')
      throw new BizException('FORBIDDEN');
    if (!p.permissions.includes('file:write') && file.ownerId !== p.id && !keep)
      throw new BizException('FORBIDDEN');
  };
  let field = 'coverFileId';
  try {
    if (fields.coverFileId)
      await validate(fields.coverFileId, retainedIds.includes(fields.coverFileId));
    const imageLocale = new Map<string, string>();
    for (const [code, html] of Object.entries(fields.content)) {
      for (const key of rich.imageKeys({ [code]: html })) imageLocale.set(key, code);
    }
    for (const objectKey of [...imageLocale.keys()].sort()) {
      field = 'content.' + imageLocale.get(objectKey);
      const file = await tx.file.findUnique({ where: { objectKey } });
      if (!file) throw new BizException('FILE_NOT_READY');
      await validate(file.id, retainedKeys.has(objectKey));
    }
  } catch (error) {
    if (error instanceof BizException && ['FILE_NOT_READY', 'FORBIDDEN'].includes(error.code))
      throw new BizException(error.code, undefined, [
        { field, message: 'Choose an available public content image' },
      ]);
    throw error;
  }
}
