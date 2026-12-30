import type { EventResult, Prisma } from '../../generated/prisma/client';
import {
  resultPublication,
  resultTeamVisible,
  publicationMode,
} from '../registrations/publication';
import { BizException } from '../../common/errors/biz.exception';
import { suggestedShows } from './result-links';
import { resultChanges, resultKey, type ResultWrite } from './result-revisions';

export async function resultPublicationPreview(
  tx: Prisma.TransactionClient,
  eventId: string,
  items: { teamId: string }[],
  language?: string,
  official?: { teamId: string }[],
) {
  const registrations = await tx.registration.findMany({
    where: { targetType: 'EVENT', targetId: eventId, teamId: { not: null } },
    orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    select: { teamId: true, teamName: true, status: true, publication: true },
  });
  const withResults = new Set(items.map((i) => i.teamId));
  const ids = [
    ...new Set([
      ...withResults,
      ...registrations.map((r) => r.teamId!),
      ...(official?.map((r) => r.teamId) ?? []),
    ]),
  ];
  const teams = await tx.team.findMany({
    where: { id: { in: ids }, deletedAt: null },
    select: { id: true, name: true, status: true, logoFileId: true },
  });
  const byId = new Map(teams.map((team) => [team.id, team]));
  const byTeam = new Map(registrations.reverse().map((r) => [r.teamId, r]));
  const mode = await resultPublication(tx, [eventId]);
  const shows = await suggestedShows(tx, eventId);
  return ids.map((teamId) => {
    const team = byId.get(teamId);
    const registration = byTeam.get(teamId);
    const names = (team?.name ?? {}) as Record<string, string>;
    return {
      teamId,
      suggestedShowId: shows.get(teamId) ?? null,
      name:
        (language && names[language]) ||
        names['zh-CN'] ||
        Object.values(names).find(Boolean) ||
        registration?.teamName ||
        teamId,
      registrationStatus: registration?.status ?? null,
      mode: mode(eventId, teamId) ?? 'EXISTING_PROFILE',
      visible: !!team && resultTeamVisible(mode(eventId, teamId), team.status),
      hasResult: withResults.has(teamId),
      photoVisible:
        !!team?.logoFileId && mode(eventId, teamId) === null && team.status === 'PUBLISHED',
      reference:
        registration && publicationMode(registration.publication) !== null
          ? String((registration.publication as Prisma.JsonObject).reference ?? '')
          : null,
    };
  });
}

async function restrictedTeams(
  tx: Prisma.TransactionClient,
  eventId: string,
  items: { teamId: string }[],
) {
  const restricted = new Set(items.map((r) => r.teamId));
  const [mode, teams] = await Promise.all([
    resultPublication(tx, [eventId]),
    tx.team.findMany({
      where: { id: { in: [...restricted] }, deletedAt: null },
      select: { id: true, status: true },
    }),
  ]);
  for (const team of teams)
    if (resultTeamVisible(mode(eventId, team.id), team.status)) restricted.delete(team.id);
  return restricted;
}

function deniedPublication() {
  return new BizException('VALIDATION_FAILED', 400, [
    {
      field: 'publication',
      message: 'Keep existing restricted results unchanged and do not add restricted entries',
    },
  ]);
}

export async function requireResultPublication(
  tx: Prisma.TransactionClient,
  eventId: string,
  items: { teamId: string }[],
) {
  if ((await restrictedTeams(tx, eventId, items)).size) throw deniedPublication();
}

export async function correctionRestrictions(
  tx: Prisma.TransactionClient,
  eventId: string,
  existing: EventResult[],
  items: { teamId: string }[],
) {
  const official = existing.filter((r) => r.published);
  const restricted = await restrictedTeams(tx, eventId, [...official, ...items]);
  const retained = official.filter((r) => restricted.has(r.teamId));
  return { restricted, originals: new Map(retained.map((r) => [resultKey(r), r])) };
}

export function publicationChanges(
  existing: EventResult[],
  items: ResultWrite[],
  { restricted, originals }: Awaited<ReturnType<typeof correctionRestrictions>>,
) {
  if (!restricted.size) return resultChanges(existing, items);
  // Withdrawal keeps the original result and its references even if other entries move.
  const ids = new Set([...originals.values()].map((r) => r.id));
  const changes = resultChanges(
    existing,
    items.map((row) => {
      const prior = originals.get(resultKey(row));
      return prior ? { ...row, sort: prior.sort } : row;
    }),
  );
  if (
    changes.added.some((row) => restricted.has(row.teamId)) ||
    changes.updated.some((row) => restricted.has(row.teamId)) ||
    changes.removed.some((id) => ids.has(id))
  )
    throw deniedPublication();
  return changes;
}
