import { describe, expect, it } from 'vitest';
import { CsvFormatError, csvToTimeline, timelineToCsv } from './csv';
import { parseTimelineV1, samplePerformerAt } from './index';

const SAMPLE_CSV =
  'performer_id,section,set_id,set_counts,x,y\n' +
  'p1,PERCUSSION,A,0,-4,2\n' +
  'p2,BRASS,A,0,4,2\n' +
  'p1,PERCUSSION,B,8,-2,-1\n' +
  'p2,BRASS,B,8,2,-1\n' +
  'p1,PERCUSSION,C,8,0,-2\n' +
  'p2,BRASS,C,8,2,-2\n';

describe('csvToTimeline', () => {
  it('累加本段拍数成绝对拍号，落点与给定坐标一致', () => {
    const raw = csvToTimeline(SAMPLE_CSV, { bpm: 100 });
    const timeline = parseTimelineV1(raw);
    expect(timeline.sets).toEqual([
      { id: 'A', count: 0 },
      { id: 'B', count: 8 },
      { id: 'C', count: 16 },
    ]);
    expect(timeline.bpm).toBe(100);
    const p1 = timeline.performers.find((p) => p.id === 'p1')!;
    expect(samplePerformerAt(p1, timeline.sets, 0)).toMatchObject({ x: -4, z: 2 });
    expect(samplePerformerAt(p1, timeline.sets, 8)).toMatchObject({ x: -2, z: -1 });
    expect(samplePerformerAt(p1, timeline.sets, 16)).toMatchObject({ x: 0, z: -2 });
    // 中间按直线匀速插值
    expect(samplePerformerAt(p1, timeline.sets, 4)).toMatchObject({ x: -3, z: 0.5 });
    // 新转换的队员没有动作，由播放器默认原地踏步
    expect(p1.actions).toEqual([]);
    expect(samplePerformerAt(p1, timeline.sets, 4).activeClip).toBe('march_in_place');
  });

  it('只有一个 set（0 拍）时也能解析', () => {
    const timeline = parseTimelineV1(
      csvToTimeline('performer_id,section,set_id,set_counts,x,y\np1,GUARD,A,0,1.5,-2\n'),
    );
    expect(timeline.sets).toEqual([{ id: 'A', count: 0 }]);
    expect(timeline.totalBeats).toBeGreaterThanOrEqual(1);
    expect(samplePerformerAt(timeline.performers[0]!, timeline.sets, 0)).toMatchObject({
      x: 1.5,
      z: -2,
    });
  });

  it('引号字段里的逗号不拆列，CRLF 与 BOM 不影响表头', () => {
    const csv = '\uFEFFperformer_id,section,set_id,set_counts,x,y\r\n"p,1",PERCUSSION,A,0,0,0\r\n';
    const timeline = parseTimelineV1(csvToTimeline(csv));
    expect(timeline.performers[0]!.id).toBe('p,1');
  });
});

describe('往返一致', () => {
  it('CSV → 时间轴 → CSV → 时间轴，点位不变', () => {
    const first = parseTimelineV1(csvToTimeline(SAMPLE_CSV, { bpm: 100 }));
    const csvAgain = timelineToCsv(first);
    expect(csvAgain).toBe(SAMPLE_CSV);
    const second = parseTimelineV1(csvToTimeline(csvAgain, { bpm: 100 }));
    expect(second.sets).toEqual(first.sets);
    expect(second.performers).toEqual(first.performers);
    for (const set of second.sets) {
      for (const performer of second.performers) {
        const at = samplePerformerAt(performer, second.sets, set.count);
        const [x, y] = performer.positions[set.id]!;
        expect([at.x, at.z]).toEqual([x, y]);
      }
    }
  });

  it('小步步长 0.5715 米往返不丢精度', () => {
    const csv =
      'performer_id,section,set_id,set_counts,x,y\np1,BRASS,A,0,0.5715,1.143\np1,BRASS,B,16,1.7145,1.143\n';
    const timeline = parseTimelineV1(csvToTimeline(csv));
    expect(timelineToCsv(timeline)).toBe(csv);
  });

  it('timelineToCsv 对拍号重复的 set 报错', () => {
    const raw = csvToTimeline(SAMPLE_CSV);
    const broken = {
      ...(raw as object),
      sets: [
        { id: 'A', count: 0 },
        { id: 'B', count: 0 },
      ],
    };
    expect(() => timelineToCsv(parseTimelineV1(broken))).toThrow(CsvFormatError);
    expect(() => timelineToCsv(parseTimelineV1(broken))).toThrow('拍号');
  });
});

describe('带行号的错误', () => {
  const head = 'performer_id,section,set_id,set_counts,x,y\n';

  it('缺列时报第 1 行并写明应有的表头', () => {
    expect(() =>
      csvToTimeline('performer_id,section,set_id,set_counts,x\np1,BRASS,A,0,0\n'),
    ).toThrow('第 1 行');
    expect(() => csvToTimeline('performer_id,section,set_id,set_counts,x\n')).toThrow(
      'performer_id,section,set_id,set_counts,x,y',
    );
  });

  it('每行的列数不对时报该行行号', () => {
    expect(() => csvToTimeline(head + 'p1,BRASS,A,0,0,0\np2,BRASS,A,0,1\n')).toThrow('第 3 行');
  });

  it('坐标出界时报该行行号（场地默认 24×16 米）', () => {
    expect(() => csvToTimeline(head + 'p1,BRASS,A,0,13,0\n')).toThrow('第 2 行');
    expect(() => csvToTimeline(head + 'p1,BRASS,A,0,0,9\n')).toThrow('超出场地');
    // 边界上是允许的
    expect(() => csvToTimeline(head + 'p1,BRASS,A,0,12,8\n')).not.toThrow();
  });

  it('同一 set 拍数不一致时报冲突的那一行', () => {
    const csv = head + 'p1,BRASS,A,0,0,0\np1,BRASS,B,8,1,0\np2,BRASS,B,16,2,0\n';
    expect(() => csvToTimeline(csv)).toThrow('第 4 行');
    expect(() => csvToTimeline(csv)).toThrow('同一 set 必须一致');
  });

  it('第一个 set 不是 0 拍时报错', () => {
    expect(() => csvToTimeline(head + 'p1,BRASS,A,8,0,0\n')).toThrow('第一个 set');
    expect(() => csvToTimeline(head + 'p1,BRASS,A,8,0,0\n')).toThrow('第 2 行');
  });

  it('后续 set 本段 0 拍（与上一 set 拍号重复）时报错', () => {
    const csv = head + 'p1,BRASS,A,0,0,0\np1,BRASS,B,0,1,0\n';
    expect(() => csvToTimeline(csv)).toThrow('应大于 0');
  });

  it('同一 set 的行被拆开出现时报错', () => {
    const csv = head + 'p1,BRASS,A,0,0,0\np1,BRASS,B,8,1,0\np2,BRASS,A,0,2,0\n';
    expect(() => csvToTimeline(csv)).toThrow('第 4 行');
    expect(() => csvToTimeline(csv)).toThrow('写在一起');
  });

  it('坐标不是数字、拍数不是整数时报行号', () => {
    expect(() => csvToTimeline(head + 'p1,BRASS,A,0,abc,0\n')).toThrow('第 2 行');
    expect(() => csvToTimeline(head + 'p1,BRASS,A,0.5,0,0\n')).toThrow('整数');
  });

  it('同一队员声部不一致、同一 set 重复给点时报错', () => {
    expect(() => csvToTimeline(head + 'p1,BRASS,A,0,0,0\np1,GUARD,B,8,1,0\n')).toThrow('section');
    expect(() => csvToTimeline(head + 'p1,BRASS,A,0,0,0\np1,BRASS,A,0,1,0\n')).toThrow('重复');
  });

  it('空 CSV 和只有表头时报错并带行号', () => {
    expect(() => csvToTimeline('')).toThrow('第 1 行');
    expect(() => csvToTimeline(head)).toThrow('没有队员行');
  });
});
