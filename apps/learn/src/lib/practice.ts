export type PracticeDemo = {
  playing: boolean;
  durationSec?: number;
  bpm?: number;
  practiceBpm?: number;
};
export type DemoListener = (demo: PracticeDemo) => void;

export function practiceTempo(bpm: number, speedPercent: number) {
  return Number(((bpm * speedPercent) / 100).toFixed(3));
}

export function practiceTarget(demo: PracticeDemo, lessonSec?: number): number {
  for (const duration of [demo.durationSec, lessonSec]) {
    if (duration && Number.isFinite(duration) && duration > 0) return duration;
  }
  return 60;
}

export function practiceReport(seconds: number, target: number, consentId?: string) {
  const duration = Number.isFinite(seconds) ? Math.max(0, Math.min(86400, seconds)) : 0;
  const completion = Math.min(
    100,
    Math.round((100 * duration) / practiceTarget({ playing: false, durationSec: target })),
  );
  return {
    kind: 'POSE' as const,
    completion,
    score: completion,
    metrics: [{ key: 'durationSeconds', value: String(Math.floor(duration * 1000) / 1000) }],
    ...(consentId ? { consentId } : {}),
  };
}

/** 以单调时钟累计摄像头与示范同时工作、页面可见的时间。 */
export function practiceClock() {
  let seconds = 0;
  let since: number | null = null;
  return (nowMs: number, camera: boolean, demo: boolean, visible: boolean) => {
    if (since !== null) seconds += Math.max(0, nowMs - since) / 1000;
    since = camera && demo && visible ? nowMs : null;
    return seconds;
  };
}
