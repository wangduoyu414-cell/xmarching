/** Positive offsets delay the track; negative offsets trim its opening, as in the renderer. */
export function auditionWindow(input: {
  bpm: number;
  referenceDuration: number;
  trackDuration: number;
  referenceOffsetMs: number;
  offsetMs: number;
  tail: boolean;
}) {
  if (
    !Object.values(input).every((v) => typeof v === 'boolean' || Number.isFinite(v)) ||
    input.bpm <= 0
  )
    return null;
  const referenceOffset = input.referenceOffsetMs / 1000,
    offset = input.offsetMs / 1000;
  const first = Math.max(0, referenceOffset, offset);
  const last = Math.min(input.referenceDuration + referenceOffset, input.trackDuration + offset);
  const seconds = (8 * 60) / input.bpm;
  if (last - first < seconds) return null;
  const start = input.tail ? last - seconds : first;
  return { referenceStart: start - referenceOffset, trackStart: start - offset, seconds };
}

/** Compare two manually identified matching beats; this is arithmetic, not audio analysis. */
export function compareAlignmentMarkers(input: {
  referenceHead: number;
  trackHead: number;
  referenceTail: number;
  trackTail: number;
  referenceDuration: number;
  trackDuration: number;
  referenceOffsetMs: number;
  toleranceMs: number;
}) {
  if (
    !Object.values(input).every(Number.isFinite) ||
    input.toleranceMs < 0 ||
    input.referenceHead < 0 ||
    input.trackHead < 0 ||
    input.referenceTail <= input.referenceHead ||
    input.trackTail <= input.trackHead ||
    input.referenceTail > input.referenceDuration ||
    input.trackTail > input.trackDuration
  )
    return null;
  const headOffsetMs = Math.round(
    (input.referenceHead - input.trackHead) * 1000 + input.referenceOffsetMs,
  );
  const tailOffsetMs = Math.round(
    (input.referenceTail - input.trackTail) * 1000 + input.referenceOffsetMs,
  );
  const driftMs = tailOffsetMs - headOffsetMs;
  const spanDifferencePercent =
    ((input.trackTail - input.trackHead) / (input.referenceTail - input.referenceHead) - 1) * 100;
  return {
    headOffsetMs,
    tailOffsetMs,
    driftMs,
    spanDifferencePercent,
    kind:
      Math.abs(driftMs) <= input.toleranceMs
        ? ('OFFSET' as const)
        : ('DRIFT_OR_MARKER_ERROR' as const),
  };
}
