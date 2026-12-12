import { describe, expect, it } from 'vitest';
import {
  latestAttempts,
  mediaMs,
  nextToReview,
  PLAYBACK_RATES,
  savedRate,
  saveRate,
} from './review-flow';
import { anchorActive } from './shapes';

it('分组时每人每个作业只保留最新一版，优先复核重交，不把首交退回重复算入待办', () => {
  const old = {
    id: 'a',
    userId: '1',
    homeworkId: 'h',
    status: 'RETURNED',
    attempt: 1,
    submittedAt: '01',
  };
  const retry = { ...old, id: 'b', status: 'SUBMITTED', attempt: 2, submittedAt: '03' };
  const first = { ...old, id: 'c', status: 'SUBMITTED', userId: '2', submittedAt: '02' };
  const another = { ...old, id: 'd', homeworkId: 'other' };
  const records = latestAttempts([first, retry, old, another]);
  expect(records.map((row) => row.id)).toEqual(['b', 'c', 'd']);
  expect(nextToReview(records, old)).toBe('b');
  expect(nextToReview(records, retry)).toBe('c');
});

describe('mediaMs：标注时间按媒体时间计，不受倍速影响', () => {
  it('秒换成整数毫秒，异常值记为 0', () => {
    expect(mediaMs(0)).toBe(0);
    expect(mediaMs(12.3456)).toBe(12346);
    expect(mediaMs(Number.NaN)).toBe(0);
    expect(mediaMs(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it.each(PLAYBACK_RATES)('%s× 下点“在这里点评”，学生端 1× 播到同一拍时正好显示', (rate) => {
    // 从 1 秒处开始播，墙钟过了 4 秒：媒体只前进 4 × rate 秒
    const startedAt = 1;
    const wallSeconds = 4;
    const currentTime = startedAt + wallSeconds * rate;
    const startMs = mediaMs(currentTime);
    expect(startMs).toBe(Math.round((startedAt + wallSeconds * rate) * 1000));
    const anchor = { startMs, endMs: startMs + 2000 };
    // 学生端 1× 播放：媒体时间就是播放进度
    expect(anchorActive(anchor, startMs)).toBe(true);
    expect(anchorActive(anchor, startMs + 2000)).toBe(true);
    expect(anchorActive(anchor, startMs - 1)).toBe(false);
    // 如果误用墙钟时间（1 秒 + 4 秒），慢放时标注会偏到后面
    if (rate < 1) expect(anchorActive(anchor, (startedAt + wallSeconds) * 1000 + 2001)).toBe(false);
  });
});

describe('savedRate / saveRate：连着批下一份时沿用速度', () => {
  const memory = () => {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };
  };

  it('存过三档之一就取回来，没存过是 1×', () => {
    const storage = memory();
    expect(savedRate(storage)).toBe(1);
    saveRate(storage, 0.75);
    expect(savedRate(storage)).toBe(0.75);
    saveRate(storage, 0.5);
    expect(savedRate(storage)).toBe(0.5);
  });

  it('不在三档里的速度（浏览器自带菜单选的 1.5×）不存，也不会取出来', () => {
    const storage = memory();
    saveRate(storage, 0.5);
    saveRate(storage, 1.5);
    expect(savedRate(storage)).toBe(0.5);
    storage.setItem('xm.review.playbackRate', '2');
    expect(savedRate(storage)).toBe(1);
  });

  it('存储不可用（隐私模式、服务端）时不报错，按 1×', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(savedRate(broken)).toBe(1);
    expect(() => saveRate(broken, 0.5)).not.toThrow();
    expect(savedRate(undefined)).toBe(1);
    expect(() => saveRate(undefined, 0.5)).not.toThrow();
  });
});

describe('nextToReview：同一作业按交上来的先后找下一份待点评', () => {
  const at = (minute: number) => `2026-12-10T08:${String(minute).padStart(2, '0')}:00.000Z`;
  const s = (id: string, status: string, minute: number) => ({
    id,
    status,
    submittedAt: at(minute),
  });
  // 服务端按交上来的时间倒序给，这里故意打乱
  const items = [
    s('c', 'SUBMITTED', 30),
    s('a', 'GRADED', 10),
    s('d', 'RETURNED', 40),
    s('b', 'SUBMITTED', 20),
    s('e', 'SUBMITTED', 50),
  ];
  const current = (id: string) => items.find((x) => x.id === id)!;

  it('取当前这份之后的第一份待点评，跳过已评分、已退回的', () => {
    expect(nextToReview(items, current('b'))).toBe('c');
    expect(nextToReview(items, current('c'))).toBe('e');
    expect(nextToReview(items, current('a'))).toBe('b');
    expect(nextToReview(items, current('d'))).toBe('e');
  });

  it('后面没有了就从最早的找起，跳过的不会落下', () => {
    expect(nextToReview(items, current('e'))).toBe('b');
  });

  it('当前这份不在列表里（列表只取了待点评、或刚评完）时按它交上来的时间接着找', () => {
    const onlyPending = items.filter((x) => x.status === 'SUBMITTED' && x.id !== 'c');
    expect(nextToReview(onlyPending, { id: 'c', submittedAt: at(30) })).toBe('e');
    expect(nextToReview(onlyPending, { id: 'z', submittedAt: at(59) })).toBe('b');
  });

  it('同一时刻交的按编号定先后，不会来回跳', () => {
    const same = [s('x2', 'SUBMITTED', 5), s('x1', 'SUBMITTED', 5), s('x3', 'SUBMITTED', 5)];
    expect(nextToReview(same, same[1])).toBe('x2');
    expect(nextToReview(same, same[0])).toBe('x3');
    expect(nextToReview(same, same[2])).toBe('x1');
  });

  it('都批完了返回 null', () => {
    expect(nextToReview([s('a', 'GRADED', 1), s('b', 'SUBMITTED', 2)], current('b'))).toBeNull();
    expect(nextToReview([], current('b'))).toBeNull();
  });
});
