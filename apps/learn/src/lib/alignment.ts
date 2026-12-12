/** 第四拍在录音中的目标位置。晚拍为负，合成时剪去开头；有多个候选时取最近的一个。 */
export function alignmentOffset(
  onsets: readonly number[],
  beatSec: number,
  countIn = 4,
): number | null {
  if (!Number.isFinite(beatSec) || beatSec <= 0 || !Number.isInteger(countIn) || countIn < 1)
    return null;
  const target = (countIn - 1) * beatSec;
  let nearest: number | null = null;
  for (const onset of onsets) {
    if (!Number.isFinite(onset) || onset < 0) continue;
    const delta = target - onset;
    if (Math.abs(delta) <= beatSec / 2 && (nearest === null || Math.abs(delta) < Math.abs(nearest)))
      nearest = delta;
  }
  return nearest === null ? null : Math.round(nearest * 1000) || 0;
}
