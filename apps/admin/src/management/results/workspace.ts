import type { Schemas } from '@xmarching/api-types';
import type { Row } from '../model';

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

/** Tie a manual submission to the workspace the operator actually opened. */
export function resultSubmission(
  snapshot: Pick<ResultWorkspace, 'official' | 'revision'>,
  items: unknown,
  published: boolean,
  reason: string,
) {
  const correcting = snapshot.official.length > 0;
  if (!validRows(items) || (!items.length && (published || correcting)))
    return { issue: 'items' } as const;
  if (correcting && published && !reason.trim()) return { issue: 'reason' } as const;
  return {
    body: {
      items: editableResults(items),
      expectedRevision: snapshot.revision,
      published,
      ...(correcting && published ? { correctionReason: reason.trim() } : {}),
    },
  } as const;
}
