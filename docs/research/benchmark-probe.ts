// Static comparison samples for docs/15. Run from the repository root with
// pnpm --dir server exec tsx ../docs/research/benchmark-probe.ts
// Report both behaviors so a fix does not freeze a known discrepancy as expected output.
import { parseTimelineV1, samplePerformerAt } from '../../packages/timeline/src/index';
import { drillWarnings } from '../../apps/learn/src/components/studio/drill/drill-model';
import { homeworkAnchor } from '../../server/src/domain/courses/homework-rules';
import { alignmentOffset } from '../../apps/learn/src/lib/alignment';
import { timelineContent } from '../../server/src/domain/courses/timeline';
console.log('第 8 拍两人的横坐标、时间轴校验和预警，分别缺失与补齐中间点');
for (const complete of [false, true]) {
  const data = {
    bpm: 120,
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 8 },
      { id: 'C', count: 16 },
    ],
    tracks: {
      performers: [
        { id: '01', positions: { A: [-4, 0], ...(complete ? { B: [0, 0] } : {}), C: [4, 0] } },
        { id: '02', positions: { A: [0, 0], B: [0, 0], C: [0, 0] } },
      ],
    },
  };
  const t = parseTimelineV1(data);
  let valid = true;
  try {
    timelineContent([], data);
  } catch {
    valid = false;
  }
  console.log({
    complete,
    valid,
    points: t.performers.map((p) => samplePerformerAt(p, t.sets, 8).x),
    warnings: drillWarnings(t),
  });
}
console.log('模拟 10 秒素材，已知和未知时长的点评区间');
for (const [startMs, endMs] of [
  [7900, 9900],
  [8000, 10000],
  [9000, 11000],
  [9000, 10000],
]) {
  for (const duration of [10, null]) {
    let accepted = true;
    try {
      homeworkAnchor({ startMs, endMs }, duration);
    } catch {
      accepted = false;
    }
    console.log({ startMs, endMs, duration, accepted });
  }
}
console.log(
  '建议偏移毫秒，分别为晚 200 毫秒及没有合适起音',
  alignmentOffset([1.7], 0.5),
  alignmentOffset([0.9], 0.5),
);
