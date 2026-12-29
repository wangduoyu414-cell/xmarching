import { Prisma } from '../../generated/prisma/client';
import {
  resultPublication,
  resultTeamVisible,
  publicationMode,
} from '../registrations/publication';
import { BizException } from '../../common/errors/biz.exception';

export async function resultPublicationPreview(
  tx: Prisma.TransactionClient,
  eventId: string,
  items: { teamId: string }[],
  language?: string,
) {
  const registrations = await tx.registration.findMany({
    where: { targetType: 'EVENT', targetId: eventId, teamId: { not: null } },
    orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    select: { teamId: true, teamName: true, status: true, publication: true },
  });
  const withResults = new Set(items.map((i) => i.teamId));
  const ids = [...new Set([...withResults, ...registrations.map((r) => r.teamId!)])];
  const teams = await tx.team.findMany({
    where: { id: { in: ids }, deletedAt: null },
    select: { id: true, name: true, status: true, logoFileId: true },
  });
  const byId = new Map(teams.map((team) => [team.id, team]));
  const byTeam = new Map(registrations.reverse().map((r) => [r.teamId, r]));
  const mode = await resultPublication(tx, [eventId]);
  return ids.map((teamId) => {
    const team = byId.get(teamId);
    const registration = byTeam.get(teamId);
    const names = (team?.name ?? {}) as Record<string, string>;
    return {
      teamId,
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

export async function requireResultPublication(
  tx: Prisma.TransactionClient,
  eventId: string,
  items: { teamId: string }[],
) {
  const preview = await resultPublicationPreview(tx, eventId, items);
  const blocked = preview.filter((row) => row.hasResult && !row.visible);
  if (blocked.length)
    throw new BizException('VALIDATION_FAILED', 400, [
      {
        field: 'items',
        message:
          'Publication authorization required for teams: ' +
          blocked.map((r) => r.teamId).join(', '),
      },
    ]);
}
