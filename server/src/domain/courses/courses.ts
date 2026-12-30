import { answeredPublishedQuestions, hasQuestions, lessonSeconds } from './lesson-interactions';
import { CatalogMetadata, courseCatalogReady } from './catalog-readiness';
import { beijingDay } from './checkin-rules';
import { CheckIns } from './checkins';
import {
  courseLearning,
  curriculumAccess,
  learningVisibility,
  lessonReady,
  publishedCourse,
  readyLessonIds,
  recordSkillProgress,
} from './curriculum-access';
import { lockConfiguration } from '../site/configuration';
import { PLAY_KEY, PLAY_TTL_SEC, playbackState } from './playback-state';
import { analyticsEnabled, recordActivity } from '../ecosystem/activity-facts';
import { lockAccount } from '../auth/account-state';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { RedisStore } from '../../infra/redis';
import { Env } from '../../config/env';
import { canWrite } from '../../config/intake';
import { Course, Lesson, Locale, Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { HttpRequest } from '../../common/http';
import { requestLocale, resolveText } from '../../common/i18n';
import { RateLimit } from '../../common/redis-tools';
import { ContentPresentation, availableLocales, localizedInfo } from '../content/presentation';
import { StoredVideo } from '../review/review.dto';
import { COURSE_LEVELS, CourseQueryDto, LessonProgressInputDto } from './course.dto';

/** One live playback per account: a new play credential replaces the previous device's. */
const COMPLETE_RATIO = 0.9;

export { publishedCourse } from './curriculum-access';

/**
 * 在线学习：课程按“方向 × 级别”组织（行进、旗舞、打击乐、编导 × 初/中/高级）。
 * 观看需要登录，这样水印才能对应到账号；会员课程另需有效会员。
 * 防下载靠服务端短时签名与（可选）阿里云私有加密，录屏无法在网页上完全阻止，靠可追溯的动态水印威慑。
 */
@Injectable()
export class Courses {
  constructor(
    private readonly checkIns: CheckIns,
    private readonly db: Db,
    private readonly presentation: ContentPresentation,
    private readonly providers: Providers,
    private readonly redis: RedisStore,
    private readonly rate: RateLimit,
    private readonly env: Env,
  ) {}
  private ready(lesson: Lesson, tx: Prisma.TransactionClient = this.db.client) {
    return lessonReady(tx, lesson, this.env.get('VOD_PROVIDER'));
  }
  private async tracks(lang: string, locales: Locale[]) {
    const rows = await this.db.client.expertSpecialty.findMany({
      where: { enabled: true, track: true },
      orderBy: [{ sort: 'asc' }, { code: 'asc' }],
    });
    return rows.map((r) => ({ code: r.code, name: resolveText(r.name, lang, locales).value }));
  }
  private async card(
    row: Course,
    lang: string,
    locales: Locale[],
    catalog?: ReadonlyMap<string, CatalogMetadata>,
    directory?: { lessons: Lesson[]; readyIds: ReadonlySet<string> },
  ) {
    const [track, teacher, lessons, cover] = await Promise.all([
      this.db.client.expertSpecialty.findUnique({ where: { code: row.track } }),
      row.teacherId
        ? this.db.client.expert.findFirst({
            where: { id: row.teacherId, deletedAt: null, status: 'PUBLISHED' },
          })
        : null,
      directory?.lessons ??
        this.db.client.lesson.findMany({ where: { courseId: row.id, deletedAt: null } }),
      this.presentation.image(row.coverFileId, lang, locales),
    ]);
    const readyIds =
      directory?.readyIds ??
      (await readyLessonIds(this.db.client, lessons, this.env.get('VOD_PROVIDER')));
    const ready = lessons.filter((l) => readyIds.has(l.id));
    return {
      id: row.id,
      slug: row.slug,
      track: { code: row.track, name: resolveText(track?.name, lang, locales).value || row.track },
      level: row.level,
      title: resolveText(row.title, lang, locales).value,
      summary: resolveText(row.summary, lang, locales).value,
      cover,
      teacher: teacher
        ? {
            id: teacher.id,
            name: resolveText(teacher.name, lang, locales).value,
            title: resolveText(teacher.title, lang, locales).value,
            photo: await this.presentation.image(teacher.photoFileId, lang, locales),
          }
        : null,
      access: row.access,
      ...(row.learnAccess ? { learning: await courseLearning(this.db.client, row) } : {}),
      ...(catalog
        ? {
            catalogReady: courseCatalogReady(
              row,
              lessons,
              catalog.get(row.id),
              this.env.get('VOD_PROVIDER'),
            ),
          }
        : {}),
      lessonCount: ready.length,
      durationSec: ready.reduce((n, l) => n + (lessonSeconds(l) ?? 0), 0),
      ...localizedInfo(row.title, lang, locales),
    };
  }
  async catalog(lang: string) {
    const locales = await this.db.client.locale.findMany();
    const [tracks, rows] = await Promise.all([
      this.tracks(lang, locales),
      this.db.client.course.findMany({
        where: { ...publishedCourse(), ...(await learningVisibility(this.db.client)) },
        orderBy: [{ sort: 'asc' }, { publishedAt: 'desc' }, { id: 'asc' }],
      }),
    ]);
    // Fetch only aggregate readiness metadata. No timeline JSON or video IDs
    // are added to the catalog response, including for members-only content.
    const metadata = rows.length
      ? await this.db.client.$queryRaw<CatalogMetadata[]>`
      SELECT c.id AS courseId, f.id AS coverId, COUNT(tl.id) AS timelineCount
      FROM courses c
      LEFT JOIN files f ON f.id=c.cover_file_id AND f.status='READY' AND f.bucket='PUBLIC'
      LEFT JOIN lessons l ON l.course_id=c.id AND l.deleted_at IS NULL AND l.kind IN ('AVATAR_3D','DRILL_3D')
      LEFT JOIN lesson_timelines tl ON tl.id=l.timeline_id AND tl.lesson_id=l.id AND tl.status='PUBLISHED'
        AND tl.duration_sec > 0 AND JSON_TYPE(tl.data)='OBJECT'
      WHERE c.id IN (${Prisma.join(rows.map((row) => row.id))})
      GROUP BY c.id, f.id`
      : [];
    const catalog = new Map(metadata.map((facts) => [facts.courseId, facts]));
    return {
      tracks,
      levels: [...COURSE_LEVELS],
      courses: await Promise.all(rows.map((r) => this.card(r, lang, locales, catalog))),
    };
  }
  async list(q: CourseQueryDto, lang: string) {
    const where: Prisma.CourseWhereInput = {
      ...publishedCourse(),
      ...(await learningVisibility(this.db.client)),
      track: q.track,
      level: q.level as Prisma.CourseWhereInput['level'],
      teacherId: q.teacherId,
    };
    const [rows, total, locales] = await Promise.all([
      this.db.client.course.findMany({
        where,
        orderBy: [{ sort: 'asc' }, { publishedAt: 'desc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.course.count({ where }),
      this.db.client.locale.findMany(),
    ]);
    return {
      items: await Promise.all(rows.map((r) => this.card(r, lang, locales))),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  private accessState(
    course: Course,
    userId?: string,
    tx: Prisma.TransactionClient = this.db.client,
  ) {
    return curriculumAccess(tx, course, userId);
  }
  async detail(slug: string, lang: string, userId?: string, preview = false) {
    const row = await this.db.client.course.findFirst({
      where: preview
        ? { id: slug, deletedAt: null }
        : { slug, ...publishedCourse(), ...(await learningVisibility(this.db.client)) },
    });
    if (!row) throw new BizException('NOT_FOUND');
    const [locales, lessons, progress] = await Promise.all([
      this.db.client.locale.findMany(),
      this.db.client.lesson.findMany({
        where: { courseId: row.id, deletedAt: null },
        orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      userId ? this.db.client.lessonProgress.findMany({ where: { userId, courseId: row.id } }) : [],
    ]);
    const readyIds = await readyLessonIds(this.db.client, lessons, this.env.get('VOD_PROVIDER'));
    const byLesson = new Map(progress.map((p) => [p.lessonId, p]));
    return {
      ...(await this.card(row, lang, locales, undefined, { lessons, readyIds })),
      description: resolveText(row.description, lang, locales).value,
      lessons: await Promise.all(
        lessons.map(async (l) => {
          const mine = byLesson.get(l.id);
          return {
            id: l.id,
            title: resolveText(l.title, lang, locales).value,
            summary: resolveText(l.summary, lang, locales).value,
            durationSec: lessonSeconds(l),
            ...(row.learnAccess
              ? {
                  kind: l.kind,
                  stageId: l.stageId,
                  timelineId: l.timelineId,
                  accessAllowed: (await curriculumAccess(this.db.client, row, userId, l)) === 'OK',
                }
              : {}),
            freePreview: l.freePreview,
            ready: readyIds.has(l.id),
            positionSec: mine?.positionSec ?? null,
            completed: mine?.completed ?? false,
          };
        }),
      ),
      accessState: await this.accessState(row, userId),
      availableLocales: availableLocales(row.title),
    };
  }
  private watermark(user: {
    id: string;
    nickname: string;
    phone: string | null;
    email: string | null;
  }) {
    const contact = user.phone
      ? '*' + user.phone.slice(-4)
      : user.email
        ? user.email.replace(/^(.{2}).*(@.*)$/, '$1***$2')
        : user.id.slice(-6);
    return `${user.nickname} ${contact}`;
  }
  private async authorizedLesson(
    lessonId: string,
    userId?: string,
    tx: Prisma.TransactionClient = this.db.client,
  ) {
    const lesson = await tx.lesson.findFirst({
      where: { id: lessonId, deletedAt: null },
    });
    if (!lesson) throw new BizException('NOT_FOUND');
    const course = await tx.course.findFirst({
      where: { id: lesson.courseId, ...publishedCourse() },
    });
    if (!course || !(await this.ready(lesson, tx))) throw new BizException('NOT_FOUND');
    const state = await curriculumAccess(tx, course, userId, lesson);
    if (state !== 'OK')
      throw new BizException(
        state === 'LOGIN_REQUIRED'
          ? 'UNAUTHENTICATED'
          : state === 'MEMBERSHIP_REQUIRED'
            ? 'MEMBERSHIP_REQUIRED'
            : state === 'FEATURE_DISABLED'
              ? 'FEATURE_DISABLED'
              : 'FORBIDDEN',
        undefined,
        { reason: state },
      );
    return { lesson, course };
  }
  async play(lessonId: string, req: HttpRequest) {
    const userId = req.principal?.typ === 'user' ? req.principal.id : undefined;
    await this.rate.check('course-play:' + (userId ?? req.ip), 30, 60000);
    const { lesson, course } = await this.authorizedLesson(lessonId, userId);
    const user = userId
      ? await this.db.client.user.findUniqueOrThrow({ where: { id: userId } })
      : null;
    const video = lesson.video as unknown as StoredVideo,
      ttl = 1800,
      playToken = ulid();
    const isVideo = ['VIDEO', 'LIVE_REPLAY'].includes(lesson.kind);
    const progressTracked = !!userId && canWrite(this.env, userId);
    const encrypted =
      isVideo &&
      this.env.get('VOD_COURSE_ENCRYPTION') === 'ALIYUN_PRIVATE' &&
      !!this.providers.vod.playAuth;
    const credential = !isVideo
      ? { expiresAt: new Date(Date.now() + ttl * 1000) }
      : encrypted
        ? await this.providers.vod.playAuth!(video.videoId, ttl)
        : await this.providers.vod.signPlayUrl(video.videoId, ttl);
    await this.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        if (userId)
          await lockAccount(tx, userId, { active: true, sessionId: req.principal!.sessionId });
        const fresh = await this.authorizedLesson(lessonId, userId, tx);
        if (
          fresh.course.id !== course.id ||
          fresh.lesson.version !== lesson.version ||
          JSON.stringify(fresh.lesson.video) !== JSON.stringify(lesson.video)
        )
          throw new BizException('VERSION_CONFLICT');
        if (userId && progressTracked && (await analyticsEnabled(tx)))
          await recordActivity(tx, {
            type: 'lesson_started',
            userId,
            targetType: 'LESSON',
            targetId: lessonId,
            context: { courseId: course.id },
            dedupeKey: 'play:' + playToken,
          });
        if (userId)
          await this.redis.client.set(
            PLAY_KEY(userId),
            JSON.stringify({ token: playToken, lessonId, issuedAt: new Date().toISOString() }),
            'EX',
            PLAY_TTL_SEC,
          );
      },
      { maxWait: 10000, timeout: 30000 },
    );
    const progress = userId
      ? await this.db.client.lessonProgress.findUnique({
          where: { userId_lessonId: { userId, lessonId: lesson.id } },
        })
      : null;
    let cover = null;
    if (isVideo && lesson.coverFileId) {
      const locales = await this.db.client.locale.findMany();
      const lang = requestLocale(
        locales,
        typeof req.query.lang === 'string' ? req.query.lang : undefined,
        req.get('accept-language'),
      );
      cover = await this.presentation.image(lesson.coverFileId, lang, locales);
    }
    return {
      cover,
      mode: !isVideo ? 'TIMELINE' : encrypted ? 'ALIYUN_PLAYAUTH' : 'HLS',
      hlsUrl: 'hlsUrl' in credential ? credential.hlsUrl : null,
      videoId: encrypted ? video.videoId : null,
      playAuth: 'playAuth' in credential ? credential.playAuth : null,
      expiresAt: credential.expiresAt,
      playToken,
      watermark: user ? this.watermark(user) : 'XMARCHING',
      progressTracked,
      resumeAt: progress && !progress.completed ? progress.positionSec : 0,
    };
  }
  async currentPlayback(
    lessonId: string,
    userId: string,
    token?: string,
    tx: Prisma.TransactionClient = this.db.client,
  ) {
    const state = playbackState(await this.redis.client.get(PLAY_KEY(userId)));
    if (!state || state.lessonId !== lessonId || (token !== undefined && state.token !== token))
      throw new BizException('PLAYBACK_TAKEN_OVER');
    const { lesson, course } = await this.authorizedLesson(lessonId, userId, tx);
    return { state, lesson, course };
  }
  async progress(lessonId: string, input: LessonProgressInputDto, req: HttpRequest) {
    const userId = req.principal!.id;
    await this.rate.check('course-progress:' + userId, 120, 60000);
    return this.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        await lockAccount(tx, userId, { active: true, sessionId: req.principal!.sessionId });
        const { lesson } = await this.currentPlayback(lessonId, userId, input.playToken, tx);
        const stored = lessonSeconds(lesson);
        const duration = stored ?? input.durationSec ?? null;
        const position = duration ? Math.min(input.positionSec, duration) : input.positionSec;
        let done = !!duration && position >= duration * COMPLETE_RATIO;
        let passedTimelineVersion: number | null = null;
        let requiresQuiz = false;
        if (lesson.timelineId) {
          // The published revision remains authoritative even while the workshop holds a newer draft.
          const published = await tx.lessonTimeline.findFirst({
            where: { id: lesson.timelineId, lessonId, status: 'PUBLISHED' },
            select: { version: true, cues: true },
          });
          requiresQuiz = !!published && hasQuestions(published);
          done = done && !!published && answeredPublishedQuestions(published, input);
          passedTimelineVersion = published?.version ?? null;
        }
        const key = { userId_lessonId: { userId, lessonId: lesson.id } };
        const old = await tx.lessonProgress.findUnique({ where: key });
        const evidence = done && stored ? { passedAt: new Date(), passedTimelineVersion } : {};
        const saved = await tx.lessonProgress.upsert({
          where: key,
          create: {
            userId,
            lessonId: lesson.id,
            courseId: lesson.courseId,
            positionSec: position,
            durationSec: duration,
            completed: done,
            ...evidence,
          },
          update: {
            positionSec: position,
            durationSec: duration,
            completed: done || !!old?.completed,
            ...evidence,
          },
        });
        if (saved.completed && !old?.completed && stored && (await analyticsEnabled(tx)))
          await recordActivity(tx, {
            type: 'lesson_completed',
            userId,
            targetType: 'LESSON',
            targetId: lessonId,
            context: { courseId: lesson.courseId },
            dedupeKey: 'completed:' + userId + ':' + lessonId,
          });
        if (!old || (saved.completed && !old.completed))
          await recordSkillProgress(tx, lesson, userId);
        if (
          done &&
          stored &&
          (!old?.passedAt ||
            old.passedTimelineVersion !== passedTimelineVersion ||
            beijingDay(old.passedAt) !== beijingDay() ||
            position > old.positionSec)
        )
          await this.checkIns.onLessonCompleted(tx, lesson, saved);
        return { positionSec: saved.positionSec, completed: requiresQuiz ? done : saved.completed };
      },
      { maxWait: 10000, timeout: 30000 },
    );
  }
  async mine(userId: string, lang: string) {
    const rows = await this.db.client.lessonProgress.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 500,
    });
    const courseIds = [...new Set(rows.map((r) => r.courseId))].slice(0, 50);
    const [courses, lessons, locales] = await Promise.all([
      this.db.client.course.findMany({
        where: {
          id: { in: courseIds },
          ...publishedCourse(),
          ...(await learningVisibility(this.db.client)),
        },
      }),
      this.db.client.lesson.findMany({
        where: { id: { in: rows.map((r) => r.lessonId) } },
      }),
      this.db.client.locale.findMany(),
    ]);
    const result = [];
    for (const id of courseIds) {
      const course = courses.find((c) => c.id === id);
      if (!course) continue;
      const mine = rows.filter((r) => r.courseId === id),
        last = mine[0],
        lesson = lessons.find((l) => l.id === last.lessonId);
      result.push({
        course: await this.card(course, lang, locales),
        completedLessons: mine.filter((r) => r.completed).length,
        lastLessonId: lesson && !lesson.deletedAt ? lesson.id : null,
        lastLessonTitle: lesson ? resolveText(lesson.title, lang, locales).value : '',
        lastPositionSec: last.positionSec,
        lastWatchedAt: last.updatedAt,
      });
    }
    return result;
  }
}
