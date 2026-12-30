import { queueArticleChange } from './article-dispatch';
import { ulid } from 'ulid';
import { Article, ArticleVersion, Prisma } from '../../generated/prisma/client';
import { articleDraftFields, readArticleDraft } from './article-draft';
import { invalidateDecisions } from './editorial';

function snapshot(row: Article, action: string, createdBy: string | null) {
  return {
    id: ulid(),
    articleId: row.id,
    version: row.version,
    draftVersion: readArticleDraft(row).draftVersion,
    createdBy,
    action,
    createdAt: action === 'baseline' ? row.updatedAt : new Date(),
    snapshot: JSON.parse(JSON.stringify(row)) as Prisma.InputJsonValue,
  };
}

// Called under the article row lock, in the same transaction as each mutation.
// The initial pair also captures articles that predate history tracking.
export async function rememberArticle(
  tx: Prisma.TransactionClient,
  prior: Article | null,
  saved: Article,
  action: string,
  actor: string | null,
) {
  const rows = prior ? [snapshot(prior, 'baseline', prior.updatedBy)] : [];
  rows.push(snapshot(saved, action, actor));
  await tx.articleVersion.createMany({ data: rows, skipDuplicates: true });
  await invalidateDecisions(tx, saved);
  await queueArticleChange(tx, prior, saved);
}

export function readSnapshot(version: ArticleVersion) {
  const row = version.snapshot as unknown as Article;
  const { snapshot: _snapshot, articleId: _articleId, ...metadata } = version;
  const draft = readArticleDraft(row).fields;
  const revision =
    !!draft &&
    ['baseline', 'draft.save', 'draft.restore', 'translation.draft'].includes(version.action);
  return {
    ...metadata,
    status: row.status,
    revision,
    fields: revision ? draft! : articleDraftFields(row),
  };
}
