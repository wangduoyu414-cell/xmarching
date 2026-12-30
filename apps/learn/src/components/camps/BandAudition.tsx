'use client';
import { useEffect, useRef, useState } from 'react';
import { auditionWindow, compareAlignmentMarkers } from '@/lib/band-audition';

type Track = {
  id: string;
  displayName: string;
  offsetMs: number;
  suggestedOffsetMs?: number | null;
  status: string;
};
export function BandAudition({
  tracks,
  bpm,
  edits,
}: {
  tracks: Track[];
  bpm?: number;
  edits: Record<string, { offsetMs: string; gain: string }>;
}) {
  const [referenceId, setReferenceId] = useState('');
  const [trackId, setTrackId] = useState('');
  const available = tracks.filter((t) => t.status !== 'WITHDRAWN');
  const reference = available.find((t) => t.id === referenceId);
  const track = available.find((t) => t.id === trackId && t.id !== referenceId);
  if (available.length < 2) return null;
  return (
    <section className="mt-3 rounded border border-line p-3 text-sm">
      <h4 className="font-semibold">参考轨 · 首尾八拍对照</h4>
      <p className="mt-1 text-xs text-muted">
        从当前可试听分轨中选择两轨。试听仅在本机比较；保存参数后才影响合成。
        双轨粗听可能受设备缓冲影响，精确差异请用下方同拍时间标注核对。
      </p>
      <div className="my-2 grid grid-cols-2 gap-2">
        <select
          aria-label="参考轨"
          className="h-11 min-w-0 bg-surface"
          value={referenceId}
          onChange={(e) => setReferenceId(e.target.value)}
        >
          <option value="">选择参考轨</option>
          {available.map((t) => (
            <option key={t.id} value={t.id}>
              {t.displayName} · {t.id.slice(-4)}
            </option>
          ))}
        </select>
        <select
          aria-label="对照轨"
          className="h-11 min-w-0 bg-surface"
          value={trackId}
          onChange={(e) => setTrackId(e.target.value)}
        >
          <option value="">选择对照轨</option>
          {available
            .filter((t) => t.id !== referenceId)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.displayName} · {t.id.slice(-4)}
              </option>
            ))}
        </select>
      </div>
      {reference && track && (
        <Comparison
          key={`${reference.id}:${track.id}`}
          reference={reference}
          track={track}
          bpm={bpm}
          manual={edits[track.id]?.offsetMs ?? String(track.offsetMs)}
        />
      )}
    </section>
  );
}

function Comparison({
  reference,
  track,
  bpm,
  manual,
}: {
  reference: Track;
  track: Track;
  bpm?: number;
  manual: string;
}) {
  const ref = useRef<HTMLAudioElement>(null),
    candidate = useRef<HTMLAudioElement>(null);
  const until = useRef(0);
  const [ready, setReady] = useState(false),
    [message, setMessage] = useState('');
  const [durations, setDurations] = useState({ reference: 0, track: 0 });
  const pause = () => {
    ref.current?.pause();
    candidate.current?.pause();
  };
  useEffect(() => {
    const a = ref.current,
      b = candidate.current;
    return () => {
      a?.pause();
      b?.pause();
    };
  }, []);
  useEffect(() => {
    ref.current?.pause();
    candidate.current?.pause();
  }, [reference.offsetMs, track.suggestedOffsetMs, manual]);
  const loaded = () => {
    const referenceDuration = ref.current?.duration ?? 0,
      trackDuration = candidate.current?.duration ?? 0;
    setReady(Boolean(referenceDuration && trackDuration));
    setDurations({ reference: referenceDuration, track: trackDuration });
  };
  const play = async (offsetMs: number, tail: boolean) => {
    pause();
    const a = ref.current,
      b = candidate.current;
    if (!a || !b) return;
    const range = auditionWindow({
      bpm: bpm ?? NaN,
      referenceDuration: a.duration,
      trackDuration: b.duration,
      referenceOffsetMs: reference.offsetMs,
      offsetMs,
      tail,
    });
    if (!range) {
      setMessage('需要有效速度及至少八拍共同音频，请先核对素材。');
      return;
    }
    a.currentTime = range.referenceStart;
    b.currentTime = range.trackStart;
    until.current = range.trackStart + range.seconds;
    a.volume = 0.5;
    b.volume = 0.5;
    setMessage(`${tail ? '末尾' : '开头'}八拍 · 对照轨偏移 ${offsetMs} ms`);
    try {
      await Promise.all([a.play(), b.play()]);
    } catch {
      pause();
      setMessage('试听无法播放，请重新核对分轨权限或设备。');
    }
  };
  const modes = [
    { label: '原始', offset: 0 },
    ...(track.suggestedOffsetMs == null
      ? []
      : [{ label: '建议', offset: track.suggestedOffsetMs }]),
    { label: '手调', offset: manual.trim() ? Number(manual) : NaN },
  ];
  const failure = () => {
    pause();
    setReady(false);
    setMessage('音频不可读，请刷新分轨并重验权限。');
  };
  return (
    <div>
      <audio
        ref={ref}
        src={`/api/v1/cloud-band-tracks/${reference.id}/media`}
        preload="metadata"
        onLoadedMetadata={loaded}
        onError={failure}
      />
      <audio
        ref={candidate}
        src={`/api/v1/cloud-band-tracks/${track.id}/media`}
        preload="metadata"
        onLoadedMetadata={loaded}
        onError={failure}
        onTimeUpdate={() => {
          if (candidate.current && candidate.current.currentTime >= until.current) pause();
        }}
        onEnded={pause}
      />
      <div className="flex flex-wrap gap-2">
        {modes.map((mode) => (
          <span key={mode.label} className="inline-flex gap-2">
            {[false, true].map((tail) => (
              <button
                key={`${mode.label}:${tail}`}
                className="btn btn-ghost btn-sm"
                disabled={!ready || !Number.isInteger(mode.offset) || Math.abs(mode.offset) > 5000}
                onClick={() => void play(mode.offset, tail)}
              >
                {mode.label} · {tail ? '末八拍' : '首八拍'}
              </button>
            ))}
          </span>
        ))}
        <button className="btn btn-ghost btn-sm" onClick={pause}>
          停止
        </button>
      </div>
      <p role="status" className="mt-2 text-xs text-muted">
        {message || '参考轨沿用已保存偏移；原始指对照轨偏移为零。首尾差异需人工核对。'}
      </p>
      {ready && (
        <AlignmentMarkers
          referenceDuration={durations.reference}
          trackDuration={durations.track}
          referenceOffsetMs={reference.offsetMs}
        />
      )}
    </div>
  );
}

function AlignmentMarkers({
  referenceDuration,
  trackDuration,
  referenceOffsetMs,
}: {
  referenceDuration: number;
  trackDuration: number;
  referenceOffsetMs: number;
}) {
  const [marks, setMarks] = useState({
    referenceHead: '',
    trackHead: '',
    referenceTail: '',
    trackTail: '',
  });
  const [confirmed, setConfirmed] = useState(false);
  const [tolerance, setTolerance] = useState('50');
  const fields = [
    ['referenceHead', '参考轨首部同拍'],
    ['trackHead', '对照轨首部同拍'],
    ['referenceTail', '参考轨尾部同拍'],
    ['trackTail', '对照轨尾部同拍'],
  ] as const;
  const filled =
    Object.values(marks).every((value) => value.trim() !== '') && tolerance.trim() !== '';
  const result =
    confirmed && filled
      ? compareAlignmentMarkers({
          referenceHead: Number(marks.referenceHead),
          trackHead: Number(marks.trackHead),
          referenceTail: Number(marks.referenceTail),
          trackTail: Number(marks.trackTail),
          referenceDuration,
          trackDuration,
          referenceOffsetMs,
          toleranceMs: Number(tolerance),
        })
      : null;
  return (
    <details className="mt-3 border-t border-line pt-2">
      <summary className="xm-disclosure cursor-pointer font-semibold">
        手工核对：整体偏移还是首尾漂移
      </summary>
      <p className="my-2 text-xs text-muted">
        在原分轨播放器里找出两轨首部同一拍、尾部同一拍，填入各自时间（秒）。
        以下只计算人工标记，不分析音频，也不改动建议或手调。
      </p>
      <div className="grid grid-cols-2 gap-2">
        {fields.map(([key, label]) => (
          <label key={key} className="text-xs">
            {label}
            <input
              type="number"
              min="0"
              step="0.001"
              className="mt-1 h-10 w-full bg-surface px-2"
              value={marks[key]}
              onChange={(e) => {
                setMarks((previous) => ({ ...previous, [key]: e.target.value }));
                setConfirmed(false);
              }}
            />
          </label>
        ))}
      </div>
      <label className="mt-2 block text-xs">
        首尾偏移差容差（毫秒）
        <input
          type="number"
          min="0"
          step="1"
          className="ml-2 h-10 w-20 bg-surface px-2"
          value={tolerance}
          onChange={(e) => setTolerance(e.target.value)}
        />
      </label>
      <label className="my-2 flex gap-2 text-xs">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        我已确认两组标记分别对应两轨的同一拍。
      </label>
      {confirmed && !result && (
        <p role="status" className="text-xs text-zhu">
          请填完整有效时间：尾部须晚于首部，且不能超出原片时长。
        </p>
      )}
      {result && (
        <div role="status" className="space-y-1 text-xs">
          <p>
            首部所需偏移 {result.headOffsetMs} ms · 尾部所需偏移 {result.tailOffsetMs} ms。
          </p>
          <p>
            首尾偏移差 {result.driftMs} ms；对照轨两点间时长比参考轨
            {result.spanDifferencePercent >= 0 ? '长' : '短'}{' '}
            {Math.abs(result.spanDifferencePercent).toFixed(2)}%。
          </p>
          <p className="font-semibold">
            {result.kind === 'OFFSET'
              ? '在所选容差内，这两点可由整体偏移近似对齐。'
              : '整体偏移难以同时对齐这两点。请复核速度漂移、剪切或标注误差。'}
          </p>
        </div>
      )}
    </details>
  );
}
