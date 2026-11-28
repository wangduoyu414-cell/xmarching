import { homeworkAnchor, homeworkExpiry } from '../src/domain/courses/homework-rules';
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
