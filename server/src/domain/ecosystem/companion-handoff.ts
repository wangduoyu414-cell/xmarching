// Keep references to completed turns, never copy private message text into another record.
function ids(value: unknown, limit: number): string[] | null {
  return Array.isArray(value) &&
    value.length > 0 &&
    value.length <= limit &&
    value.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 26) &&
    new Set(value).size === value.length
    ? value
    : null;
}

export function handoffScope(row: { sharedTurnIds: unknown; recipientIds: unknown }) {
  const turns = ids(row.sharedTurnIds, 100);
  const recipients = ids(row.recipientIds, 8);
  return turns && recipients ? { turns, recipients } : null;
}

export function shareableTurn(status: string) {
  return ['ANSWERED', 'OUT_OF_SCOPE', 'NO_EVIDENCE'].includes(status);
}

export function sameSelection(a: string[], b: string[]) {
  return a.length === b.length && a.every((id) => b.includes(id));
}
