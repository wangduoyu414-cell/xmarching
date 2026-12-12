#!/usr/bin/env node
/**
 * E4-S. SELECT published courses, public cover files, nondeleted lessons and
 * their own lesson_timelines. Lesson has no publication state of its own.
 * Course.level represents audience. Instructor identity, rights and actual
 * media playback must also be checked by the editor using the original files.
 */
import { isMain, jsonField, oneLine, runCheck, textField } from './read-only-check.mjs';

export const LIMITS = Object.freeze({
  courses: 3,
  videos: 5,
  timelines: 1,
  minSeconds: 60,
  maxSeconds: 180,
  shortSeconds: 30,
  durationTolerance: 0.1,
});

function hasGuidance(value) {
  const data = jsonField(value);
  return Array.isArray(data) && data.some((item) => Boolean(textField(item)));
}

export function assessContent(rows, provider = 'MOCK', limits = LIMITS) {
  const courses = new Map();
  for (const row of rows) {
    if (!courses.has(row.courseId)) {
      const issues = [];
      if (!row.coverId) issues.push('缺少就绪的公开封面');
      if (!textField(row.summary)) issues.push('缺少简介');
      if (!textField(row.level)) issues.push('缺少适学级别');
      courses.set(row.courseId, {
        id: row.courseId,
        title: textField(row.courseTitle),
        published: 0,
        ready: 0,
        qualified: 0,
        timelines: 0,
        issues,
        anomalies: [],
        videos: new Set(),
      });
    }
    const course = courses.get(row.courseId);
    if (!row.lessonId) continue;
    course.published++;
    if (row.kind === 'AVATAR_3D' || row.kind === 'DRILL_3D') {
      if (row.timelineId && Number(row.timelineDuration) > 0 && row.hasTimelineData)
        course.timelines++;
      continue;
    }
    if (row.kind !== 'VIDEO' && row.kind !== 'LIVE_REPLAY') continue;
    const video = jsonField(row.video);
    const lessonSec = Number(row.lessonDuration);
    const videoSec = Number(video?.durationSec);
    const ready =
      video?.status === 'READY' &&
      video.provider === provider &&
      typeof video.videoId === 'string' &&
      Boolean(video.videoId.trim());
    if (ready) course.ready++;
    const reasons = [];
    if (!ready) reasons.push('视频未就绪或点播服务不匹配');
    const durationValid =
      Number.isFinite(lessonSec) && lessonSec > 0 && Number.isFinite(videoSec) && videoSec > 0;
    if (!durationValid) reasons.push('缺少有效时长');
    if (
      (lessonSec > 0 && lessonSec < limits.shortSeconds) ||
      (videoSec > 0 && videoSec < limits.shortSeconds)
    )
      reasons.push('少于 ' + limits.shortSeconds + ' 秒');
    if (durationValid && lessonSec !== videoSec)
      reasons.push(
        Math.abs(lessonSec - videoSec) / videoSec > limits.durationTolerance
          ? '时长相差超过 ' + limits.durationTolerance * 100 + '%'
          : '课时与视频时长不一致',
      );
    if (row.kind === 'VIDEO') {
      if (durationValid && (videoSec < limits.minSeconds || videoSec > limits.maxSeconds))
        reasons.push('不在 ' + limits.minSeconds + '–' + limits.maxSeconds + ' 秒范围内');
      if (!hasGuidance(row.tips)) reasons.push('缺少要领');
      if (!hasGuidance(row.mistakes)) reasons.push('缺少常见错误');
      if (ready && course.videos.has(video.videoId)) reasons.push('同门课重复视频');
      if (!reasons.length) {
        course.videos.add(video.videoId);
        course.qualified++;
      }
    }
    if (reasons.length)
      course.anomalies.push({
        id: row.lessonId,
        title: textField(row.lessonTitle),
        lessonSec,
        videoSec,
        reasons,
      });
  }
  const reports = [];
  for (const { videos, ...course } of courses.values()) {
    if (course.qualified < limits.videos)
      course.issues.push('达标视频不足 ' + limits.videos + ' 节');
    if (course.timelines < limits.timelines)
      course.issues.push('已发布的 3D 示意不足 ' + limits.timelines + ' 节');
    if (course.anomalies.length) course.issues.push('存在未就绪或不合格的视频');
    reports.push({ ...course, passed: course.issues.length === 0 });
  }
  const qualified = reports.filter((c) => c.passed).length;
  return { reports, qualified, passed: qualified >= limits.courses };
}

export async function checkContentReadiness(
  select,
  log = console.log,
  provider = process.env.VOD_PROVIDER || 'MOCK',
) {
  const rows = await select`
    SELECT c.id AS courseId,c.title AS courseTitle,c.summary,c.level,f.id AS coverId,
      l.id AS lessonId,l.kind,l.title AS lessonTitle,l.duration_sec AS lessonDuration,l.video,l.tips,l.mistakes,
      tl.id AS timelineId,tl.duration_sec AS timelineDuration,
      CASE WHEN tl.data IS NOT NULL AND JSON_TYPE(tl.data)='OBJECT' THEN 1 ELSE 0 END AS hasTimelineData
    FROM courses c
    LEFT JOIN files f ON f.id=c.cover_file_id AND f.status='READY' AND f.bucket='PUBLIC'
    LEFT JOIN lessons l ON l.course_id=c.id AND l.deleted_at IS NULL
    LEFT JOIN lesson_timelines tl ON tl.id=l.timeline_id AND tl.lesson_id=l.id AND tl.status='PUBLISHED'
    WHERE c.status='PUBLISHED' AND c.deleted_at IS NULL AND c.published_at<=UTC_TIMESTAMP(3)
    ORDER BY c.id,l.sort,l.id`;
  const result = assessContent(rows, provider);
  for (const c of result.reports) {
    log(
      [
        oneLine(c.id),
        oneLine(c.title),
        '已发布 ' + c.published + ' 节',
        '视频就绪 ' + c.ready + ' 节',
        '达标教学视频 ' + c.qualified + ' 节',
        '3D ' + c.timelines + ' 节',
        c.passed ? '达标' : c.issues.join('，'),
      ].join(' · '),
    );
    for (const a of c.anomalies) {
      log(
        [
          '  ' + oneLine(a.id),
          oneLine(a.title),
          '课时 ' + (a.lessonSec || '—') + ' 秒',
          '视频 ' + (a.videoSec || '—') + ' 秒',
          a.reasons.join('，'),
        ].join(' · '),
      );
    }
  }
  log(
    '共 ' +
      result.reports.length +
      ' 门已发布课程，达标 ' +
      result.qualified +
      ' 门，要求至少 ' +
      LIMITS.courses +
      ' 门。真人出镜、授权和实际播放仍需人工核验。',
  );
  return result.passed ? 0 : 1;
}

if (isMain(import.meta.url)) process.exitCode = await runCheck(checkContentReadiness);
