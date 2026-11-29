import { Injectable } from '@nestjs/common';
import { requestLocale, resolveText } from '../../common/i18n';
import { BizException } from '../../common/errors/biz.exception';
import { AiSource } from '../../infra/companion-provider';
import { Env } from '../../config/env';
import { Course, Lesson, KnowledgeCard, CommunityPost } from '../../generated/prisma/client';
import { curriculumAccess, lessonReady } from '../courses/curriculum-access';
import { GraphTx } from './graph-access';
import { CommunityAccess } from './community-access';
import { certifiedCommunityUser } from './community-scope';
import { companionPlain, companionTerms, companionScore } from './companion-rules';
import { schoolRecord } from './school-access';
import { publicGearWhere } from './gear';
@Injectable()
export class CompanionSources {
  constructor(
    private readonly community: CommunityAccess,
    private readonly env: Env,
  ) {}
  async lesson(tx: GraphTx, userId: string, id: string) {
    const l = await tx.lesson.findFirst({ where: { id, deletedAt: null } }),
      c =
        l &&
        (await tx.course.findFirst({
          where: { id: l.courseId, status: 'PUBLISHED', deletedAt: null },
        }));
    if (
      !l ||
      !c ||
      !c.publishedAt ||
      c.publishedAt > new Date() ||
      !(await lessonReady(tx, l, this.env.get('VOD_PROVIDER')))
    )
      throw new BizException('NOT_FOUND');
    const reason = await curriculumAccess(tx, c, userId, l);
    if (reason !== 'OK') throw new BizException('FORBIDDEN', 403, { reason });
    return { lesson: l, course: c };
  }
  async lessonSource(tx: GraphTx, l: Lesson, c: Course, lang: string): Promise<AiSource> {
    const locales = await tx.locale.findMany(),
      teacher =
        c.teacherId &&
        (await tx.expert.findFirst({
          where: { id: c.teacherId, status: 'PUBLISHED', deletedAt: null },
        }));
    const text = [
      resolveText(l.summary, lang, locales).value,
      ...(l.tips as string[]),
      ...(l.mistakes as string[]),
      resolveText(c.summary, lang, locales).value,
      resolveText(c.description, lang, locales).value,
    ].join(' ');
    return {
      type: 'LESSON',
      id: l.id,
      title: resolveText(l.title, lang, locales).value,
      excerpt: companionPlain(text).slice(0, 200),
      authorName: teacher ? resolveText(teacher.name, lang, locales).value : '课程内容（未署名）',
      href: '/learn/courses/' + encodeURIComponent(c.slug) + '?lessonId=' + l.id,
      sourceVersion: c.version + ':' + l.version,
    };
  }
  async cardSource(tx: GraphTx, r: KnowledgeCard): Promise<AiSource | null> {
    if (
      r.status !== 'PUBLISHED' ||
      !r.expertCheckedBy ||
      !r.lastCheckedAt ||
      (r.nextReviewAt && r.nextReviewAt <= new Date()) ||
      !(await certifiedCommunityUser(tx, r.expertCheckedBy, true))
    )
      return null;
    const ids = r.authorPersonIds as string[],
      people = await tx.person.findMany({
        where: {
          id: { in: ids },
          status: 'PUBLISHED',
          visibility: 'PUBLIC',
          isMinor: false,
          deletedAt: null,
          mergedIntoId: null,
        },
      });
    if (!ids.length || people.length !== new Set(ids).size) return null;
    for (const person of people)
      if (!(await this.community.access.personPublic(tx, person))) return null;
    if ((r.sourcePostIds as string[]).length) {
      if (!(await tx.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled) return null;
      for (const id of r.sourcePostIds as string[]) {
        const post = await tx.communityPost.findFirst({
          where: { AND: [await this.community.postWhere(tx), { id, status: 'PUBLISHED' }] },
        });
        if (!post || !(await this.postSource(tx, post))) return null;
      }
    }
    return {
      type: 'CARD',
      id: r.id,
      title: r.title,
      excerpt: companionPlain([r.summary, ...(r.keyPoints as string[])].join(' ')).slice(0, 200),
      authorName: people.map((p) => p.displayName).join('、'),
      href: '/api/v1/cards/' + encodeURIComponent(r.slug),
      sourceVersion: String(r.version),
    };
  }
  async postSource(tx: GraphTx, r: CommunityPost): Promise<AiSource | null> {
    if (r.type !== 'ANSWER' || !r.parentId) return null;
    const visible = await this.community.postWhere(tx),
      parent = await tx.communityPost.findFirst({
        where: { AND: [visible, { id: r.parentId, status: 'PUBLISHED', type: 'QUESTION' }] },
      });
    if (
      !parent ||
      !(
        parent.acceptedAnswerId === r.id ||
        (r.expertCheckedBy && (await certifiedCommunityUser(tx, r.expertCheckedBy, true)))
      )
    )
      return null;
    const author = await tx.user.findFirst({
      where: { id: r.authorUserId, status: 'ACTIVE' },
      select: { nickname: true, isMinor: true },
    });
    if (!author) return null;
    return {
      type: 'POST',
      id: r.id,
      title: parent.title ?? '精选回答',
      excerpt: companionPlain(r.body).slice(0, 200),
      authorName: author.isMinor ? author.nickname.slice(0, 1) + '**' : author.nickname,
      href: '/api/v1/posts/' + parent.id + '#answer-' + r.id,
      sourceVersion: parent.version + ':' + r.version,
    };
  }
  async retrieve(tx: GraphTx, question: string, courseId?: string): Promise<AiSource[]> {
    const terms = companionTerms(question);
    if (!terms.length) return [];
    const sources: AiSource[] = [],
      flags = await tx.featureFlag.findMany({
        where: { key: { in: ['knowledge', 'community'] }, enabled: true },
      });
    if (flags.some((f) => f.key === 'knowledge')) {
      const cards = await tx.knowledgeCard.findMany({
        where: {
          status: 'PUBLISHED',
          ...(courseId ? { courseIds: { array_contains: courseId } } : {}),
          OR: terms.flatMap((t) => [{ title: { contains: t } }, { summary: { contains: t } }]),
        },
        orderBy: { lastCheckedAt: 'desc' },
        take: 40,
      });
      for (const r of cards) {
        const source = await this.cardSource(tx, r);
        if (source?.excerpt) sources.push(source);
      }
    }
    if (!courseId && flags.some((f) => f.key === 'community')) {
      const visible = await this.community.postWhere(tx),
        answers = await tx.communityPost.findMany({
          where: {
            AND: [
              visible,
              {
                type: 'ANSWER',
                status: 'PUBLISHED',
                OR: terms.map((t) => ({ body: { contains: t } })),
              },
            ],
          },
          orderBy: { usefulCount: 'desc' },
          take: 40,
        });
      for (const r of answers) {
        const source = await this.postSource(tx, r);
        if (source?.excerpt) sources.push(source);
      }
    }
    return sources
      .sort(
        (a, b) =>
          companionScore(b.title + ' ' + b.excerpt, terms) -
          companionScore(a.title + ' ' + a.excerpt, terms),
      )
      .slice(0, 3);
  }
  async current(
    tx: GraphTx,
    source: AiSource,
    lesson?: { lesson: Lesson; course: Course },
    lang = 'zh-CN',
  ) {
    let now: AiSource | null = null;
    if (source.type === 'LESSON' && lesson?.lesson.id === source.id)
      now = await this.lessonSource(tx, lesson.lesson, lesson.course, lang);
    if (
      source.type === 'CARD' &&
      (await tx.featureFlag.findUnique({ where: { key: 'knowledge' } }))?.enabled
    ) {
      const r = await tx.knowledgeCard.findUnique({ where: { id: source.id } });
      if (r) now = await this.cardSource(tx, r);
    }
    if (
      source.type === 'POST' &&
      (await tx.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled
    ) {
      const r = await tx.communityPost.findFirst({
        where: {
          AND: [await this.community.postWhere(tx), { id: source.id, status: 'PUBLISHED' }],
        },
      });
      if (r) now = await this.postSource(tx, r);
    }
    return !!now && now.sourceVersion === source.sourceVersion;
  }
  async card(tx: GraphTx, slug: string, lang?: string) {
    const r = await tx.knowledgeCard.findUnique({ where: { slug } });
    if (!r || !(await this.cardSource(tx, r))) throw new BizException('NOT_FOUND');
    const locales = await tx.locale.findMany();
    lang = requestLocale(locales, lang);
    const enabled = new Set(
      (
        await tx.featureFlag.findMany({
          where: { key: { in: ['graph', 'learning', 'gear'] }, enabled: true },
        })
      ).map((f) => f.key),
    );
    const people = enabled.has('graph')
      ? await tx.person.findMany({ where: { id: { in: r.authorPersonIds as string[] } } })
      : [];
    const courses = enabled.has('learning')
      ? await tx.course.findMany({
          where: {
            id: { in: r.courseIds as string[] },
            status: 'PUBLISHED',
            deletedAt: null,
            publishedAt: { lte: new Date() },
          },
        })
      : [];
    const gear = enabled.has('gear')
      ? await tx.gearModel.findMany({
          where: { id: { in: r.gearIds as string[] }, ...publicGearWhere() },
        })
      : [];
    const reviewer = await tx.user.findFirst({
      where: { id: r.expertCheckedBy!, status: 'ACTIVE', isMinor: false },
      select: { nickname: true },
    });
    return {
      ...schoolRecord(r),
      slug: r.slug,
      title: r.title,
      summary: r.summary,
      keyPoints: r.keyPoints,
      mistakes: r.mistakes,
      demoAnchors: r.demoAnchors,
      sourcePostIds: r.sourcePostIds,
      authorPersonIds: r.authorPersonIds,
      skillTags: r.skillTags,
      gearIds: r.gearIds,
      courseIds: r.courseIds,
      authors: people.map((p) => ({
        slug: p.slug,
        name: resolveText(
          { 'zh-CN': p.displayName, ...(p.names as Record<string, string> | null) },
          lang,
          locales,
        ).value,
      })),
      courses: courses.map((c) => ({
        slug: c.slug,
        title: resolveText(c.title, lang, locales).value,
      })),
      gear: gear.map((g) => ({ slug: g.slug, name: resolveText(g.name, lang, locales).value })),
      reviewer: reviewer ? { name: reviewer.nickname } : null,
      status: r.status,
      expertCheckedBy: r.expertCheckedBy!,
      lastCheckedAt: r.lastCheckedAt!.toISOString(),
      ...(r.nextReviewAt ? { nextReviewAt: r.nextReviewAt.toISOString() } : {}),
    };
  }
}
