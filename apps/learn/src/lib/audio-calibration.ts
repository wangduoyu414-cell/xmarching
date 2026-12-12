import { meanSd } from './rhythm';

export const AUDIO_LATENCY_KEY = 'xm.audioLatency.v1';
export const OUTPUT_ROUTES = ['SPEAKER', 'WIRED', 'BLUETOOTH'] as const;
export type OutputRoute = (typeof OUTPUT_ROUTES)[number];
export type CaptureMode = 'WORKLET' | 'SCRIPT';

export type LatencyRecord = {
  latencyMs: number;
  spreadMs: number;
  count: number;
  method: 'ECHO' | 'TAP';
  capture: CaptureMode | null;
  sampleRate: number;
  measuredAt: string;
  loopback?: 'GOOD' | 'FAIR' | 'POOR';
};

type LatencyDatabase = Record<string, Partial<Record<OutputRoute, LatencyRecord>>>;

export type LatencyStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** 去掉网络、语言和微信构建号等易变片段，同一台手机切换 WiFi / 4G 后键不变。 */
export function deviceKey(userAgent: string): string {
  const normalized = userAgent
    .replace(/(MicroMessenger\/[^\s()]+)\(0x[\da-f]+\)/gi, '$1')
    .replace(/\s*(?:NetType|Language|ABI)\/[^\s;)]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  let hash = 0x811c9dc5;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validLatencyRecord(value: unknown): LatencyRecord | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.latencyMs !== 'number' ||
    !Number.isFinite(value.latencyMs) ||
    value.latencyMs < 0 ||
    typeof value.spreadMs !== 'number' ||
    !Number.isFinite(value.spreadMs) ||
    value.spreadMs < 0 ||
    typeof value.count !== 'number' ||
    !Number.isInteger(value.count) ||
    value.count < 1 ||
    (value.method !== 'ECHO' && value.method !== 'TAP') ||
    (value.capture !== null && value.capture !== 'WORKLET' && value.capture !== 'SCRIPT') ||
    typeof value.sampleRate !== 'number' ||
    !Number.isFinite(value.sampleRate) ||
    value.sampleRate <= 0 ||
    typeof value.measuredAt !== 'string' ||
    !Number.isFinite(Date.parse(value.measuredAt))
  ) {
    return null;
  }
  return {
    latencyMs: value.latencyMs,
    spreadMs: value.spreadMs,
    count: value.count,
    method: value.method,
    capture: value.capture,
    sampleRate: value.sampleRate,
    measuredAt: value.measuredAt,
    ...(value.loopback === 'GOOD' || value.loopback === 'FAIR' || value.loopback === 'POOR'
      ? { loopback: value.loopback }
      : {}),
  };
}

/** 仅对通过同一收音路径回环自测的有线耳机显示早晚和评分。 */
export function verifiedLatency(
  record: LatencyRecord | null,
  route: OutputRoute,
  capture?: CaptureMode,
  sampleRate?: number,
) {
  if (
    route !== 'WIRED' ||
    record?.method !== 'ECHO' ||
    record.loopback !== 'GOOD' ||
    !record.capture ||
    record.latencyMs > 500 ||
    record.count < LOOPBACK_THRESHOLDS.minHits ||
    (capture && capture !== record.capture) ||
    (sampleRate && sampleRate !== record.sampleRate)
  )
    return null;
  return record.latencyMs / 1000;
}

function readDatabase(store: LatencyStorage): LatencyDatabase {
  try {
    const raw = store.getItem(AUDIO_LATENCY_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const database: LatencyDatabase = {};
    for (const [device, routes] of Object.entries(parsed)) {
      if (!isRecord(routes)) continue;
      const validRoutes: Partial<Record<OutputRoute, LatencyRecord>> = {};
      for (const route of OUTPUT_ROUTES) {
        const record = validLatencyRecord(routes[route]);
        if (record) validRoutes[route] = record;
      }
      if (Object.keys(validRoutes).length > 0) database[device] = validRoutes;
    }
    return database;
  } catch {
    return {};
  }
}

export function readLatency(
  store: LatencyStorage,
  device: string,
  route: OutputRoute,
): LatencyRecord | null {
  return readDatabase(store)[device]?.[route] ?? null;
}

function latestMeasuredAt(routes: Partial<Record<OutputRoute, LatencyRecord>>): number {
  return Math.max(
    0,
    ...OUTPUT_ROUTES.map((route) => {
      const measuredAt = routes[route]?.measuredAt;
      return measuredAt ? Date.parse(measuredAt) : 0;
    }),
  );
}

/** 最多保留四台设备；超出时按各设备最近一次测量时间删除最旧设备。 */
export function saveLatency(
  store: LatencyStorage,
  device: string,
  route: OutputRoute,
  record: LatencyRecord,
): boolean {
  const valid = validLatencyRecord(record);
  if (!valid || !device) return false;
  try {
    const database = readDatabase(store);
    database[device] = { ...database[device], [route]: valid };
    const retained = Object.entries(database)
      .sort(([, left], [, right]) => latestMeasuredAt(right) - latestMeasuredAt(left))
      .slice(0, 4);
    store.setItem(AUDIO_LATENCY_KEY, JSON.stringify(Object.fromEntries(retained)));
    return true;
  } catch {
    return false;
  }
}

export function clearLatency(store: LatencyStorage, device: string, route: OutputRoute): boolean {
  try {
    const database = readDatabase(store);
    const routes = database[device];
    if (!routes) return true;
    delete routes[route];
    if (Object.keys(routes).length === 0) delete database[device];
    if (Object.keys(database).length === 0) store.removeItem(AUDIO_LATENCY_KEY);
    else store.setItem(AUDIO_LATENCY_KEY, JSON.stringify(database));
    return true;
  } catch {
    return false;
  }
}

// 摸底后由负责人调整。
export const LOOPBACK_THRESHOLDS = {
  minHits: 6,
  goodMeanAbsMs: 10,
  goodSdMs: 5,
  fairMeanAbsMs: 20,
  fairSdMs: 12,
} as const;

export function gradeLoopback(offsetsMs: readonly (number | null)[]): {
  grade: 'GOOD' | 'FAIR' | 'POOR';
  hits: number;
  meanMs: number | null;
  sdMs: number;
} {
  const hits = offsetsMs.filter(
    (value): value is number => value !== null && Number.isFinite(value),
  );
  const { mean, sd } = meanSd(hits);
  let grade: 'GOOD' | 'FAIR' | 'POOR' = 'POOR';
  if (hits.length >= LOOPBACK_THRESHOLDS.minHits && mean !== null) {
    const absoluteMean = Math.abs(mean);
    if (absoluteMean <= LOOPBACK_THRESHOLDS.goodMeanAbsMs && sd <= LOOPBACK_THRESHOLDS.goodSdMs) {
      grade = 'GOOD';
    } else if (
      absoluteMean <= LOOPBACK_THRESHOLDS.fairMeanAbsMs &&
      sd <= LOOPBACK_THRESHOLDS.fairSdMs
    ) {
      grade = 'FAIR';
    }
  }
  return { grade, hits: hits.length, meanMs: mean, sdMs: sd };
}

/** 每声取发声后 windowSec 内第一个起点，得到每声延迟（秒）；没有回声记 null。 */
export function echoDelaysSec(
  clickTimesSec: readonly number[],
  onsetTimesSec: readonly number[],
  windowSec = 0.5,
): (number | null)[] {
  return clickTimesSec.map((click) => {
    for (const onset of onsetTimesSec) {
      if (onset >= click && onset <= click + windowSec) return onset - click;
    }
    return null;
  });
}

/**
 * 把 pointerdown 的 event.timeStamp 换算到 AudioContext 时钟：
 * 在点按回调里取 ctx.currentTime 与 performance.now() 的差，再加到事件时间戳上。
 */
export function tapTimestampSec(
  eventTimeStampMs: number,
  ctxCurrentTimeSec: number,
  performanceNowMs: number,
): number {
  return eventTimeStampMs / 1000 + (ctxCurrentTimeSec - performanceNowMs / 1000);
}
