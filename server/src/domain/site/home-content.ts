import { Injectable } from '@nestjs/common';
import { resolveText } from '../../common/i18n';
import { Db } from '../../infra/prisma';
import { Env } from '../../config/env';
import { ContentPresentation } from '../content/presentation';
import { publishedCourse } from '../courses/courses';
import { curriculumAccess, lessonReady } from '../courses/curriculum-access';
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
  read(lang: string, now = new Date()): Promise<HomeContentDoorsDto> {
    return this.db.client.$transaction(async (tx) => {
      const [flags, locales, event] = await Promise.all([
        tx.featureFlag.findMany(),
        tx.locale.findMany(),
        tx.event.findFirst({
          where: { status: 'PUBLISHED', deletedAt: null, startAt: { gte: now } },
          orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
        }),
      ]);
      const enabled = (key: string) => flags.some((f) => f.key === key && f.enabled),
        prefix = '/' + lang.toLowerCase();
      let recommendedLesson: HomeRecommendedLessonDto | null = null;
      if (enabled('learning')) {
        const courses = await tx.course.findMany({
          where: { ...publishedCourse(), learnAccess: 'FREE' },
        });
        const lessons = await tx.lesson.findMany({
          where: { courseId: { in: courses.map((c) => c.id) }, deletedAt: null },
          orderBy: [{ sort: 'asc' }, { id: 'asc' }],
          take: 50,
        });
        const day = Math.floor((+now + 8 * 3600000) / 86400000),
          courseById = new Map(courses.map((c) => [c.id, c]));
        for (let offset = 0; offset < lessons.length; offset++) {
          const l = lessons[(day + offset) % lessons.length],
            c = courseById.get(l.courseId)!;
          if (
            !(await lessonReady(tx, l, this.env.get('VOD_PROVIDER'))) ||
            (await curriculumAccess(tx, c, undefined, l)) !== 'OK'
          )
            continue;
          recommendedLesson = {
            id: l.id,
            title: resolveText(l.title, lang, locales).value,
            courseSlug: c.slug,
            courseTitle: resolveText(c.title, lang, locales).value,
            cover: await this.presentation.image(c.coverFileId, lang, locales, tx),
            durationSec:
              l.durationSec ?? (l.video as { durationSec?: number })?.durationSec ?? null,
            learnHref: '/learn/lessons/' + l.id,
          };
          break;
        }
      }
      const questions = enabled('community')
        ? await tx.communityPost.findMany({
            where: {
              AND: [
                await this.community.postWhere(tx),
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
      const summaries = await questionSummaries(tx, this.community, undefined, questions);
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
