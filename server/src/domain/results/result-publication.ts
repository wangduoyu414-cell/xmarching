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
) {
  const registrations = await tx.registration.findMany({
    where: { targetType: 'EVENT', targetId: eventId, teamId: { not: null } },
    orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
  });
  const ids = [...new Set([...items.map((i) => i.teamId), ...registrations.map((r) => r.teamId!)])];
  const teams = await tx.team.findMany({ where: { id: { in: ids }, deletedAt: null } });
  const mode = await resultPublication(tx, [eventId]);
  return ids.map((teamId) => {
    const team = teams.find((t) => t.id === teamId);
    const registration = registrations.find((r) => r.teamId === teamId);
    return {
      teamId,
      name:
        (team?.name as Record<string, string> | undefined)?.['zh-CN'] ??
        Object.values((team?.name ?? {}) as Record<string, string>)[0] ??
        registration?.teamName ??
        teamId,
      registrationStatus: registration?.status ?? null,
      mode: mode(eventId, teamId) ?? 'EXISTING_PROFILE',
      visible: !!team && resultTeamVisible(mode(eventId, teamId), team.status),
      hasResult: items.some((i) => i.teamId === teamId),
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
