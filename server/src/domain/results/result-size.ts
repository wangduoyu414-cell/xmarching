import { BizException } from '../../common/errors/biz.exception';
import { Prisma } from '../../generated/prisma/client';

export const RESULTS_PUT_LIMIT = 8 * 1024 * 1024;
// Leave room for the revision, publication flag and a fully escaped correction notice.
const ITEMS_LIMIT = RESULTS_PUT_LIMIT - 4096;

export function resultSizeError() {
  return new BizException('EXPORT_TOO_LARGE', 413, { field: 'items', maxBytes: ITEMS_LIMIT });
}

export function checkResultSize(bytes: number) {
  if (bytes > ITEMS_LIMIT) throw resultSizeError();
}

interface Editable {
  divisionCode?: string | null;
  teamId: string;
  showId?: string | null;
  place: number;
  totalScore: number;
  award?: string | null;
  awardLabel?: unknown;
  captions: unknown;
}

export function checkWorkingSize(rows: Iterable<Editable>) {
  let bytes = 2;
  for (const row of rows) {
    bytes +=
      1 +
      Buffer.byteLength(
        JSON.stringify({
          divisionCode: row.divisionCode || null,
          teamId: row.teamId,
          showId: row.showId ?? null,
          place: row.place,
          totalScore: row.totalScore,
          award: row.award ?? null,
          awardLabel: row.awardLabel === Prisma.DbNull ? null : (row.awardLabel ?? null),
          captions: row.captions,
        }),
      );
    checkResultSize(bytes);
  }
}
