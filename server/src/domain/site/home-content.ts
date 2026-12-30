import { Injectable } from '@nestjs/common';
import type { Lesson, Locale, Prisma } from '../../generated/prisma/client';
import { resolveText } from '../../common/i18n';
import { Db } from '../../infra/prisma';
import { Env } from '../../config/env';
import { ContentPresentation } from '../content/presentation';
import { publishedCourse } from '../courses/courses';
import { curriculumAccess, readyLessonIds } from '../courses/curriculum-access';
import { CommunityAccess } from '../ecosystem/community-access';
import { contentExcerpt, questionSummaries } from '../ecosystem/community-summary';
import { HomeContentDoorsDto, HomeRecommendedLessonDto } from './home-content.dto';

export function homeBeijingWeekStart(now: Date) {
  const bj = new Date(+now + 8 * 3600000),
    days = (bj.getUTCDay() + 6) % 7;
  return new Date(
    Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate() - days) - 8 * 3600000,
  );
}
@Injectable()
export class HomeContent {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly community: CommunityAccess,
    private readonly presentation: ContentPresentation,
  ) {}
  private async recommend(
    tx: Prisma.TransactionClient,
    locales: Locale[],
    lang: string,
    now: Date,
  ): Promise<HomeRecommendedLessonDto | null> {
    const eligible = await tx.course.findMany({
      where: { ...publishedCourse(), learnAccess: 'FREE' },
      select: { id: true },
    });
    if (!eligible.length) return null;
    const courseIds = eligible.map((c) => c.id);
    const batch = 50;
    let cursor: string | undefined;
    for (;;) {
      const lessons: Lesson[] = await tx.lesson.findMany({
        where: { courseId: { in: courseIds }, deletedAt: null },
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
        take: batch,
      });
      const ready = await readyLessonIds(tx, lessons, this.env.get('VOD_PROVIDER'));
      const playable = new Set(lessons.filter((l) => ready.has(l.id)).map((l) => l.courseId));
      const courses = playable.size
        ? await tx.course.findMany({
            where: { id: { in: [...playable] }, ...publishedCourse(), learnAccess: 'FREE' },
          })
        : [];
      const day = Math.floor((+now + 8 * 3600000) / 86400000),
        courseById = new Map(courses.map((c) => [c.id, c]));
      for (let offset = 0; offset < lessons.length; offset++) {
        const l = lessons[(day + offset) % lessons.length],
          c = courseById.get(l.courseId);
        if (!c || !ready.has(l.id) || (await curriculumAccess(tx, c, undefined, l)) !== 'OK')
          continue;
        return {
          id: l.id,
          title: resolveText(l.title, lang, locales).value,
          courseSlug: c.slug,
          courseTitle: resolveText(c.title, lang, locales).value,
          cover: await this.presentation.image(c.coverFileId, lang, locales, tx),
          durationSec: l.durationSec ?? (l.video as { durationSec?: number })?.durationSec ?? null,
          learnHref: '/learn/lessons/' + l.id,
        };
      }
      if (lessons.length < batch) return null;
      cursor = lessons[lessons.length - 1].id;
    }
  }
  read(lang: string, now = new Date()): Promise<HomeContentDoorsDto> {
    return this.db.publicRead(async (tx) => {
      const [flags, locales, event] = await Promise.all([
        tx.featureFlag.findMany({
          where: { key: { in: ['learning', 'community'] }, enabled: true },
          select: { key: true },
        }),
        tx.locale.findMany(),
        tx.event.findFirst({
          where: { status: 'PUBLISHED', deletedAt: null, startAt: { gte: now } },
          orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
          select: { id: true, slug: true, name: true, startAt: true, registrationClosesAt: true },
        }),
      ]);
      const enabled = (key: string) => flags.some((f) => f.key === key),
        prefix = '/' + lang.toLowerCase();
      const recommendedLesson = enabled('learning')
        ? await this.recommend(tx, locales, lang, now)
        : null;
      const visible = enabled('community') ? await this.community.postWhere(tx) : undefined;
      const questions = visible
        ? await tx.communityPost.findMany({
            where: {
              AND: [
                visible,
                {
                  type: 'QUESTION',
                  parentId: null,
                  status: 'PUBLISHED',
                  createdAt: { gte: homeBeijingWeekStart(now), lte: now },
                },
              ],
            },
            orderBy: [{ usefulCount: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
            take: 3,
          })
        : [];
      const summaries = await questionSummaries(
        tx,
        this.community,
        undefined,
        questions,
        visible ? { visible, count: 'published' } : undefined,
      );
      return {
        nextEvent: event
          ? {
              id: event.id,
              slug: event.slug,
              name: resolveText(event.name, lang, locales).value,
              startAt: event.startAt.toISOString(),
              registrationClosesAt: event.registrationClosesAt?.toISOString() ?? null,
              href: prefix + '/events/' + event.slug,
            }
          : null,
        recommendedLesson,
        hotQuestions: questions.map((q) => ({
          id: q.id,
          title: q.title ?? contentExcerpt(q.body, 80),
          excerpt: contentExcerpt(q.body),
          usefulCount: q.usefulCount,
          answerCount: summaries.get(q.id)?.answers ?? 0,
          topAnswer: summaries.get(q.id)?.topAnswer ?? null,
          webHref: prefix + '/community/questions/' + q.id,
          learnHref: '/learn/community/q/' + q.id,
        })),
      };
    });
  }
}
