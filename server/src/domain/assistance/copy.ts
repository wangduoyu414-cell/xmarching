import { Injectable } from '@nestjs/common';
import type { AuditActor } from '../../common/audit';
import type { Principal } from '../auth/sessions';
import { articleDraftFields, readArticleDraft, type ArticleDraft } from '../content/article-draft';
import { Articles } from '../content/articles';
import { eventDraftState } from '../events/event-draft';
import { Events } from '../events/events';
import { cn, subject, type Tx, type Selection } from './row';

export async function copyRows(tx: Tx, scene: 'article' | 'event', q: Selection) {
  if (scene === 'event') {
    const rows = await tx.event.findMany({
      ...q,
      where: { ...q.where, deletedAt: null, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
      select: {
        id: true,
        version: true,
        name: true,
        status: true,
        summary: true,
        editorialDraft: { select: { fields: true, baseVersion: true, draftVersion: true } },
      },
    });
    return rows.map((r) => {
      const draft = r.editorialDraft?.fields as { name?: unknown; summary?: unknown } | null;
      const title = cn(draft?.name ?? r.name);
      return subject(
        r,
        title,
        '赛事摘要 · ' + title + (draft ? ' · 存在改稿' : ''),
        '',
        cn(draft?.summary ?? r.summary),
      );
    });
  }
  const categories = await tx.articleCategory.findMany({
    where: { channel: 'NEWS' },
    select: { code: true },
  });
  const rows = await tx.article.findMany({
    ...q,
    where: {
      ...q.where,
      deletedAt: null,
      status: 'PUBLISHED',
      categoryCode: { in: categories.map((r) => r.code) },
    },
    select: {
      id: true,
      version: true,
      title: true,
      categoryCode: true,
      summary: true,
      editorialDraft: true,
    },
  });
  return rows.map((r) => {
    const draft = (r.editorialDraft as unknown as ArticleDraft | null)?.fields;
    const title = cn(draft?.title ?? r.title);
    return subject(
      r,
      title,
      '新闻摘要 · ' + title + (draft ? ' · 存在改稿' : ''),
      '',
      cn(draft?.summary ?? r.summary),
    );
  });
}

@Injectable()
export class SummaryDrafts {
  constructor(
    private readonly articles: Articles,
    private readonly events: Events,
  ) {}
  async save(
    tx: Tx,
    p: Principal,
    actor: AuditActor,
    scene: 'article' | 'event',
    id: string,
    value: string,
  ) {
    if (scene === 'article') {
      const row = await tx.article.findUniqueOrThrow({ where: { id } });
      const draft = readArticleDraft(row);
      if (draft.fields && draft.baseVersion !== row.version) return false;
      const fields = draft.fields ?? articleDraftFields(row);
      await this.articles.saveDraftIn(
        tx,
        id,
        {
          baseVersion: row.version,
          draftVersion: draft.draftVersion,
          fields: { ...fields, summary: { ...fields.summary, 'zh-CN': value } },
        },
        p,
        actor,
      );
      return true;
    }
    const row = await tx.event.findUniqueOrThrow({
      where: { id },
      include: { editorialDraft: true },
    });
    const { baseVersion, draftVersion, fields } = eventDraftState(row, row.editorialDraft);
    if (baseVersion !== row.version) return false;
    await this.events.saveDraftIn(
      tx,
      id,
      {
        baseVersion,
        draftVersion,
        fields: { ...fields, summary: { ...fields.summary, 'zh-CN': value } },
      },
      p,
      actor,
    );
    return true;
  }
}
