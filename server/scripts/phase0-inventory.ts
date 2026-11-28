import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { Env } from '../src/config/env';
import { createPrisma } from '../src/infra/prisma';
import { Prisma } from '../src/generated/prisma/client';

type Named = { id: string; name: unknown; country?: string };
function names(value: unknown): string[] {
  return typeof value === 'string'
    ? [value]
    : value && typeof value === 'object'
      ? Object.values(value).filter((s): s is string => typeof s === 'string' && !!s.trim())
      : [];
}
export function normalizeName(value: string) {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/[\p{P}\p{S}\s]/gu, '');
}
function similarity(a: string, b: string) {
  if (a === b) return 1;
  if (Math.min(a.length, b.length) < 4) return 0;
  const grams = (s: string) =>
    new Set(Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2)));
  const left = grams(a),
    right = grams(b);
  return (2 * [...left].filter((v) => right.has(v)).length) / (left.size + right.size);
}
export function duplicateCandidates(rows: Named[]) {
  const candidates = [];
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const left = names(rows[i].name).map(normalizeName).filter(Boolean);
      const right = names(rows[j].name).map(normalizeName).filter(Boolean);
      const score = Math.max(0, ...left.flatMap((a) => right.map((b) => similarity(a, b))));
      if (score >= 0.82)
        candidates.push({
          left: rows[i].id,
          right: rows[j].id,
          leftNames: names(rows[i].name),
          rightNames: names(rows[j].name),
          score: Number(score.toFixed(3)),
          countryConflict:
            !!rows[i].country && !!rows[j].country && rows[i].country !== rows[j].country,
        });
    }
  return candidates;
}
export async function inventory() {
  const env = new Env(),
    url = new URL(env.get('DATABASE_URL'));
  if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Local inventory only');
  const db = createPrisma(env.get('DATABASE_URL'));
  try {
    // Explicit projections exclude participant identities, contacts and all credential fields.
    // This transaction contains SELECTs only; no schema, entity or draft writes.
    const data = await db.$transaction(
      async (tx) => ({
        teams: await tx.team.findMany({
          orderBy: { id: 'asc' },
          select: { id: true, name: true, country: true, status: true, deletedAt: true },
        }),
        registrations: await tx.registration.findMany({
          orderBy: { id: 'asc' },
          select: {
            id: true,
            teamId: true,
            teamName: true,
            country: true,
            programTitle: true,
            targetType: true,
            targetId: true,
            status: true,
          },
        }),
        experts: await tx.expert.findMany({
          orderBy: { id: 'asc' },
          select: { id: true, name: true, country: true, status: true, deletedAt: true },
        }),
        partners: await tx.partner.findMany({
          orderBy: { id: 'asc' },
          select: { id: true, name: true, enabled: true, deletedAt: true },
        }),
        bases: await tx.base.findMany({
          orderBy: { id: 'asc' },
          select: { id: true, name: true, status: true, deletedAt: true },
        }),
        works: await tx.work.findMany({
          orderBy: { id: 'asc' },
          select: {
            id: true,
            title: true,
            teamId: true,
            eventId: true,
            seasonId: true,
            status: true,
            deletedAt: true,
          },
        }),
        results: await tx.eventResult.findMany({
          orderBy: { id: 'asc' },
          select: { id: true, teamId: true, eventId: true, divisionCode: true, published: true },
        }),
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    const active = <T extends { deletedAt: Date | null }>(rows: T[]) =>
      rows.filter((r) => !r.deletedAt);
    const counts = Object.fromEntries(
      Object.entries(data).map(([table, rows]) => [
        table,
        {
          total: rows.length,
          demo: rows.filter((r) => r.id.startsWith('0000000000')).length,
          deleted: rows.filter((r) => 'deletedAt' in r && r.deletedAt).length,
        },
      ]),
    );
    const programs = data.registrations
      .filter((r) => r.programTitle?.trim())
      .map((r) => ({
        registrationId: r.id,
        title: r.programTitle,
        teamId: r.teamId,
        teamName: r.teamName,
        targetType: r.targetType,
        targetId: r.targetId,
        status: r.status,
        resultIds:
          r.teamId && r.targetType === 'EVENT'
            ? data.results
                .filter((v) => v.teamId === r.teamId && v.eventId === r.targetId)
                .map((v) => v.id)
            : [],
      }));
    const teamNames = active(data.teams).map((r) => ({ ...r, id: 'team:' + r.id }));
    const registrationTeams = data.registrations
      .filter((r) => !r.teamId)
      .map((r) => ({ id: 'registration:' + r.id, name: r.teamName, country: r.country }));
    const report = {
      source: {
        database: url.pathname.slice(1),
        host: url.hostname,
        mode: 'SELECT-only, repeatable-read snapshot',
        scope: 'local database; not Beijing acceptance or production',
      },
      counts,
      programs: {
        count: programs.length,
        distinctTitles: new Set(programs.map((r) => normalizeName(r.title!))).size,
        missingTeamLink: programs.filter((r) => !r.teamId).length,
        rows: programs,
      },
      duplicateCandidates: {
        teams: duplicateCandidates(teamNames),
        teamsAndUnlinkedRegistrations: duplicateCandidates([
          ...teamNames,
          ...registrationTeams,
        ]).filter((r) => r.left.startsWith('registration:') || r.right.startsWith('registration:')),
        experts: duplicateCandidates(active(data.experts)),
        organizations: duplicateCandidates([
          ...active(data.partners).map((r) => ({ ...r, id: 'partner:' + r.id })),
          ...active(data.bases).map((r) => ({ ...r, id: 'base:' + r.id })),
        ]),
      },
      linkage: {
        registrationsWithoutTeam: data.registrations.filter((r) => !r.teamId).length,
        worksWithoutTeam: active(data.works).filter((r) => !r.teamId).length,
        worksWithoutEvent: active(data.works).filter((r) => !r.eventId).length,
      },
      entities: {
        teams: data.teams,
        experts: data.experts,
        partners: data.partners,
        bases: data.bases,
        works: data.works,
      },
      limitations: [
        'Name matches are review candidates, never automatic merges.',
        'NFKC, case, punctuation and whitespace normalization; bigram Dice >= 0.82 for names of 4+ characters. No inferred aliases or transliteration.',
        'Program-to-result matches require existing teamId and eventId; titles alone do not establish ownership.',
        'Demo-prefix counts are fixture hints; other rows are not automatically verified real-world data.',
      ],
    };
    const fingerprint = createHash('sha256').update(JSON.stringify(report)).digest('hex');
    return { ...report, fingerprint };
  } finally {
    await db.$disconnect();
  }
}
if (require.main === module)
  inventory()
    .then((report) => process.stdout.write(JSON.stringify(report, null, 2) + '\n'))
    .catch(() => {
      process.stderr.write('Local inventory failed; no writes were requested.\n');
      process.exitCode = 1;
    });
