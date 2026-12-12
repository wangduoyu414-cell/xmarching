import { Env } from '../../config/env';
import { communityWrites } from '../../config/intake';
import { Injectable } from '@nestjs/common';
import { resolveText } from '../../common/i18n';
import { Prisma } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { CommunityAccess } from './community-access';
import { beijingDay, dayStart, fallbackSeasonYear } from './metrics';

@Injectable()
export class CommunityOverview {
  constructor(
    private readonly env: Env,
    private readonly db: Db,
    private readonly community: CommunityAccess,
  ) {}
  async read(lang: string) {
    return this.db.client.$transaction(async (tx) => {
      const now = new Date();
      const [flags, season, locales] = await Promise.all([
        tx.featureFlag.findMany({
          where: {
            key: { in: ['graph', 'organizations', 'claims', 'analytics', 'yearbook', 'community'] },
          },
        }),
        tx.season.findFirst({ where: { isCurrent: true, status: 'PUBLISHED', deletedAt: null } }),
        tx.locale.findMany(),
      ]);
      const enabled = (key: string) => flags.some((f) => f.key === key && f.enabled);
      const year = season?.year ?? fallbackSeasonYear(beijingDay(now));
      const phases = await tx.seasonPhase.findMany({
        where: { year },
        orderBy: { startsAt: 'asc' },
      });
      const phase = phases.find((p) => p.startsAt <= now && p.endsAt > now);
      const start = phases[0]?.startsAt ?? dayStart(`${year - 1}-12-01`);
      const end = phases.at(-1)?.endsAt ?? dayStart(`${year}-12-01`);
      const [events, snapshot, yearbook, shows, newOrgs] = await Promise.all([
        season
          ? tx.event.findMany({
              where: { seasonId: season.id, status: 'PUBLISHED', deletedAt: null },
              select: {
                slug: true,
                name: true,
                startAt: true,
                registrationClosesAt: true,
                timezone: true,
              },
            })
          : [],
        enabled('graph') && enabled('analytics')
          ? tx.metricSnapshot.findFirst({
              where: { metric: 'north_star_teams', scope: 'PLATFORM', seasonYear: year },
              orderBy: { date: 'desc' },
            })
          : null,
        enabled('graph') && enabled('yearbook')
          ? tx.yearbook.findFirst({
              where: { year, publishedAt: { not: null } },
              select: { year: true },
            })
          : null,
        enabled('graph') && season
          ? tx.$queryRaw<{ value: bigint }[]>(
              Prisma.sql`SELECT COUNT(*) AS value FROM shows s JOIN teams t ON t.id=s.team_id WHERE s.season_id=${season.id} AND s.status='PUBLISHED' AND s.deleted_at IS NULL AND s.merged_into_id IS NULL AND t.status='PUBLISHED' AND t.deleted_at IS NULL AND t.merged_into_id IS NULL`,
            )
          : null,
        enabled('graph') && enabled('organizations') && enabled('claims')
          ? tx.$queryRaw<{ value: bigint }[]>(
              Prisma.sql`SELECT COUNT(DISTINCT o.id) AS value FROM organizations o JOIN claims c ON c.subject_type='ORG' AND c.subject_id=o.id WHERE o.status='PUBLISHED' AND o.deleted_at IS NULL AND o.merged_into_id IS NULL AND o.claim_status='CLAIMED' AND c.status='APPROVED' AND c.reviewed_at>=${start} AND c.reviewed_at<${end}`,
            )
          : null,
      ]);
      const en = lang.startsWith('en');
      const names: Record<string, string> = en
        ? {
            WINTER: 'Winter training',
            SPRING: 'Spring rehearsals',
            SHOW: 'Performance season',
            REVIEW: 'Season review',
          }
        : { WINTER: '冬季训练', SPRING: '春季排练', SHOW: '演出赛季', REVIEW: '赛季回顾' };
      const keyDates = events
        .flatMap((event) => {
          const date = (d: Date) =>
            new Intl.DateTimeFormat('en-CA', {
              timeZone: event.timezone,
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).format(d);
          const name = resolveText(event.name, lang, locales).value;
          return [
            {
              date: date(event.startAt),
              label: name + (en ? ' · Starts' : ' · 开赛'),
              eventSlug: event.slug,
            },
            ...(event.registrationClosesAt
              ? [
                  {
                    date: date(event.registrationClosesAt),
                    label: name + (en ? ' · Registration closes' : ' · 报名截止'),
                    eventSlug: event.slug,
                  },
                ]
              : []),
          ];
        })
        .sort((a, b) => a.date.localeCompare(b.date) || a.eventSlug.localeCompare(b.eventSlug));
      let answeredQuestions: number | null = null;
      if (enabled('community')) {
        const questions = await tx.communityPost.findMany({
          where: {
            AND: [
              await this.community.postWhere(tx),
              {
                type: 'QUESTION',
                status: 'PUBLISHED',
                createdAt: { gte: start, lt: end },
                acceptedAnswerId: { not: null },
              },
            ],
          },
          select: { id: true, acceptedAnswerId: true },
        });
        const answers = await tx.communityPost.findMany({
          where: {
            AND: [
              await this.community.postWhere(tx),
              {
                id: { in: questions.map((q) => q.acceptedAnswerId!) },
                type: 'ANSWER',
                status: 'PUBLISHED',
              },
            ],
          },
          select: { id: true, parentId: true },
        });
        answeredQuestions = questions.filter((q) =>
          answers.some((a) => a.id === q.acceptedAnswerId && a.parentId === q.id),
        ).length;
      }
      return {
        writeEnabled: communityWrites(this.env),
        year,
        phase: phase
          ? {
              code: phase.phase,
              name: names[phase.phase] ?? phase.phase,
              startsOn: beijingDay(phase.startsAt),
              endsOn: beijingDay(new Date(+phase.endsAt - 1)),
            }
          : null,
        keyDates,
        counts: {
          activeTeams: snapshot ? Number(snapshot.value) : null,
          shows: shows ? Number(shows[0]?.value ?? 0n) : null,
          answeredQuestions,
          newOrgs: newOrgs ? Number(newOrgs[0]?.value ?? 0n) : null,
        },
        activeTeamsAsOf: snapshot?.date.toISOString().slice(0, 10) ?? null,
        yearbookPublished: !!yearbook,
      };
    });
  }
}
