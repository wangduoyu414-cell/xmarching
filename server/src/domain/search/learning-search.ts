import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors/biz.exception';
import { localeChain, resolveText } from '../../common/i18n';
import { Env } from '../../config/env';
import { Principal } from '../auth/sessions';
import { ContentPresentation } from '../content/presentation';
import { publishedCourse } from '../courses/courses';
import { curriculumAccess, lessonReady } from '../courses/curriculum-access';
import { CommunityAccess } from '../ecosystem/community-access';
import { contentExcerpt } from '../ecosystem/community-summary';
import { publicGearWhere } from '../ecosystem/gear';
import { LEARN_SEARCH_TYPES, LearnSearchType, SearchQueryDto } from './search.dto';

type Candidate = {
  type: LearnSearchType;
  id: string;
  slug: string;
  title: string;
  summary: string;
  fileId: string | null;
  date: Date;
  isFallback: boolean;
  learnHref: string;
  score: number;
};
const LIMIT = 300;
const html = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

/** Read current permissions directly; private learning content never enters the public search index. */
@Injectable()
export class LearningSearch {
  constructor(
    private readonly access: CommunityAccess,
    private readonly presentation: ContentPresentation,
    private readonly env: Env,
  ) {}
  query(p: Principal | undefined, q: SearchQueryDto, lang: string) {
    if (q.category || (q.type && !(LEARN_SEARCH_TYPES as readonly string[]).includes(q.type)))
      throw new BizException('VALIDATION_FAILED');
    return this.access.run(
      p,
      false,
      async (tx) => {
        const [flags, locales] = await Promise.all([
          tx.featureFlag.findMany(),
          tx.locale.findMany(),
        ]);
        const enabled = (key: string) => flags.some((f) => f.key === key && f.enabled),
          prefix = '/' + lang.toLowerCase();
        const text = (v: unknown) =>
          typeof v === 'string' ? { value: v, locale: lang } : resolveText(v, lang, locales);
        const terms = [
          ...new Set(
            q.q
              .trim()
              .split(/[\s，,。.!！?？:：;；]+/u)
              .filter(Boolean),
          ),
        ].slice(0, 8);
        if (!terms.length)
          return {
            items: [],
            total: 0,
            page: q.page,
            pageSize: q.pageSize,
            facets: { types: {}, categories: {} },
            truncated: false,
          };
        const json = (fields: string[]) =>
          fields.flatMap((field) =>
            localeChain(locales, lang).flatMap((locale) =>
              terms.map((term) => ({
                [field]: { path: '$."' + locale + '"', string_contains: term },
              })),
            ),
          );
        const strings = (fields: string[]) =>
          fields.flatMap((field) => terms.map((term) => ({ [field]: { contains: term } })));
        const wanted = (type: LearnSearchType, flag: string) =>
          enabled(flag) && (!q.type || q.type === type);
        const base = { status: 'PUBLISHED', deletedAt: null, mergedIntoId: null };
        const page = { take: LIMIT + 1, orderBy: { id: 'desc' as const } };
        const found: Candidate[] = [],
          counters: Record<string, number> = {};
        let truncated = false;
        const select = <T>(rows: T[]) => {
          if (rows.length > LIMIT) truncated = true;
          return rows.slice(0, LIMIT);
        };
        const add = (
          type: LearnSearchType,
          r: {
            id: string;
            slug: string;
            title: unknown;
            summary?: unknown;
            fileId?: string | null;
            createdAt: Date;
          },
          href: string,
        ) => {
          const title = text(r.title),
            summary = contentExcerpt(text(r.summary).value),
            hay = (title.value + ' ' + summary).normalize('NFKC').toLocaleLowerCase();
          const hits = terms.filter((t) =>
            hay.includes(t.normalize('NFKC').toLocaleLowerCase()),
          ).length;
          if (!hits) return;
          counters[type] = (counters[type] ?? 0) + 1;
          found.push({
            type,
            id: r.id,
            slug: r.slug,
            title: title.value,
            summary,
            fileId: r.fileId ?? null,
            date: r.createdAt,
            isFallback: title.locale !== lang,
            learnHref: href,
            score:
              hits + (title.value.toLocaleLowerCase().includes(q.q.toLocaleLowerCase()) ? 2 : 0),
          });
        };
        if (wanted('COURSE', 'learning'))
          for (const r of select(
            await tx.course.findMany({
              where: { ...publishedCourse(), OR: json(['title', 'summary']) },
              ...page,
            }),
          ))
            add('COURSE', { ...r, fileId: r.coverFileId }, '/learn/courses/' + r.slug);
        if (wanted('LESSON', 'learning')) {
          const rows = select(
            await tx.lesson.findMany({
              where: { deletedAt: null, OR: json(['title', 'summary']) },
              ...page,
            }),
          );
          const courses = await tx.course.findMany({
            where: { ...publishedCourse(), id: { in: rows.map((l) => l.courseId) } },
          });
          for (const r of rows) {
            const c = courses.find((c) => c.id === r.courseId);
            if (
              !c ||
              !(await lessonReady(tx, r, this.env.get('VOD_PROVIDER'))) ||
              (await curriculumAccess(tx, c, p?.id, r)) !== 'OK'
            )
              continue;
            add('LESSON', { ...r, slug: r.id, fileId: c.coverFileId }, '/learn/lessons/' + r.id);
          }
        }
        if (wanted('QUESTION', 'community'))
          for (const r of select(
            await tx.communityPost.findMany({
              where: {
                AND: [
                  await this.access.postWhere(tx, p),
                  {
                    type: 'QUESTION',
                    status: 'PUBLISHED',
                    parentId: null,
                    OR: strings(['title', 'body']),
                  },
                ],
              },
              ...page,
            }),
          ))
            add(
              'QUESTION',
              { ...r, slug: r.id, title: r.title ?? '', summary: r.body },
              '/learn/community/q/' + r.id,
            );
        if (wanted('TEAM', 'graph'))
          for (const r of select(
            await tx.team.findMany({
              where: { ...base, status: 'PUBLISHED', OR: json(['name', 'intro']) },
              ...page,
            }),
          ))
            add(
              'TEAM',
              { ...r, title: r.name, summary: r.intro, fileId: r.logoFileId },
              prefix + '/teams/' + r.slug,
            );
        if (wanted('PERSON', 'graph'))
          for (const r of select(
            await tx.person.findMany({
              where: {
                ...base,
                visibility: 'PUBLIC',
                isMinor: false,
                OR: [...strings(['displayName']), ...json(['names', 'bio'])],
              },
              ...page,
            }),
          )) {
            if (!(await this.access.access.personPublic(tx, r))) continue;
            add(
              'PERSON',
              {
                ...r,
                title: { 'zh-CN': r.displayName, ...((r.names as object) ?? {}) },
                summary: r.bio,
                fileId: r.avatarFileId,
              },
              prefix + '/people/' + r.slug,
            );
          }
        if (wanted('ORG', 'organizations') && enabled('graph'))
          for (const r of select(
            await tx.organization.findMany({
              where: { ...base, OR: json(['name', 'intro']) },
              ...page,
            }),
          ))
            add(
              'ORG',
              { ...r, title: r.name, summary: r.intro, fileId: r.logoFileId },
              prefix + '/orgs/' + r.slug,
            );
        if (wanted('GEAR', 'gear'))
          for (const r of select(
            await tx.gearModel.findMany({
              where: { ...publicGearWhere(), OR: json(['name']) },
              ...page,
            }),
          ))
            add(
              'GEAR',
              { ...r, title: r.name, fileId: (r.imageFileIds as string[])[0] },
              prefix + '/gear/' + r.slug,
            );
        found.sort(
          (a, b) =>
            b.score - a.score ||
            +b.date - +a.date ||
            a.id.localeCompare(b.id) ||
            a.type.localeCompare(b.type),
        );
        const items = await Promise.all(
          found.slice((q.page - 1) * q.pageSize, q.page * q.pageSize).map(async (r) => ({
            type: r.type,
            id: r.id,
            slug: r.slug,
            title: r.title,
            summary: r.summary,
            highlight: { title: html(r.title), summary: html(r.summary) },
            category: null,
            date: r.date.toISOString(),
            cover: await this.presentation.image(r.fileId, lang, locales, tx),
            isFallback: r.isFallback,
            learnHref: r.learnHref,
          })),
        );
        return {
          items,
          total: found.length,
          page: q.page,
          pageSize: q.pageSize,
          facets: { types: counters, categories: {} },
          truncated,
        };
      },
      false,
      'learning',
    );
  }
}
