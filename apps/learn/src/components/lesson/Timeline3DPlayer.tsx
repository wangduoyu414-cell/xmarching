'use client';

import {
  activeNarrationAt,
  beatMs,
  dirLabel,
  phaseLabel,
  type TimelineV1,
} from '@xmarching/timeline';
import type {
  AvatarCameraMode,
  AvatarStageController,
  DrillCameraMode,
  DrillStageController,
} from '@xmarching/timeline/stage3d';
import { clsx } from 'clsx';
import { CheckCircle2, HelpCircle, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DemoListener } from '@/lib/practice';
import { presentationSeconds } from '@/lib/live-presentation';
import { BeatPlayer } from './BeatPlayer';

const SPEEDS = [60, 80, 100] as const;

const AVATAR_CAMS: { key: AvatarCameraMode; label: string }[] = [
  { key: 'story', label: '分镜' },
  { key: 'front', label: '正面' },
  { key: 'side', label: '侧面' },
  { key: 'angle', label: '斜前' },
  { key: 'mirror', label: '镜像跟练' },
];

const DRILL_CAMS: { key: DrillCameraMode; label: string }[] = [
  { key: 'stands', label: '看台' },
  { key: 'top', label: '俯视' },
  { key: 'side', label: '侧面' },
  { key: 'me', label: '我的位置' },
];

function useMetronome(active: boolean) {
  const ctx = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!active) return;
    return () => {
      const audio = ctx.current;
      ctx.current = null;
      if (audio && audio.state !== 'closed') void audio.close().catch(() => undefined);
    };
  }, [active]);
  return useCallback((accent: boolean) => {
    try {
      ctx.current ??= new AudioContext();
      const audio = ctx.current;
      if (audio.state === 'suspended') void audio.resume();
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'triangle';
      osc.frequency.value = accent ? 1568 : 1046;
      const now = audio.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(accent ? 0.3 : 0.18, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      osc.connect(gain).connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    } catch {
      // 浏览器未启用音频时静默
    }
  }, []);
}

/**
 * 3D 虚拟示范员 / 多人 3D 队形 / 预备拍自测统一播放器（WP1.9 / FR-56）：
 * 动态加载 Three.js 舞台引擎；若设备不支持 WebGL 自动平滑回退到平面拍点播放器。
 */
export function Timeline3DPlayer({
  timeline,
  mode,
  onProgress,
  externalSec,
  externalAt,
  onDemo,
  externalPlaying,
}: {
  timeline: TimelineV1;
  mode: 'AVATAR_3D' | 'DRILL_3D' | 'QUIZ';
  onProgress: (positionSec: number) => void;
  externalSec?: number;
  externalAt?: number;
  onDemo?: DemoListener;
  externalPlaying?: boolean;
}) {
  const isDrill = mode === 'DRILL_3D' || (mode !== 'AVATAR_3D' && timeline.performers.length > 1);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const avatarCtrl = useRef<AvatarStageController | null>(null);
  const drillCtrl = useRef<DrillStageController | null>(null);

  const [webglFailed, setWebglFailed] = useState(false);
  const [beat, setBeat] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(100);
  const [metro, setMetro] = useState(true);
  const [avatarCam, setAvatarCam] = useState<AvatarCameraMode>('story');
  const [drillCam, setDrillCam] = useState<DrillCameraMode>('stands');
  const [mySpot, setMySpot] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [checkedQuiz, setCheckedQuiz] = useState<Record<string, boolean>>({});
  const click = useMetronome(playing && metro && !webglFailed);

  const total = Math.max(1, timeline.totalBeats);
  const lastBeatIndex = useRef(-1);
  const beatRef = useRef(0);
  const secAt = useCallback((b: number) => (b * 60) / timeline.bpm, [timeline.bpm]);

  const isLiveSynced = externalSec != null;
  const shownBeat = beat;
  const activePlaying = isLiveSynced ? Boolean(externalPlaying) && beat < total : playing;

  useEffect(() => {
    if (!onDemo || webglFailed) return;
    onDemo({ playing, durationSec: secAt(total), bpm: timeline.bpm });
    return () => onDemo({ playing: false });
  }, [onDemo, playing, secAt, total, timeline.bpm, webglFailed]);

  // 3D 和无 WebGL 的平面拍点共用同一时钟，跳到后台再回来时也按时间戳对齐。
  useEffect(() => {
    if (externalSec == null) return;
    let frame = 0;
    let previous = -1;
    const origin = externalAt ?? Date.now();
    const step = (now: number) => {
      const sec = presentationSeconds(
        externalSec,
        !!externalPlaying,
        origin,
        Date.now(),
        secAt(total),
      );
      const next = Math.min(total, (sec * timeline.bpm) / 60);
      beatRef.current = next;
      avatarCtrl.current?.setBeat(next);
      drillCtrl.current?.setBeat(next);
      if (previous < 0 || now - previous > 50 || next >= total) {
        setBeat(next);
        previous = now;
      }
      if (externalPlaying && sec < secAt(total)) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [externalAt, externalSec, externalPlaying, secAt, total, timeline.bpm]);

  // 挂载 Three.js 3D 舞台
  useEffect(() => {
    const el = stageRef.current;
    if (!el || webglFailed) return;
    let cancelled = false;
    void import('@xmarching/timeline/stage3d')
      .then((mod) => {
        if (cancelled || !el) return;
        try {
          if (isDrill) {
            drillCtrl.current = mod.createDrillStage(el, timeline, () => setDrillCam('free'));
            drillCtrl.current.setBeat(beatRef.current);
          } else {
            avatarCtrl.current = mod.createAvatarStage(el, timeline, () => setAvatarCam('free'));
            avatarCtrl.current.setBeat(beatRef.current);
          }
        } catch {
          setWebglFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled) setWebglFailed(true);
      });
    return () => {
      cancelled = true;
      avatarCtrl.current?.dispose();
      avatarCtrl.current = null;
      drillCtrl.current?.dispose();
      drillCtrl.current = null;
    };
  }, [timeline, isDrill, webglFailed]);

  // 高帧率节拍时钟驱动 3D 姿势/队形与节拍器（3D 舞台 60fps 渲染，React UI 仅节流 ~10Hz / 整拍更新）
  useEffect(() => {
    if (!playing || isLiveSynced || webglFailed) return;
    let raf = 0;
    let last = performance.now();
    let lastUiSync = last;
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const beatsPerSec = (timeline.bpm * (speed / 100)) / 60;
      const next = beatRef.current + dt * beatsPerSec;
      if (next >= total) {
        beatRef.current = total;
        setBeat(total);
        setPlaying(false);
        avatarCtrl.current?.setBeat(total);
        drillCtrl.current?.setBeat(total);
        onProgress(secAt(total));
        return;
      }
      beatRef.current = next;
      avatarCtrl.current?.setBeat(next);
      drillCtrl.current?.setBeat(next);

      const bIdx = Math.floor(next + 1e-6);
      const beatChanged = bIdx !== lastBeatIndex.current;
      if (beatChanged) {
        lastBeatIndex.current = bIdx;
        const beatObj = timeline.sheet.beats[Math.min(bIdx, timeline.sheet.beats.length - 1)];
        if (metro) click((beatObj?.count ?? 1) === 1);
        if (bIdx > 0 && bIdx % 8 === 0) onProgress(secAt(bIdx));
      }
      if (beatChanged || now - lastUiSync >= 90) {
        lastUiSync = now;
        setBeat(next);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [
    playing,
    isLiveSynced,
    webglFailed,
    speed,
    timeline.bpm,
    timeline.sheet.beats,
    total,
    metro,
    click,
    onProgress,
    secAt,
  ]);

  const seekBeat = (val: number) => {
    const clamped = Math.max(0, Math.min(total, val));
    beatRef.current = clamped;
    lastBeatIndex.current = Math.floor(clamped);
    setBeat(clamped);
    avatarCtrl.current?.setBeat(clamped);
    drillCtrl.current?.setBeat(clamped);
  };

  const togglePlay = () => {
    if (beatRef.current >= total - 0.05) seekBeat(0);
    if (!playing && metro) {
      lastBeatIndex.current = Math.floor(beatRef.current);
      click(true);
    }
    setPlaying(!playing);
  };

  if (webglFailed) {
    return (
      <div className="space-y-4">
        <BeatPlayer
          sheet={timeline.sheet}
          onProgress={onProgress}
          onDemo={onDemo}
          externalBeat={isLiveSynced ? shownBeat : undefined}
          externalPlaying={activePlaying}
        />
        {timeline.quizCues.length > 0 && (
          <QuizSection
            cues={timeline.quizCues}
            answers={answers}
            checked={checkedQuiz}
            onSelect={(id, idx) => setAnswers((prev) => ({ ...prev, [id]: idx }))}
            onCheck={(id) => {
              setCheckedQuiz((prev) => ({ ...prev, [id]: true }));
              onProgress(secAt(total));
            }}
          />
        )}
      </div>
    );
  }

  const currentIdx = Math.min(timeline.sheet.beats.length - 1, Math.max(0, Math.floor(shownBeat)));
  const currentBeat = timeline.sheet.beats[currentIdx];
  const narration = activeNarrationAt(timeline.narration, shownBeat);
  const actionLine = [dirLabel(currentBeat?.dir), phaseLabel(currentBeat?.phase)]
    .filter(Boolean)
    .join(' · ');
  const totalSec = Math.round((total * beatMs(timeline.bpm, speed)) / 1000);
  const elapsedSec = Math.round((shownBeat * beatMs(timeline.bpm, speed)) / 1000);
  const finished = shownBeat >= total - 0.05 && !activePlaying;

  return (
    <div className="space-y-4">
      <div className="card overflow-hidden bg-white">
        <div className="relative h-[22rem] w-full bg-[#e9eff2] sm:h-[26rem]">
          <div ref={stageRef} className="size-full" />

          {/* 视角切换条 */}
          <div className="absolute left-3 top-3 right-20 flex flex-wrap gap-1.5">
            {isDrill
              ? DRILL_CAMS.map((cam) => (
                  <button
                    key={cam.key}
                    type="button"
                    onClick={() => {
                      setDrillCam(cam.key);
                      drillCtrl.current?.setCamera(cam.key);
                    }}
                    className={clsx(
                      'min-h-9 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-colors',
                      drillCam === cam.key
                        ? 'bg-navy text-white'
                        : 'bg-white/95 text-ink hover:bg-white',
                    )}
                  >
                    {cam.label}
                  </button>
                ))
              : AVATAR_CAMS.map((cam) => (
                  <button
                    key={cam.key}
                    type="button"
                    onClick={() => {
                      setAvatarCam(cam.key);
                      avatarCtrl.current?.setCamera(cam.key);
                    }}
                    className={clsx(
                      'min-h-9 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-colors',
                      avatarCam === cam.key
                        ? 'bg-navy text-white'
                        : 'bg-white/95 text-ink hover:bg-white',
                    )}
                  >
                    {cam.label}
                  </button>
                ))}
          </div>

          {/* 拍号徽章 */}
          <div className="absolute right-3 top-3 flex size-14 flex-col items-center justify-center rounded-full bg-white/95 shadow-sm">
            <span
              className={clsx(
                'font-num text-2xl font-bold leading-none',
                (currentBeat?.count ?? 1) === 1 ? 'text-zhu' : 'text-navy',
              )}
            >
              {currentBeat?.count ?? 1}
            </span>
            <span className="mt-0.5 font-num text-[10px] text-muted">{timeline.meter}</span>
          </div>

          {!isDrill && avatarCam === 'mirror' && (
            <span className="absolute bottom-3 left-3 rounded-full bg-navy/80 px-3 py-1 text-xs text-white">
              镜像跟练：示范员与你同侧
            </span>
          )}
        </div>

        {/* 队形位置选择器（仅多人队形） */}
        {isDrill && timeline.performers.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface/50 px-4 py-2 text-xs">
            <span className="font-semibold text-muted">我的位置：</span>
            {timeline.performers.map((pf, idx) => (
              <button
                key={pf.id}
                type="button"
                onClick={() => {
                  setMySpot(idx);
                  drillCtrl.current?.setMySpot(idx);
                }}
                className={clsx(
                  'min-h-9 rounded-[3px] px-3 py-1.5 font-num font-semibold',
                  mySpot === idx ? 'bg-navy text-white' : 'border border-line bg-white text-ink',
                )}
              >
                {pf.id.toUpperCase()} · {pf.section}
              </button>
            ))}
          </div>
        )}

        {/* Set 关键队形快捷跳转 */}
        {timeline.sets.length > 1 && !isLiveSynced && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-line bg-white px-4 py-2 text-xs">
            <span className="font-semibold text-muted">关键队形：</span>
            {timeline.sets.map((s) => {
              const active = Math.abs(shownBeat - s.count) < 0.75;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    seekBeat(s.count);
                  }}
                  className={clsx(
                    'min-h-8 rounded-[3px] px-2.5 py-1 font-num font-semibold transition-colors',
                    active
                      ? 'bg-teng text-navy'
                      : 'border border-line bg-surface/60 text-navy hover:border-navy',
                  )}
                >
                  Set {s.id} · {s.count === 0 ? '起点' : `第 ${s.count} 拍末`}
                </button>
              );
            })}
          </div>
        )}

        {/* 口令、旁白与播放控制 */}
        <div className="space-y-3 px-4 py-4">
          <div className="rounded-[3px] border border-line bg-surface/60 px-3.5 py-2.5 text-sm">
            <p className="font-semibold text-navy">
              {currentBeat?.title || (isDrill ? '队形行进' : '基本功跟练')}
              {actionLine ? ` · ${actionLine}` : ''}
            </p>
            {narration && <p className="mt-1 text-xs text-muted">{narration}</p>}
          </div>

          <div>
            <input
              type="range"
              min={0}
              max={total}
              step={0.05}
              value={shownBeat}
              disabled={isLiveSynced}
              onChange={(e) => {
                setPlaying(false);
                seekBeat(Number(e.target.value));
              }}
              aria-label="时间轴（拍）"
              className="w-full accent-[var(--color-navy)]"
            />
            <div className="mt-1 flex justify-between font-num text-xs text-faint">
              <span>
                第 {Math.min(total, Math.floor(shownBeat) + 1)} / {total} 拍
              </span>
              <span>
                {elapsedSec}s / {totalSec}s · {Math.round((timeline.bpm * speed) / 100)} BPM
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isLiveSynced}
              onClick={togglePlay}
              aria-label={activePlaying ? '暂停' : finished ? '重播' : '播放'}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-navy text-white active:scale-95 disabled:opacity-60"
            >
              {activePlaying ? (
                <Pause aria-hidden="true" className="size-5" />
              ) : finished ? (
                <RotateCcw aria-hidden="true" className="size-5" />
              ) : (
                <Play aria-hidden="true" className="size-5 translate-x-0.5" />
              )}
            </button>
            <div
              role="group"
              aria-label="播放速度"
              className="flex flex-1 rounded-[3px] shadow-[inset_0_0_0_1px_var(--color-line-strong)]"
            >
              {SPEEDS.map((val) => (
                <button
                  key={val}
                  type="button"
                  disabled={isLiveSynced}
                  aria-pressed={speed === val}
                  onClick={() => setSpeed(val)}
                  className={clsx(
                    'h-10 flex-1 font-num text-xs font-semibold first:rounded-l-[3px] last:rounded-r-[3px]',
                    speed === val ? 'bg-navy text-white' : 'text-navy',
                  )}
                >
                  {val}%
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={isLiveSynced}
              onClick={() => setMetro((m) => !m)}
              aria-pressed={metro && !isLiveSynced}
              aria-label="节拍器"
              className="grid size-10 shrink-0 place-items-center rounded-[3px] text-navy shadow-[inset_0_0_0_1px_var(--color-line-strong)]"
            >
              {metro && !isLiveSynced ? (
                <Volume2 aria-hidden="true" className="size-4" />
              ) : (
                <VolumeX aria-hidden="true" className="size-4" />
              )}
            </button>
          </div>
          <p className="text-xs text-faint">
            {(!isDrill && avatarCam === 'mirror') || (isDrill && drillCam === 'me')
              ? '当前为跟练锁定视角，切换其他视角后可拖动旋转 3D 画面；'
              : '拖动 3D 画面可自由旋转视角；'}
            场地尺寸 {timeline.field.width} × {timeline.field.depth} {timeline.field.unit}。
          </p>
        </div>
      </div>

      {timeline.quizCues.length > 0 && (
        <QuizSection
          cues={timeline.quizCues}
          answers={answers}
          checked={checkedQuiz}
          onSelect={(id, idx) => setAnswers((prev) => ({ ...prev, [id]: idx }))}
          onCheck={(id) => {
            setCheckedQuiz((prev) => ({ ...prev, [id]: true }));
            onProgress(secAt(total));
          }}
        />
      )}
    </div>
  );
}

function QuizSection({
  cues,
  answers,
  checked,
  onSelect,
  onCheck,
}: {
  cues: TimelineV1['quizCues'];
  answers: Record<string, number>;
  checked: Record<string, boolean>;
  onSelect: (id: string, idx: number) => void;
  onCheck: (id: string) => void;
}) {
  return (
    <section className="card space-y-4 p-4 text-sm">
      <div className="flex items-center gap-2">
        <HelpCircle aria-hidden="true" className="size-4 text-navy" />
        <h3 className="title text-base text-navy">预备拍与随堂自测</h3>
      </div>
      <p className="text-xs text-muted">
        以下为答案公开的随堂练习题，帮助确认节奏与动作要领，不用于证书考试。
      </p>
      {cues.map((q) => {
        const picked = answers[q.id];
        const done = Boolean(checked[q.id]);
        const correct = picked === q.correctIndex;
        return (
          <div key={q.id} className="rounded-[3px] border border-line bg-surface/50 p-3.5">
            <p className="font-semibold text-ink">{q.question}</p>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              {q.options.map((opt, idx) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onSelect(q.id, idx)}
                  className={clsx(
                    'rounded-[3px] border px-3 py-2 text-left text-sm transition-colors',
                    picked === idx
                      ? 'border-navy bg-navy font-semibold text-white'
                      : 'border-line bg-white text-ink hover:border-navy',
                  )}
                >
                  {String.fromCharCode(65 + idx)}. {opt}
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                disabled={picked === undefined}
                onClick={() => onCheck(q.id)}
                className="btn btn-flag btn-sm disabled:opacity-50"
              >
                核对答案
              </button>
              {done && (
                <span
                  className={clsx(
                    'inline-flex items-center gap-1 text-xs font-semibold',
                    correct ? 'text-lv-deep' : 'text-zhu',
                  )}
                >
                  <CheckCircle2 aria-hidden="true" className="size-4" />
                  {correct ? '回答正确' : `正确答案：${String.fromCharCode(65 + q.correctIndex)}`}
                </span>
              )}
            </div>
            {done && q.explanation && (
              <p className="mt-2 rounded-[3px] bg-white px-3 py-2 text-xs leading-relaxed text-muted">
                {q.explanation}
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}
