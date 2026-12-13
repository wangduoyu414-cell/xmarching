import { resultPublication } from '../registrations/publication';
import { BizException } from '../../common/errors/biz.exception';
import { requestLocale, resolveText } from '../../common/i18n';
import { GraphTx } from './graph-access';
import { AnnualReviewDto, YearbookEntryDto } from './graph.dto';

export function annualYear(value: string | number, now = new Date()) {
  const year = Number(value),
    current = Number(
      new Intl.DateTimeFormat('en', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
      }).format(now),
    );
  if (!/^\d{4}$/.test(String(value)) || !Number.isInteger(year) || year < 1900 || year > current)
    throw new BizException('VALIDATION_FAILED');
  return year;
}
export function annualRange(year: number) {
  return {
    gte: new Date(`${year}-01-01T00:00:00+08:00`),
    lt: new Date(`${year + 1}-01-01T00:00:00+08:00`),
  };
}
export function annualReady(year: number, now = new Date()) {
  return now >= new Date(`${year}-12-01T00:00:00+08:00`);
}
export const annualMetric = (key: string, value: number, zh: string, en: string, lang: string) => ({
  key,
  value,
  label: lang.startsWith('zh') ? zh : en,
});

/** Public sources are re-read for every public response; cached reviews cannot restore hidden data. */
export async function annualSources(tx: GraphTx, year: number, language = 'zh-CN') {
  const locales = await tx.locale.findMany(),
    lang = requestLocale(locales, undefined, language);
  const text = (value: unknown) => resolveText(value, lang, locales).value;
  const seasons = await tx.season.findMany({
    where: { deletedAt: null, status: 'PUBLISHED' },
  });
  const seasonIds = seasons.map((r) => r.id);
  const teams = await tx.team.findMany({
    where: { deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
    orderBy: { id: 'asc' },
  });
  const teamIds = teams.map((r) => r.id);
  const events = await tx.event.findMany({
    where: {
      seasonId: { in: seasonIds },
      startAt: annualRange(year),
      deletedAt: null,
      status: { in: ['PUBLISHED', 'ARCHIVED'] },
    },
    orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
  });

  const rows = await tx.eventResult.findMany({
    where: { eventId: { in: events.map((r) => r.id) }, teamId: { in: teamIds }, published: true },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
  });
  const publication = await resultPublication(
    tx,
    events.map((e) => e.id),
  );
  const results = rows.filter((r) => publication(r.eventId, r.teamId) === null);
  const shows = await tx.show.findMany({
    where: {
      OR: [
        {
          seasonId: {
            in: seasons.filter((season) => season.year === year).map((season) => season.id),
          },
        },
        { id: { in: results.flatMap((result) => (result.showId ? [result.showId] : [])) } },
      ],
      teamId: { in: teamIds },
      deletedAt: null,
      mergedIntoId: null,
      status: 'PUBLISHED',
    },
    orderBy: { id: 'asc' },
  });
  return {
    year,
    lang,
    text,
    teams,
    events,
    shows,
    results,
  };
}
export type AnnualSources = Awaited<ReturnType<typeof annualSources>>;
export type AnnualData = Pick<AnnualReviewDto, 'title' | 'metrics' | 'highlights'>;

export async function annualData(
  tx: GraphTx,
  type: string,
  id: string,
  year: number,
  sources: AnnualSources,
): Promise<AnnualData> {
  let name: string, personId: string | undefined;
  if (type === 'USER') {
    const user = await tx.user.findFirst({ where: { id, status: 'ACTIVE' } });
    if (!user) throw new BizException('NOT_FOUND');
    name = user.nickname;
    personId = (
      await tx.person.findFirst({ where: { userId: id, deletedAt: null, mergedIntoId: null } })
    )?.id;
  } else if (type === 'TEAM') {
    const team = await tx.team.findFirst({ where: { id, deletedAt: null, mergedIntoId: null } });
    if (!team) throw new BizException('NOT_FOUND');
    name = sources.text(team.name);
  } else if (type === 'PERSON') {
    const person = await tx.person.findFirst({
      where: { id, deletedAt: null, mergedIntoId: null },
    });
    if (
      !person ||
      (person.userId && !(await tx.user.count({ where: { id: person.userId, status: 'ACTIVE' } })))
    )
      throw new BizException('NOT_FOUND');
    name = person.displayName;
    personId = id;
  } else if (type === 'ORG') {
    const org = await tx.organization.findFirst({
      where: { id, deletedAt: null, mergedIntoId: null },
    });
    if (!org) throw new BizException('NOT_FOUND');
    name = sources.text(org.name);
  } else throw new BizException('VALIDATION_FAILED');
  const metric = (key: string, n: number, zh: string, en: string) =>
    annualMetric(key, n, zh, en, sources.lang);
  const credits =
    personId || type === 'ORG'
      ? await tx.credit.findMany({
          where: {
            subjectType: type === 'ORG' ? 'ORG' : 'PERSON',
            subjectId: personId ?? id,
            status: 'CONFIRMED',
            showId: { in: sources.shows.map((s) => s.id) },
          },
        })
      : [];
  const showIds = new Set(credits.map((c) => c.showId));
  const shows = sources.shows.filter((s) =>
    type === 'TEAM' ? s.teamId === id : showIds.has(s.id),
  );
  const results = sources.results.filter((r) =>
    type === 'TEAM' ? r.teamId === id : !!r.showId && showIds.has(r.showId),
  );
  const metrics = [
    metric('shows', shows.length, '公开节目', 'Published shows'),
    metric('events', new Set(results.map((r) => r.eventId)).size, '参演赛事', 'Events'),
    metric(
      'awards',
      results.filter((r) => !!r.award || !!sources.text(r.awardLabel)).length,
      '获奖记录',
      'Awards',
    ),
  ];
  if (type !== 'TEAM')
    metrics.push(metric('credits', credits.length, '已确认署名', 'Confirmed credits'));
  if (type === 'USER') {
    const facts = await tx.activityEvent.groupBy({
      by: ['type'],
      where: { userId: id, origin: 'SERVER', at: annualRange(year) },
      _count: { _all: true },
    });
    for (const [key, zh, en] of [
      ['checkin', '练习打卡', 'Practice check-ins'],
      ['lesson_completed', '完成课时', 'Lessons completed'],
      ['homework_submitted', '提交作业', 'Homework submitted'],
      ['homework_graded', '点评作业', 'Homework reviewed'],
      ['answer_accepted', '被采纳回答', 'Accepted answers'],
    ])
      metrics.push(metric(key, facts.find((f) => f.type === key)?._count._all ?? 0, zh, en));
  }
  return {
    title:
      `${name} · ${year} ${sources.lang.startsWith('zh') ? '年度回顾' : 'Annual review'}`.slice(
        0,
        200,
      ),
    metrics,
    highlights: shows.map((s) => ({
      id: s.id,
      kind: 'SHOW',
      title: sources.text(s.title).slice(0, 200),
      year,
      subjectId: s.id,
    })),
  };
}

export function yearbookEntries(s: AnnualSources, includedTeams: Set<string>) {
  const events: YearbookEntryDto[] = s.events.map((r) => ({
    id: r.id,
    title: s.text(r.name),
    href: '/events/' + r.slug,
    startAt: r.startAt.toISOString(),
  }));
  const shows: YearbookEntryDto[] = s.shows.map((r) => ({
    id: r.id,
    title: s.text(r.title),
    href: '/shows/' + r.id,
    teamId: r.teamId,
  }));
  const results: YearbookEntryDto[] = s.results.map((r) => ({
    id: r.id,
    title: s.text(s.teams.find((t) => t.id === r.teamId)?.name),
    href: '/events/' + s.events.find((e) => e.id === r.eventId)!.slug,
    teamId: r.teamId,
    eventId: r.eventId,
    place: r.place,
    score: Number(r.totalScore),
    ...(r.showId && s.shows.some((show) => show.id === r.showId) ? { showId: r.showId } : {}),
    ...(r.award || r.awardLabel ? { award: s.text(r.awardLabel) || r.award! } : {}),
  }));
  const active = new Set([
    ...includedTeams,
    ...s.shows.map((r) => r.teamId),
    ...s.results.map((r) => r.teamId),
    ...s.teams.filter((t) => t.foundedYear === s.year).map((t) => t.id),
  ]);
  const teams: YearbookEntryDto[] = s.teams
    .filter((t) => active.has(t.id))
    .map((t) => ({ id: t.id, title: s.text(t.name), href: '/teams/' + t.slug }));
  return { events, shows, results, teams };
}
