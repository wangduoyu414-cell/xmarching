import { resultPublication } from '../registrations/publication';
import { sha256 } from '../../common/crypto';
import { resolveText } from '../../common/i18n';
import { BizException } from '../../common/errors/biz.exception';
import { GraphAccess, GraphTx } from './graph-access';
import { EcosystemPolicies, policyMinor } from './policies';
import { participationView, contentPackEvent } from './content-pack-sources';
import { opportunityResumeItems } from './opportunity-rules';
import { MyResumeDto, ResumeEntryDto, RESUME_VISIBILITY } from './resume.dto';

export function resumeScope(visibility: string, maximum: string) {
  return (
    RESUME_VISIBILITY[
      Math.min(
        RESUME_VISIBILITY.indexOf(visibility as (typeof RESUME_VISIBILITY)[number]),
        RESUME_VISIBILITY.indexOf(maximum as (typeof RESUME_VISIBILITY)[number]),
      )
    ] ?? 'PRIVATE'
  );
}
/** Every entry is reconstructed from its current source; uploads and self-declared facts are not credentials. */
export async function resumeSources(
  tx: GraphTx,
  userId: string,
  graph: GraphAccess,
  policies: EcosystemPolicies,
  lang = 'zh-CN',
): Promise<MyResumeDto> {
  const user = await tx.user.findFirst({ where: { id: userId, status: 'ACTIVE' } });
  if (!user) throw new BizException('NOT_FOUND');
  const person = await tx.person.findFirst({
      where: { userId, deletedAt: null, mergedIntoId: null },
    }),
    locales = await tx.locale.findMany(),
    text = (value: unknown) => resolveText(value, lang, locales).value;
  const configured =
    (await policies.forDomain(tx, 'resume.visibility', userId)).value.choice ?? 'PRIVATE';
  const maxVisibility = policyMinor(user) ? resumeScope(configured, 'TEAM') : configured;
  const items: ResumeEntryDto[] = [];
  const add = (
    kind: string,
    id: string,
    title: string,
    year: number,
    subjectId: string,
    path: string,
    label: string,
    visibility = 'PRIVATE',
    extra: Partial<ResumeEntryDto> = {},
  ) =>
    items.push({
      key: kind + ':' + id,
      id,
      kind,
      title: title.slice(0, 200),
      year,
      subjectId,
      visibility,
      version: 0,
      source: { type: kind, id, label, path },
      ...extra,
    });
  const memberships = await tx.teamMember.findMany({
    where: { status: 'CONFIRMED', OR: [{ userId }, ...(person ? [{ personId: person.id }] : [])] },
  });
  const teams = await tx.team.findMany({
    where: {
      id: { in: memberships.map((m) => m.teamId) },
      deletedAt: null,
      mergedIntoId: null,
      status: 'PUBLISHED',
    },
  });
  const lastShows = await tx.show.findMany({
    where: {
      id: { in: memberships.flatMap((m) => (m.lastShowId ? [m.lastShowId] : [])) },
      status: 'PUBLISHED',
    },
  });
  for (const m of memberships) {
    const lastShow = lastShows.find((show) => show.id === m.lastShowId && show.teamId === m.teamId);
    const team = teams.find((t) => t.id === m.teamId);
    if (team)
      add(
        m.graduatedAt ? 'ALUMNI' : 'TEAM_MEMBER',
        m.id,
        text(team.name),
        m.fromYear ?? m.createdAt.getUTCFullYear(),
        team.id,
        '/teams/' + team.slug,
        m.graduatedAt
          ? '毕业记录' + (lastShow ? ' · 最后一场：' + text(lastShow.title) : '')
          : '经确认的乐团成员',
        m.graduatedAt ? 'PRIVATE' : 'PUBLIC',
        { role: m.role, ...(m.toYear != null ? { toYear: m.toYear } : {}) },
      );
  }
  if (person) {
    const credits = await tx.credit.findMany({
      where: { subjectType: 'PERSON', subjectId: person.id, status: 'CONFIRMED' },
    });
    const shows = await tx.show.findMany({
      where: {
        id: { in: credits.map((c) => c.showId) },
        status: 'PUBLISHED',
        deletedAt: null,
        mergedIntoId: null,
      },
    });
    const seasons = await tx.season.findMany({
      where: { id: { in: shows.map((s) => s.seasonId) }, status: 'PUBLISHED', deletedAt: null },
    });
    const showTeams = await tx.team.findMany({
      where: {
        id: { in: shows.map((s) => s.teamId) },
        status: 'PUBLISHED',
        deletedAt: null,
        mergedIntoId: null,
      },
    });
    const validShows = shows.filter(
      (s) => seasons.some((y) => y.id === s.seasonId) && showTeams.some((t) => t.id === s.teamId),
    );
    for (const c of credits) {
      const show = validShows.find((s) => s.id === c.showId);
      if (show)
        add(
          'CREDIT',
          c.id,
          text(show.title),
          seasons.find((s) => s.id === show.seasonId)!.year,
          show.id,
          '/shows/' + show.id,
          '双方确认署名',
          'PUBLIC',
          { role: c.role },
        );
    }
    const results = await tx.eventResult.findMany({
      where: { showId: { in: validShows.map((s) => s.id) }, published: true },
    });
    const publication = await resultPublication(
      tx,
      results.map((r) => r.eventId),
    );
    for (const r of results) {
      if (publication(r.eventId, r.teamId) !== null) continue;
      const event = await contentPackEvent(tx, r.eventId);
      if (event) {
        add(
          'RESULT',
          r.id,
          text(event.event.name) + ' · ' + r.place + ' · ' + r.totalScore.toString(),
          event.season.year,
          event.event.id,
          '/events/' + event.event.slug + '#results',
          '已发布成绩及个人确认署名',
        );
        items[items.length - 1].source.revision = r.updatedAt.toISOString();
      }
    }
    const links = await tx.mentorship.findMany({
      where: {
        status: 'CONFIRMED',
        OR: [{ mentorPersonId: person.id }, { menteePersonId: person.id }],
      },
    });
    for (const link of links) {
      const other = await tx.person.findUnique({
        where: {
          id: link.mentorPersonId === person.id ? link.menteePersonId : link.mentorPersonId,
        },
      });
      if (other && (await graph.personPublic(tx, other)))
        add(
          'MENTORSHIP',
          link.id,
          text(other.names) || other.displayName,
          link.sinceYear ?? link.createdAt.getUTCFullYear(),
          other.id,
          '/people/' + other.slug,
          '双方确认师承',
          'PUBLIC',
          { role: link.mentorPersonId === person.id ? 'MENTOR' : 'MENTEE' },
        );
    }
  }
  if ((await tx.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled) {
    const progress = await tx.lessonProgress.findMany({ where: { userId, completed: true } }),
      courses = await tx.course.findMany({
        where: {
          OR: [
            { id: { in: progress.map((p) => p.courseId) } },
            ...(person?.expertId ? [{ teacherId: person.expertId }] : []),
          ],
          status: 'PUBLISHED',
          deletedAt: null,
          publishedAt: { lte: new Date() },
        },
      });
    const lessons = await tx.lesson.findMany({
      where: { courseId: { in: courses.map((c) => c.id) }, deletedAt: null },
      select: { id: true, courseId: true },
    });
    for (const c of courses) {
      const required = lessons.filter((l) => l.courseId === c.id),
        done = progress.filter((p) => p.courseId === c.id);
      if (required.length && required.every((l) => done.some((p) => p.lessonId === l.id)))
        add(
          'COURSE',
          c.id,
          text(c.title),
          Math.max(...done.map((p) => p.updatedAt.getUTCFullYear())),
          c.id,
          '/learn/courses/' + c.slug,
          '当前全部课时已完成',
        );
      if (
        person?.expertId &&
        c.teacherId === person.expertId &&
        (await tx.expert.count({
          where: { id: person.expertId, status: 'PUBLISHED', deletedAt: null },
        }))
      )
        add(
          'TEACHING',
          c.id,
          text(c.title),
          c.createdAt.getUTCFullYear(),
          c.id,
          '/learn/courses/' + c.slug,
          '已发布课程的授课教师',
        );
    }
  }
  const verifications = await tx.verification.findMany({
    where: {
      status: 'APPROVED',
      AND: [
        { OR: [{ validTo: null }, { validTo: { gt: new Date() } }] },
        {
          OR: [
            { subjectType: 'USER', subjectId: userId },
            ...(person ? [{ subjectType: 'PERSON', subjectId: person.id }] : []),
          ],
        },
      ],
    },
  });
  for (const v of verifications)
    add(
      'VERIFICATION',
      v.id,
      v.type,
      (v.reviewedAt ?? v.createdAt).getUTCFullYear(),
      v.id,
      person ? '/people/' + person.slug : '/learn/me',
      '平台审核通过的有效认证',
    );
  if ((await tx.featureFlag.findUnique({ where: { key: 'season' } }))?.enabled) {
    const cards = await tx.participationCard.findMany({ where: { userId } });
    for (const c of cards) {
      const item = await participationView(tx, c.id, userId, lang);
      if (item)
        add(
          'PARTICIPATION_CARD',
          c.id,
          item.eventName + ' · ' + item.showTitle,
          item.year,
          c.eventId,
          '/shows/' + c.showId,
          '已确认署名与赛后参演卡',
          c.visibility,
          { version: c.version, role: item.role },
        );
    }
  }
  const opportunities = await opportunityResumeItems(tx, userId),
    applications = await tx.opportunityApplication.findMany({
      where: { id: { in: opportunities.map((o) => o.id) } },
    });
  for (const o of opportunities) {
    const a = applications.find((a) => a.id === o.id)!;
    add(
      o.kind,
      o.id,
      o.title,
      o.year,
      o.subjectId,
      '/opportunities/' + o.subjectId,
      '已录用且本人确认的机会',
      a.resumeVisibility,
      { version: a.version },
    );
  }
  const certificates = await tx.resumeCertificate.findMany({
    where: {
      userId,
      status: 'ACTIVE',
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
  });
  for (const c of certificates) {
    const source = items.find((i) => i.key === c.sourceKey);
    if (source && resumeSourceFingerprint(source) === c.sourceFingerprint)
      add(
        'CERTIFICATE',
        c.id,
        c.title,
        c.issuedAt.getUTCFullYear(),
        c.id,
        source.source.path,
        '联盟核验记录证明 · ' + source.source.label,
      );
  }
  const preferences = await tx.resumePrivacy.findMany({ where: { userId } });
  for (const item of items) {
    const pref = preferences.find((p) => p.itemKey === item.key);
    if (pref) {
      item.visibility = pref.visibility;
      item.version = pref.version;
    }
    item.visibility = resumeScope(item.visibility, maxVisibility);
  }
  return {
    displayName: person?.displayName ?? user.nickname ?? '学员',
    maxVisibility,
    items: items.sort((a, b) => b.year - a.year || a.key.localeCompare(b.key)),
  };
}
export function resumeFingerprint(displayName: string, items: ResumeEntryDto[]) {
  return sha256(JSON.stringify({ displayName, items }));
}
export function resumeSourceFingerprint(item: ResumeEntryDto) {
  const { key, year, subjectId, role, toYear } = item;
  return sha256(
    JSON.stringify({ key, year, subjectId, role, toYear, revision: item.source.revision }),
  );
}
export async function currentResumeExport(
  tx: GraphTx,
  id: string,
  graph: GraphAccess,
  policies: EcosystemPolicies,
) {
  const row = await tx.resumeExport.findUnique({ where: { id } });
  if (!row) return null;
  const code = await tx.verifyCode.findUnique({ where: { code: row.verifyCode } });
  if (!code || code.revokedAt) return null;
  if (!(await tx.user.count({ where: { id: row.userId, status: 'ACTIVE' } }))) return null;
  if (row.visibility === 'PUBLIC') {
    const person = await tx.person.findFirst({ where: { userId: row.userId } });
    if (!person || !(await graph.personPublic(tx, person))) return null;
  }
  const resume = await resumeSources(tx, row.userId, graph, policies, row.lang),
    keys = row.itemKeys as string[],
    items = keys.flatMap((key) => {
      const item = resume.items.find((i) => i.key === key);
      return item ? [item] : [];
    });
  if (
    items.length !== keys.length ||
    resumeFingerprint(resume.displayName, items) !== row.fingerprint
  )
    return null;
  return { row, resume, items };
}
