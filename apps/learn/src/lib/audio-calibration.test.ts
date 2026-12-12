import { describe, expect, it } from 'vitest';
import {
  clearLatency,
  deviceKey,
  echoDelaysSec,
  gradeLoopback,
  readLatency,
  saveLatency,
  tapTimestampSec,
  verifiedLatency,
  type LatencyRecord,
  type LatencyStorage,
} from './audio-calibration';

function memoryStore(initial?: Record<string, string>): LatencyStorage & {
  map: Map<string, string>;
} {
  const map = new Map(Object.entries(initial ?? {}));
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

const record = (overrides: Partial<LatencyRecord> = {}): LatencyRecord => ({
  latencyMs: 42,
  spreadMs: 3,
  count: 8,
  method: 'ECHO',
  capture: 'WORKLET',
  sampleRate: 48000,
  measuredAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

it('逐拍评分只使用同一有线设备、采样率及收音方式的通过记录，重新校准后需再测', () => {
  const store = memoryStore();
  saveLatency(store, 'id', 'WIRED', record({ loopback: 'GOOD' }));
  const saved = readLatency(store, 'id', 'WIRED');
  expect(verifiedLatency(saved, 'WIRED', 'WORKLET', 48000)).toBe(0.042);
  expect(verifiedLatency(saved, 'BLUETOOTH')).toBeNull();
  expect(verifiedLatency(saved, 'WIRED', 'SCRIPT')).toBeNull();
  expect(verifiedLatency(saved, 'WIRED', 'WORKLET', 44100)).toBeNull();
  expect(verifiedLatency(record({ loopback: 'FAIR' }), 'WIRED')).toBeNull();
  saveLatency(store, 'id', 'WIRED', record());
  expect(verifiedLatency(readLatency(store, 'id', 'WIRED'), 'WIRED')).toBeNull();
});

describe('deviceKey', () => {
  const ua =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 NetType/WIFI Language/zh_CN MicroMessenger/8.0.44(0x18002c2a)';

  it('同机切换网络与语言后键不变', () => {
    const other = ua
      .replace('NetType/WIFI', 'NetType/4Gxx')
      .replace('Language/zh_CN', 'Language/en');
    expect(deviceKey(other)).toBe(deviceKey(ua));
    expect(deviceKey(ua.replace('(0x18002c2a)', '(0x18002e37)'))).toBe(deviceKey(ua));
  });

  it('不同设备键不同、格式稳定', () => {
    expect(deviceKey(ua)).toMatch(/^[0-9a-f]{8}$/);
    expect(deviceKey(ua + ' Extra')).not.toBe(deviceKey(ua));
    expect(deviceKey(ua)).toBe(deviceKey(ua));
  });
});

describe('延迟存储', () => {
  it('存、读、清', () => {
    const store = memoryStore();
    expect(readLatency(store, 'dev1', 'SPEAKER')).toBeNull();
    expect(saveLatency(store, 'dev1', 'SPEAKER', record())).toBe(true);
    expect(readLatency(store, 'dev1', 'SPEAKER')).toEqual(record());
    expect(readLatency(store, 'dev1', 'WIRED')).toBeNull();
    expect(clearLatency(store, 'dev1', 'SPEAKER')).toBe(true);
    expect(readLatency(store, 'dev1', 'SPEAKER')).toBeNull();
  });

  it('坏 JSON 与字段损坏的数据当没有', () => {
    const bad = memoryStore({ 'xm.audioLatency.v1': '{不是json' });
    expect(readLatency(bad, 'dev1', 'SPEAKER')).toBeNull();
    const wrong = memoryStore({
      'xm.audioLatency.v1': JSON.stringify({
        dev1: { SPEAKER: { latencyMs: '快' } },
      }),
    });
    expect(readLatency(wrong, 'dev1', 'SPEAKER')).toBeNull();
    expect(saveLatency(memoryStore(), 'dev1', 'SPEAKER', record({ latencyMs: -1 }))).toBe(false);
  });

  it('最多留 4 台设备，多了删最旧', () => {
    const store = memoryStore();
    for (let i = 1; i <= 5; i += 1) {
      expect(
        saveLatency(
          store,
          `dev${i}`,
          'SPEAKER',
          record({ measuredAt: `2026-12-0${i}T00:00:00.000Z` }),
        ),
      ).toBe(true);
    }
    expect(readLatency(store, 'dev1', 'SPEAKER')).toBeNull();
    expect(readLatency(store, 'dev5', 'SPEAKER')).not.toBeNull();
    const parsed = JSON.parse(store.map.get('xm.audioLatency.v1')!) as Record<string, unknown>;
    expect(Object.keys(parsed)).toHaveLength(4);
  });
});

describe('gradeLoopback', () => {
  it('命中不足 6 次一律 POOR', () => {
    expect(gradeLoopback([0, 0, 0, 0, 0]).grade).toBe('POOR');
    expect(gradeLoopback([null, null]).hits).toBe(0);
    expect(gradeLoopback([null, null]).meanMs).toBeNull();
  });

  it('边界：均值 10、标准差 5 为 GOOD', () => {
    // 8 个值：4 个 5、4 个 15 → 均值 10，样本标准差 = sqrt(8*25/7) ≈ 5.345，超出 5
    expect(gradeLoopback([5, 5, 5, 5, 15, 15, 15, 15]).grade).toBe('FAIR');
    expect(gradeLoopback([10, 10, 10, 10, 10, 10]).grade).toBe('GOOD');
    expect(gradeLoopback([10.1, 10.1, 10.1, 10.1, 10.1, 10.1]).grade).toBe('FAIR');
  });

  it('边界：均值 20、标准差 12 为 FAIR，再大为 POOR', () => {
    expect(gradeLoopback([20, 20, 20, 20, 20, 20]).grade).toBe('FAIR');
    expect(gradeLoopback([20.1, 20.1, 20.1, 20.1, 20.1, 20.1]).grade).toBe('POOR');
    expect(gradeLoopback([-10, -10, -10, -10, -10, -10]).grade).toBe('GOOD');
  });
});

describe('echoDelaysSec / tapTimestampSec', () => {
  it('每声取窗口内第一个起点', () => {
    expect(echoDelaysSec([1, 2], [1.04, 1.2, 2.3])).toEqual([
      0.040000000000000036, 0.2999999999999998,
    ]);
    expect(echoDelaysSec([1], [1.6])).toEqual([null]);
    expect(echoDelaysSec([1], [0.99])).toEqual([null]);
  });

  it('点按时间戳换算到 ctx 时钟', () => {
    // 事件在 performance 1000ms 处发生，回调里 ctx=10.5s、performance.now()=1200ms
    expect(tapTimestampSec(1000, 10.5, 1200)).toBeCloseTo(10.3, 10);
  });
});
