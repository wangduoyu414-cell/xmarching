import { isDeepStrictEqual } from 'node:util';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { EventResult, Prisma, ResultDraft } from '../../generated/prisma/client';
import type { ReplaceResultsDto } from './result.dto';

export function resultKey(row: { divisionCode: string | null; teamId: string }) {
  return (row.divisionCode ?? '').toLowerCase() + ':' + row.teamId;
}

/** Preserve legacy hashes without a draft. A draft revision must also detect
 * changes to the underlying rows, including links updated by archive merges. */
export function resultWorkspace(records: EventResult[], draft: Pick<ResultDraft, 'items'> | null) {
  const rows = records.map((row) => ({
    ...row,
    divisionCode: row.divisionCode || null,
    totalScore: Number(row.totalScore),
  }));
  const working = draft ? (draft.items as unknown as typeof rows) : rows;
  return {
    working,
    official: rows.filter((row) => row.published),
    hasDraft: !!draft,
    revision: sha256(JSON.stringify(draft ? { working, rows } : working)),
  };
}

type Workspace = ReturnType<typeof resultWorkspace>;

export function checkResultRevision(current: Workspace, expected?: string) {
  if (expected ? expected !== current.revision : current.hasDraft || current.official.length > 0)
    throw new BizException('VERSION_CONFLICT');
}

export function planReplacement(current: Workspace, input: ReplaceResultsDto) {
  checkResultRevision(current, input.expectedRevision);
  const correcting = current.official.length > 0;
  const reason = input.correctionReason?.trim();
  if (correcting && !input.items.length)
    throw new BizException('VALIDATION_FAILED', 400, [
      { field: 'items', message: 'Published results cannot be cleared by an empty revision' },
    ]);
  if (correcting && input.published && !reason)
    throw new BizException('VALIDATION_FAILED', 400, [
      { field: 'correctionReason', message: 'A public correction notice is required' },
    ]);
  // A current revision and public reason suffice. Saving a draft first is optional.
  return { correcting, reason, draftOnly: correcting && !input.published };
}

type ResultWrite = Omit<
  EventResult,
  'createdAt' | 'updatedAt' | 'totalScore' | 'awardLabel' | 'captions'
> & {
  totalScore: number;
  awardLabel: Prisma.InputJsonValue | typeof Prisma.DbNull;
  captions: Prisma.InputJsonValue;
};

/** Participation cards, resume privacy and content links refer to stable result IDs. */
export function resultChanges(existing: EventResult[], rows: ResultWrite[]) {
  const remaining = new Map(existing.map((row) => [resultKey(row), row]));
  const added: ResultWrite[] = [];
  const updated: ResultWrite[] = [];
  for (const row of rows) {
    const key = resultKey(row);
    const prior = remaining.get(key);
    if (!prior) {
      added.push(row);
      continue;
    }
    remaining.delete(key);
    if (
      prior.place === row.place &&
      Number(prior.totalScore) === row.totalScore &&
      prior.showId === row.showId &&
      prior.award === row.award &&
      prior.published === row.published &&
      prior.sort === row.sort &&
      isDeepStrictEqual(
        prior.awardLabel,
        row.awardLabel === Prisma.DbNull ? null : row.awardLabel,
      ) &&
      isDeepStrictEqual(prior.captions, JSON.parse(JSON.stringify(row.captions)))
    )
      continue;
    updated.push({ ...row, id: prior.id });
  }
  return { added, updated, removed: [...remaining.values()].map((row) => row.id) };
}
