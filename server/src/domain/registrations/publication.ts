import { Prisma } from '../../generated/prisma/client';

export type PublicationMode = 'NONE' | 'NAME';
export function publicationMode(value: unknown): PublicationMode | null {
  if (value === null || value === undefined) return null; // Legacy, independently published profiles.
  return typeof value === 'object' && (value as { mode?: string }).mode === 'NAME'
    ? 'NAME'
    : 'NONE';
}

/** Latest recorded decision wins; undecided or historical duplicates cannot cancel a newer grant. */
export async function resultPublication(tx: Prisma.TransactionClient, eventIds: string[]) {
  const rows = await tx.registration.findMany({
    where: { targetType: 'EVENT', targetId: { in: eventIds }, teamId: { not: null } },
    select: { targetId: true, teamId: true, publication: true },
  });
  const modes = new Map<string, { mode: PublicationMode; at: number }>();
  for (const row of rows) {
    const mode = publicationMode(row.publication);
    const key = row.targetId + ':' + row.teamId;
    if (!mode) continue;
    const value = row.publication as Prisma.JsonObject;
    const at = typeof value.decidedAt === 'string' ? Date.parse(value.decidedAt) || 0 : 0;
    const prior = modes.get(key);
    if (!prior || at > prior.at || (at === prior.at && mode === 'NONE'))
      modes.set(key, { mode, at });
  }
  return (eventId: string, teamId: string) => modes.get(eventId + ':' + teamId)?.mode ?? null;
}

export function resultTeamVisible(mode: PublicationMode | null, status: string) {
  return mode === 'NAME' || (mode === null && status === 'PUBLISHED');
}
