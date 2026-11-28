import { BizException } from '../../common/errors/biz.exception';
import { PlanAnchorDto } from '../ecosystem/shared.dto';
export function homeworkAnchor(anchor?: PlanAnchorDto, durationSec?: number | null) {
  if (!anchor) return;
  if (
    (anchor.endMs !== undefined && anchor.endMs < anchor.startMs) ||
    (durationSec != null && (anchor.endMs ?? anchor.startMs) > durationSec * 1000)
  )
    throw new BizException('VALIDATION_FAILED', 400, { field: 'anchor' });
}
export const homeworkExpiry = (submittedAt: Date, retentionDays: number) =>
  new Date(+submittedAt + retentionDays * 86400000);
