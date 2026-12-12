import {
  homeworkAlignment,
  homeworkAnchor,
  homeworkBeatMs,
  homeworkExpiry,
  homeworkFollowUp,
  homeworkOriginalTiming,
  homeworkTarget,
} from '../src/domain/courses/homework-rules';
import { sniffFile } from '../src/domain/files/sniff';
test('rejects reversed/out-of-video anchors and expires at the configured boundary', () => {
  expect(() => homeworkAnchor({ startMs: 1000, endMs: 999 })).toThrow();
  expect(() => homeworkAnchor({ startMs: 1001 }, 1)).toThrow();
  expect(() => homeworkAnchor({ startMs: 1000, endMs: 1000, count: 3 }, 1)).not.toThrow();
  const start = new Date('2026-11-28T00:00:00Z');
  expect(+homeworkExpiry(start, 180) - +start).toBe(180 * 86400000);
});
test('recognizes recorder containers and rejects HTML disguised as homework media', () => {
  const mp4 = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');
  expect(sniffFile(mp4, 'video/mp4')).not.toBeNull();
  expect(sniffFile(mp4, 'audio/x-m4a')).not.toBeNull();
  const mov = Buffer.from('0000001466747970717420200000000071742020', 'hex');
  expect(sniffFile(mov, 'video/quicktime')).not.toBeNull();
  expect(sniffFile(mp4, 'video/quicktime')).toBeNull();
  expect(sniffFile(Buffer.from('fff1508000fffc', 'hex'), 'audio/aac')).not.toBeNull();
  expect(sniffFile(Buffer.from('fffb9064000000', 'hex'), 'audio/aac')).toBeNull();
  expect(sniffFile(Buffer.from('<html>not a recording</html>'), 'video/mp4')).toBeNull();
  expect(sniffFile(Buffer.from('1a45dfa3807765626d', 'hex'), 'video/webm')).not.toBeNull();
  expect(sniffFile(Buffer.from('1a45dfa380', 'hex'), 'video/webm')).toBeNull();
  expect(sniffFile(Buffer.from('RIFF0000WAVE'), 'audio/wav')).not.toBeNull();
});

test('uses the first beat of the set even when only an excerpt is assigned', () => {
  const excerpt = { set: ' A ', fromCount: 4, targetCount: 5, toCount: 8 };
  expect(homeworkTarget(excerpt)).toEqual({ ...excerpt, set: 'A' });
  expect(homeworkTarget(undefined)).toBeUndefined();
  expect(() => homeworkTarget({ ...excerpt, targetCount: 3 })).toThrow();
  expect(() => homeworkTarget({ ...excerpt, set: ' ' })).toThrow();
  const original = { firstBeatMs: 2000, bpm: 96 };
  const retry = { firstBeatMs: 750, bpm: 120 };
  const anchor = { set: 'A', count: 5, startMs: 4478 };
  expect(homeworkBeatMs(5, original)).toBe(4500);
  expect(homeworkBeatMs(5, retry)).toBe(2750);
  expect(homeworkBeatMs(5, { firstBeatMs: 0, bpm: 96.5 })).toBe(2487);
  expect(homeworkOriginalTiming(anchor, original, 4.5)).toEqual(original);
  expect(() => homeworkOriginalTiming(anchor, original, 4.49)).toThrow();
  expect(() => homeworkOriginalTiming({ ...anchor, startMs: 4419 }, original)).toThrow();
  expect(() => homeworkOriginalTiming({ ...anchor, set: undefined }, original)).toThrow();
  expect(() => homeworkOriginalTiming({ ...anchor, count: 4.5 }, original)).toThrow();
  const alignment = { mode: 'BEAT' as const, currentMs: 2750, ...retry };
  expect(homeworkAlignment(alignment, anchor, original, 5, 3)).toEqual(alignment);
  expect(() => homeworkAlignment(alignment, anchor, undefined)).toThrow();
  expect(() => homeworkAlignment(alignment, anchor, original, 5, 2.74)).toThrow();
  expect(() => homeworkAlignment({ ...alignment, currentMs: 2749 }, anchor, original)).toThrow();
});

test('manual alignment uses the duration of each recording and accepts an exact end position', () => {
  const manual = { mode: 'MANUAL' as const, originalMs: 9000, currentMs: 1000 };
  expect(homeworkAlignment(manual, undefined, undefined, 9, 1)).toEqual(manual);
  expect(() => homeworkAlignment(manual, undefined, undefined, 8, 10)).toThrow();
  expect(() => homeworkAlignment(manual, undefined, undefined, 10, 0)).toThrow();
  expect(() => homeworkAlignment({ ...manual, bpm: 120 }, undefined, undefined)).toThrow();
  expect(() => homeworkAnchor({ startMs: -1 })).toThrow();
  expect(() => homeworkAnchor({ startMs: 1 }, 0)).toThrow();
  expect(() => homeworkAnchor({ startMs: 9000, endMs: 10000 }, 10)).not.toThrow();
});

test('only the two unresolved outcomes have an explicit next action', () => {
  expect(homeworkFollowUp('IMPROVED')).toBeNull();
  expect(homeworkFollowUp('NEEDS_PRACTICE')).toBe('SECTION');
  expect(homeworkFollowUp('UNDETERMINED')).toBe('IN_PERSON');
});
