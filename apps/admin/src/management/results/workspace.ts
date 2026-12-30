import type { Schemas } from '@xmarching/api-types';
import type { Row } from '../model';
import { resultChanges } from '../resultChanges';

export type ResultWorkspace = Schemas['ResultWorkspaceDto'];

const editable = [
  'divisionCode',
  'teamId',
  'showId',
  'place',
  'totalScore',
  'award',
  'awardLabel',
  'captions',
] as const satisfies readonly (keyof Schemas['ResultInputDto'])[];

/** A draft row has its own id, order, timestamps and publication flag. None is user-editable. */
export function editableResults(rows: Row[]) {
  return rows.map((row) =>
    Object.fromEntries(
      editable.filter((key) => Object.hasOwn(row, key)).map((key) => [key, row[key]]),
    ),
  );
}

function validRows(items: unknown): items is Row[] {
  return (
    Array.isArray(items) &&
    items.every((row) => row && typeof row === 'object' && !Array.isArray(row))
  );
}

type Receipt = NonNullable<ResultWorkspace['lastImport']>;

export function importReceipts(snapshot: ResultWorkspace, posted?: Receipt | null) {
  const latest = snapshot.lastImport;
  const primary = posted ?? snapshot.myImport ?? latest;
  return {
    primary,
    source: posted ? 'posted' : snapshot.myImport ? 'mine' : 'latest',
    stale: !!posted && posted.resultRevision !== snapshot.revision,
    latest: primary?.receiptId !== latest?.receiptId ? latest : undefined,
  } as const;
}

export function validScore(value: unknown) {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 999.999 &&
    Number(value.toFixed(3)) === value
  );
}

type Snapshot = Pick<ResultWorkspace, 'official' | 'revision' | 'publication'>;

export function resultKey(row: Row) {
  return String(row.divisionCode ?? '').toLowerCase() + ':' + String(row.teamId);
}

export function publicationReview(snapshot: Snapshot, items: Row[]) {
  const restricted = new Map(
    snapshot.publication?.filter((r) => !r.visible).map((r) => [r.teamId, r.name]),
  );
  const retained = snapshot.official.filter((r) => restricted.has(r.teamId));
  const originals = new Map(retained.map((r) => [resultKey(r), r]));
  const changes = resultChanges(
    retained,
    items.filter((r) => restricted.has(String(r.teamId))),
  );
  const additions = changes.filter((change) => !change.from);
  return {
    originals,
    needsRestore: changes.some((change) => change.from),
    additions: [...new Set(additions.map(({ to }) => restricted.get(String(to?.teamId))!))],
  };
}

export function restoreRestricted(
  rows: Row[],
  originals: ReturnType<typeof publicationReview>['originals'],
) {
  const missing = new Map(originals);
  const restored = rows.map((row) => {
    const key = resultKey(row);
    const prior = missing.get(key);
    if (!prior) return row;
    missing.delete(key);
    return editableResults([prior])[0];
  });
  return [...restored, ...editableResults([...missing.values()])];
}

export function proposedResults(snapshot: Snapshot, rows: Row[]) {
  const suggestions = new Map(snapshot.publication?.map((r) => [r.teamId, r.suggestedShowId]));
  const prior = new Map(snapshot.official.map((r) => [resultKey(r), r.showId]));
  return editableResults(rows).map((row) => {
    if (row.showId === undefined && snapshot.publication)
      row.showId = prior.get(resultKey(row)) ?? suggestions.get(String(row.teamId)) ?? null;
    if (row.awardLabel && !Object.values(row.awardLabel).some(Boolean)) row.awardLabel = null;
    return row;
  });
}

/** Tie a manual submission to the workspace the operator actually opened. */
export function resultSubmission(
  snapshot: Snapshot,
  items: unknown,
  published: boolean,
  reason: string,
) {
  const correcting = snapshot.official.length > 0;
  if (!validRows(items) || (!items.length && (published || correcting)))
    return { issue: 'items' } as const;
  const proposed = proposedResults(snapshot, items);
  if (published) {
    const review = publicationReview(snapshot, proposed);
    if (review.needsRestore) return { issue: 'restore' } as const;
    if (review.additions.length) return { issue: 'restricted', teams: review.additions } as const;
  }
  if (correcting && published) {
    if (!resultChanges(snapshot.official, proposed).length) return { issue: 'unchanged' } as const;
    if (!reason.trim()) return { issue: 'reason' } as const;
  }
  return {
    body: {
      items: proposed,
      expectedRevision: snapshot.revision,
      published,
      ...(correcting && published ? { correctionReason: reason.trim() } : {}),
    },
  } as const;
}
