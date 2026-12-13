import { Prisma } from '../../generated/prisma/client';

export type PublicationMode = 'NONE' | 'NAME';
export function publicationMode(value: unknown): PublicationMode | null {
  if (value === null || value === undefined) return null; // Legacy, independently published profiles.
  return typeof value === 'object' && (value as { mode?: string }).mode === 'NAME'
    ? 'NAME'
    : 'NONE';
}

/** A bare NONE is the initial placeholder. An explicit withdrawal carries decision metadata. */
export function hasPublicationDecision(value: Prisma.JsonValue) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return value.mode === 'NAME' || !!(value.decidedAt || value.decidedBy || value.reference);
}

function publicationRows(tx: Prisma.TransactionClient, eventIds: string[]) {
  return tx.registration.findMany({
    where: { targetType: 'EVENT', targetId: { in: eventIds }, teamId: { not: null } },
    select: { targetId: true, teamId: true, publication: true },
  });
}

/** Neither NAME nor NONE grants a link to an independently published work. */
export async function restrictedWorkTeams(tx: Prisma.TransactionClient, eventId: string) {
  const rows = await publicationRows(tx, [eventId]);
  return [...new Set(rows.flatMap((r) => (publicationMode(r.publication) ? [r.teamId!] : [])))];
}

/** Latest recorded decision wins; undecided or historical duplicates cannot cancel a newer grant. */
export async function resultPublication(tx: Prisma.TransactionClient, eventIds: string[]) {
  const rows = eventIds.length ? await publicationRows(tx, eventIds) : [];
  const modes = new Map<string, { mode: PublicationMode; at: number }>();
  for (const row of rows) {
    const mode = publicationMode(row.publication);
    const key = (row.targetId + ':' + row.teamId).toUpperCase();
    if (!mode) continue;
    const value = row.publication as Prisma.JsonObject;
    const at = typeof value.decidedAt === 'string' ? Date.parse(value.decidedAt) || 0 : 0;
    const prior = modes.get(key);
    if (!prior || at > prior.at || (at === prior.at && mode === 'NONE'))
      modes.set(key, { mode, at });
  }
  return (eventId: string, teamId: string) =>
    modes.get((eventId + ':' + teamId).toUpperCase())?.mode ?? null;
}

export function resultTeamVisible(mode: PublicationMode | null, status: string) {
  return mode === 'NAME' || (mode === null && status === 'PUBLISHED');
}
