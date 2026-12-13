'use client';
import { Mic } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { verifiedLatency, type OutputRoute } from '@/lib/audio-calibration';
import { gradeBeat, RHYTHM_RULE as rule, rhythmReport } from '@/lib/rhythm';
import { readRoute, runRhythm } from '@/lib/rhythm-session';
import { useSessionPause } from '@/lib/session';
type Result = Awaited<ReturnType<typeof runRhythm>>;

export function RhythmPractice({
  tempo,
  practiceBpm,
  playing,
  onSave,
  saving,
  saved,
  onReset,
}: {
  tempo?: number;
  practiceBpm?: number;
  playing: boolean;
  onSave: (report: ReturnType<typeof rhythmReport>) => void;
  saving: boolean;
  saved: boolean;
  onReset: () => void;
}) {
  // 只在主动选速时切换。播放器随后调速不能改写本轮采集和结果所用的 BPM。
  const [bpm, setBpm] = useState(tempo ?? 80);
  const [route, setRoute] = useState<OutputRoute>('SPEAKER');
  const [working, setWorking] = useState(false);
  const [beat, setBeat] = useState(-1);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const full = verifiedLatency(readRoute(route), route) !== null;
  const cancel = useCallback(() => {
    if (!abort.current) return;
    abort.current.abort();
    abort.current = null;
    setWorking(false);
    setBeat(-1);
    setError('本轮已停止。请暂停示范，保持页面打开再试一次。');
  }, []);
  useSessionPause(cancel);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) cancel();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', cancel);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', cancel);
      abort.current?.abort();
      abort.current = null;
    };
  }, [cancel]);
  useEffect(() => {
    if (playing && abort.current) abort.current.abort();
  }, [playing]);
  async function start() {
    if (abort.current || playing) return;
    const controller = new AbortController();
    abort.current = controller;
    setError('');
    setResult(null);
    onReset();
    setWorking(true);
    try {
      const data = await runRhythm(bpm, route, controller.signal, setBeat);
      if (!controller.signal.aborted) setResult(data);
    } catch (e) {
      if (abort.current === controller)
        setError(
          e instanceof DOMException
            ? '收音中断，请检查麦克风权限并暂停示范。'
            : e instanceof Error
              ? e.message
              : '收音未完成，请重试。',
        );
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setWorking(false);
        setBeat(-1);
      }
    }
  }
  const report = result?.kind === 'FULL' ? rhythmReport(result.offsetsMs, bpm) : null;
  const chooseTempo = (next: number) => {
    if (bpm === next) return;
    setBpm(next);
    setResult(null);
    setError('');
    onReset();
  };
  return (
    <>
      {tempo != null && practiceBpm != null && (
        <fieldset disabled={working || saving} className="flex flex-wrap gap-2">
          <legend className="mb-2 text-sm font-semibold">自测速度 · {bpm} BPM</legend>
          <button
            type="button"
            aria-pressed={bpm === tempo}
            onClick={() => chooseTempo(tempo)}
            className={bpm === tempo ? 'btn btn-navy' : 'btn btn-ghost'}
          >
            课时原速 {tempo} BPM
          </button>
          {practiceBpm !== tempo ? (
            <button
              type="button"
              aria-pressed={bpm === practiceBpm}
              onClick={() => chooseTempo(practiceBpm)}
              className={bpm === practiceBpm ? 'btn btn-navy' : 'btn btn-ghost'}
            >
              沿用练速 {practiceBpm} BPM
            </button>
          ) : (
            <span className="self-center text-xs text-muted">当前练速与原速相同</span>
          )}
        </fieldset>
      )}
      <fieldset disabled={working || saving} className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-semibold">
          选择收听方式{tempo == null && ' · 默认 80 BPM'}
        </legend>
        {(
          [
            ['SPEAKER', '没戴耳机'],
            ['WIRED', '有线耳机'],
            ['BLUETOOTH', '蓝牙耳机'],
          ] as const
        ).map(([value, label]) => (
          <button
            type="button"
            key={value}
            aria-pressed={route === value}
            className={route === value ? 'btn btn-navy btn-sm' : 'btn btn-ghost btn-sm'}
            onClick={() => {
              setRoute(value);
              setResult(null);
              setError('');
              onReset();
            }}
          >
            {label}
          </button>
        ))}
      </fieldset>
      <p className="text-sm leading-relaxed text-muted">
        {full
          ? '已通过有线耳机回环自测。先安静半秒，听完 4 声预备拍，再跟着节拍敲 8 下。'
          : '静音拍只测稳定度。先安静半秒，听完 4 声预备拍，跟着屏幕敲 8 下。正式拍不出声，结果仅在本机显示。'}
        {!full && (
          <>
            {' '}
            逐拍评分需有线耳机通过
            <Link href="/device-check" className="font-semibold underline">
              延迟校准和回环自测
            </Link>
            。
          </>
        )}
      </p>
      {working && (
        <div
          key={beat}
          className="rounded bg-navy p-3 text-center font-num text-2xl text-teng motion-safe:animate-[beat-pop_0.2s_ease]"
        >
          {beat < 0
            ? '请保持安静'
            : beat < 4
              ? '预备 ' + (beat + 1) + ' / 4'
              : '敲击 ' + (beat - 3) + ' / 8'}
        </div>
      )}
      <button
        type="button"
        disabled={saving || (playing && !working)}
        onClick={working ? cancel : () => void start()}
        className="btn btn-flag btn-sm disabled:opacity-50"
      >
        <Mic className="size-4" aria-hidden="true" />
        {working ? '停止本轮' : playing ? '请先暂停示范' : full ? '开始逐拍评测' : '开始静音拍'}
      </button>
      {error && (
        <p role="status" className="text-zhu-text">
          {error}
        </p>
      )}
      {result?.kind === 'SILENT' && (
        <p className="rounded bg-surface p-3 leading-relaxed">
          {result.stability ? (
            <>
              检测到 {result.stability.count} 次击打，间隔波动 {result.stability.sdMs.toFixed(1)}{' '}
              毫秒。
              {Math.abs(result.stability.deltaBpm) < 0.5
                ? '与目标速度一致。'
                : '比目标' +
                  (result.stability.deltaBpm > 0 ? '快' : '慢') +
                  Math.round(Math.abs(result.stability.deltaBpm)) +
                  ' BPM。'}
              {result.stability.count !== 8 && '击打次数与目标不符，建议再试一次。'}
            </>
          ) : (
            '至少需要 3 次击打才能估计稳定度。请靠近麦克风再试。'
          )}
        </p>
      )}
      {result?.kind === 'FULL' && report && (
        <>
          <FullResult result={result} bpm={bpm} />
          {report.completion > 0 && !saved && (
            <button
              type="button"
              className="btn btn-navy btn-sm"
              disabled={saving}
              onClick={() => onSave(report)}
            >
              {saving ? '保存中…' : '保存结果'}
            </button>
          )}
        </>
      )}
    </>
  );
}

function FullResult({ result, bpm }: { result: Extract<Result, { kind: 'FULL' }>; bpm: number }) {
  const report = rhythmReport(result.offsetsMs, bpm);
  const counts = new Map<string, number>();
  for (const x of result.offsetsMs) {
    const label = gradeBeat(x).label;
    counts.set(label, 1 + (counts.get(label) ?? 0));
  }
  return (
    <div className="space-y-2 rounded bg-surface px-3 py-3">
      <p className="font-semibold">
        8 拍里 {Array.from(counts, ([label, count]) => count + ' 拍' + label).join('，')} ·{' '}
        {report.score} 分
      </p>
      <ol>
        {result.offsetsMs.map((v, i) => (
          <li
            key={i}
            className="grid grid-cols-[5rem_1fr_4.5rem] items-center gap-1 py-1 text-caption"
          >
            <span>
              第 {i + 1} 拍 · {gradeBeat(v).label}
            </span>
            <div className="relative h-2.5 rounded bg-white">
              <span className="absolute left-1/2 h-full w-px bg-navy" />
              {v !== null && (
                <span
                  className="absolute h-full min-w-px bg-qing"
                  style={{
                    width: (Math.abs(v) * bpm) / 600 + '%',
                    ...(v < 0 ? { right: '50%' } : { left: '50%' }),
                  }}
                />
              )}
            </div>
            <span className="text-right font-num text-sm text-navy">
              {v === null ? '—' : (v > 0 ? '+' : '') + Math.round(v) + ' ms'}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-caption">
        平均偏差 {report.metrics.find((m) => m.key === 'meanOffsetMs')?.value ?? '—'} ms · 多余击打{' '}
        {result.extra} 次。负值偏早，正值偏晚。
      </p>
      <p className="text-caption leading-relaxed text-muted">
        偏差不超过 {rule.exactMs} ms 得 {rule.exact} 分，至 {rule.closeMs} ms 得 {rule.close}{' '}
        分，更远得 {rule.far} 分，漏拍 {rule.missed} 分。取 8 拍平均值，未保存原录音。
      </p>
    </div>
  );
}
