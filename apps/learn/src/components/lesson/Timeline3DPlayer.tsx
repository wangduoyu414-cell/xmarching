'use client';

import {
  activeNarrationAt,
  beatMs,
  createSeatTrack,
  dirLabel,
  phaseLabel,
  stageModeOf,
  stageRole,
  stageLabel,
  nextQuizCue,
  type TimelineV1,
} from '@xmarching/timeline';
import type {
  AvatarCameraMode,
  AvatarStageController,
  DrillCameraMode,
  DrillStageController,
} from '@xmarching/timeline/stage3d';
import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import {
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import { observePlaybackArea } from '@/lib/media-budget';
import { SessionPaused } from '@/lib/session';
import { practiceTempo, type DemoListener } from '@/lib/practice';
import { lessonCueSeats, lessonCuePage, lessonStartBeat } from '@/lib/lesson-cues';
import { LessonCueSheet, SeatMotion, SeatPicker, seatText } from './LessonCueSheet';
import { presentationSeconds } from '@/lib/live-presentation';
import {
  CueMarkers,
  InteractionPanel,
  useLessonInteractions,
  type ReportLesson,
} from './LessonInteractions';
import { BeatPlayer } from './BeatPlayer';
import { playerKey } from './player-key';
import { PlayerRange } from './PlayerRange';
import ui from './Player.module.css';

const SPEEDS = [60, 80, 100] as const;

const AVATAR_CAMS: { key: AvatarCameraMode; label: string }[] = [
  { key: 'story', label: '分镜' },
  { key: 'front', label: '正面' },
  { key: 'side', label: '侧面' },
  { key: 'angle', label: '斜前' },
  { key: 'mirror', label: '镜像' },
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
  cueContext,
  targetBeat,
  reviewTarget,
  resumeAt,
  assignmentLink,
}: {
  timeline: TimelineV1;
  mode: 'AVATAR_3D' | 'DRILL_3D' | 'QUIZ';
  onProgress: ReportLesson;
  externalSec?: number;
  externalAt?: number;
  onDemo?: DemoListener;
  externalPlaying?: boolean;
  cueContext?: string;
  targetBeat?: number | null;
  reviewTarget?: boolean;
  resumeAt?: number;
  assignmentLink?: (beat: number) => React.ReactNode;
}) {
  const isDrill = stageModeOf(mode, timeline.performers.length) === 'drill';
  const playbackArea = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const avatarCtrl = useRef<AvatarStageController | null>(null);
  const drillCtrl = useRef<DrillStageController | null>(null);

  const [webglFailed, setWebglFailed] = useState(false);
  const [beat, setBeat] = useState(() =>
    externalSec == null ? lessonStartBeat(timeline, resumeAt, targetBeat) : 0,
  );
  const [playing, setPlaying] = useState(false);
  const sessionPaused = useContext(SessionPaused);
  if (sessionPaused && playing) setPlaying(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(100);
  const [metro, setMetro] = useState(true);
  const [avatarCam, setAvatarCam] = useState<AvatarCameraMode>('story');
  const [drillCam, setDrillCam] = useState<DrillCameraMode>('stands');
  const [selection, setSelection] = useState<{ id: string; context: string } | null>(null);
  // 编辑预览每次改坐标都会重新解析课件，按唯一席位编号延续选择。
  const context = cueContext ?? 'preview';
  const seats = useMemo(() => {
    if (!isDrill) return [];
    const ids = new Set(lessonCueSeats(timeline));
    return timeline.performers.flatMap(({ id, section }, index) => {
      if (!ids.has(id)) return [];
      const label = /^p\d+$/.test(id) && !ids.has(id.toUpperCase()) ? id.toUpperCase() : id;
      return [{ id, section, index, label }];
    });
  }, [timeline, isDrill]);
  const seat =
    selection?.context === context ? seats.find((s) => s.id === selection.id) : undefined;
  const track = useMemo(
    () => (seat ? createSeatTrack(timeline, timeline.performers[seat.index]) : undefined),
    [seat, timeline],
  );
  if (selection && !seat) {
    setSelection(null);
    if (drillCam === 'me') setDrillCam('stands');
  }
  const selectSeat = (id: string) => {
    const next = seats.find((s) => s.id === id);
    setSelection(next ? { id, context } : null);
    if (!next && drillCam === 'me') {
      setDrillCam('stands');
      drillCtrl.current?.setCamera('stands');
    }
  };
  const click = useMetronome(playing && metro && externalSec == null);

  const total = Math.max(1, timeline.totalBeats);
  const lastBeatIndex = useRef(-1);
  const beatRef = useRef(beat);
  const secAt = useCallback((b: number) => (b * 60) / timeline.bpm, [timeline.bpm]);

  const isLiveSynced = externalSec != null;
  const shownBeat = beat;
  const durationMs = secAt(total) * 1000;
  const practice = useLessonInteractions(
    isLiveSynced ? undefined : timeline,
    secAt(beat) * 1000,
    durationMs,
    onProgress,
  );
  const { report, solved, quizCues } = practice;
  const activePlaying =
    !sessionPaused && (isLiveSynced ? Boolean(externalPlaying) && beat < total : playing);

  useEffect(() => {
    if (!onDemo || isLiveSynced) return;
    onDemo({
      playing,
      durationSec: secAt(total),
      bpm: timeline.bpm,
      practiceBpm: practiceTempo(timeline.bpm, speed),
    });
    return () => onDemo({ playing: false });
  }, [onDemo, playing, secAt, total, timeline.bpm, speed, isLiveSynced]);

  // 3D 和无 WebGL 的平面拍点共用同一时钟，跳到后台再回来时也按时间戳对齐。
  useEffect(() => {
    const area = playbackArea.current;
    if (externalSec == null || sessionPaused || !area) return;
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
      if (
        previous < 0 ||
        now - previous > 50 ||
        next >= total ||
        Math.floor(next) !== lastBeatIndex.current
      ) {
        lastBeatIndex.current = Math.floor(next);
        setBeat(next);
        previous = now;
      }
      if (externalPlaying && sec < secAt(total)) frame = requestAnimationFrame(step);
    };
    const stop = observePlaybackArea(area, (visible) => {
      cancelAnimationFrame(frame);
      previous = -1;
      if (visible) frame = requestAnimationFrame(step);
    });
    return () => {
      stop();
      cancelAnimationFrame(frame);
    };
  }, [externalAt, externalSec, externalPlaying, secAt, total, timeline.bpm, sessionPaused]);

  // 舞台加载期间也能选择席位、切换镜头和调速。加载完成时应用最新状态。
  const initializeStage = useEffectEvent(() => {
    const stage = drillCtrl.current;
    if (stage) {
      stage.setMySpot(seat?.index ?? null, seat?.label);
      stage.setPlaying(activePlaying);
      stage.setCamera(drillCam === 'me' && !seat ? 'stands' : drillCam);
      stage.setBeat(beatRef.current);
    }
    avatarCtrl.current?.setCamera(avatarCam);
    avatarCtrl.current?.setBeat(beatRef.current);
  });
  const onSpotPick = useEffectEvent((index: number) => {
    const next = seats.find((s) => s.index === index);
    if (next) selectSeat(next.id);
  });
  useEffect(() => {
    drillCtrl.current?.setMySpot(seat?.index ?? null, seat?.label);
  }, [seat]);
  useEffect(() => {
    drillCtrl.current?.setPlaying(activePlaying);
  }, [activePlaying]);

  // 挂载 Three.js 3D 舞台
  useEffect(() => {
    const el = stageRef.current;
    if (!el || webglFailed) return;
    let cancelled = false;
    const lost = () => {
      if (!cancelled) setWebglFailed(true);
    };
    el.addEventListener('webglcontextlost', lost, true);
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(
            (entries) => {
              if (entries.some((entry) => entry.isIntersecting)) load();
            },
            { rootMargin: '160px 0px' },
          );
    let started = false;
    const load = () => {
      if (cancelled || started) return;
      started = true;
      observer?.disconnect();
      void import('@xmarching/timeline/stage3d')
        .then((mod) => {
          if (cancelled || !el) return;
          try {
            if (isDrill) {
              drillCtrl.current = mod.createDrillStage(
                el,
                timeline,
                () => setDrillCam('free'),
                seats.length ? (index) => onSpotPick(index) : undefined,
              );
            } else {
              avatarCtrl.current = mod.createAvatarStage(el, timeline, () => setAvatarCam('free'));
            }
            initializeStage();
          } catch {
            setWebglFailed(true);
          }
        })
        .catch(() => {
          if (!cancelled) setWebglFailed(true);
        });
    };
    if (observer) observer.observe(el);
    else load();
    return () => {
      cancelled = true;
      observer?.disconnect();
      el.removeEventListener('webglcontextlost', lost, true);
      avatarCtrl.current?.dispose();
      avatarCtrl.current = null;
      drillCtrl.current?.dispose();
      drillCtrl.current = null;
    };
  }, [timeline, isDrill, webglFailed, seats.length]);

  // 高帧率节拍时钟驱动 3D 姿势/队形与节拍器（3D 舞台 60fps 渲染，React UI 仅节流 ~10Hz / 整拍更新）
  useEffect(() => {
    const area = playbackArea.current;
    if (!playing || isLiveSynced || !area) return;
    let raf = 0;
    let last = performance.now();
    let lastUiSync = last;
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const beatsPerSec = (timeline.bpm * (speed / 100)) / 60;
      const next = beatRef.current + dt * beatsPerSec;
      const question = nextQuizCue(quizCues, next >= total ? Infinity : secAt(next) * 1000, solved);
      if (question) {
        const stop = Math.min(
          total,
          Math.max(beatRef.current, (question.atMs * timeline.bpm) / 60000),
        );
        beatRef.current = stop;
        setBeat(stop);
        avatarCtrl.current?.setBeat(stop);
        drillCtrl.current?.setBeat(stop);
        setPlaying(false);
        report(secAt(stop));
        return;
      }
      if (next >= total) {
        beatRef.current = total;
        setBeat(total);
        setPlaying(false);
        avatarCtrl.current?.setBeat(total);
        drillCtrl.current?.setBeat(total);
        // 自然播完与服务端时间轴秒数一致，避免短课的不足一秒丢掉完成进度。
        report(Math.ceil(secAt(total)));
        return;
      }
      beatRef.current = next;
      avatarCtrl.current?.setBeat(next);
      drillCtrl.current?.setBeat(next);

      const bIdx = Math.floor(next);
      const beatChanged = bIdx !== lastBeatIndex.current;
      if (beatChanged) {
        lastBeatIndex.current = bIdx;
        const beatObj = timeline.sheet.beats[Math.min(bIdx, timeline.sheet.beats.length - 1)];
        if (metro) click((beatObj?.count ?? 1) === 1);
        if (bIdx > 0 && bIdx % 8 === 0) report(secAt(bIdx));
      }
      if (beatChanged || now - lastUiSync >= 90) {
        lastUiSync = now;
        setBeat(next);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const stop = observePlaybackArea(area, (visible) => {
      if (visible) return;
      cancelAnimationFrame(raf);
      setPlaying(false);
      setBeat(beatRef.current);
      report(secAt(beatRef.current));
    });
    return () => {
      stop();
      cancelAnimationFrame(raf);
    };
  }, [
    playing,
    isLiveSynced,
    speed,
    timeline.bpm,
    timeline.sheet.beats,
    total,
    metro,
    click,
    report,
    solved,
    quizCues,
    secAt,
  ]);

  const seekBeat = (val: number) => {
    practice.clearFeedback();
    const clamped = Math.max(0, Math.min(total, val));
    beatRef.current = clamped;
    lastBeatIndex.current = Math.floor(clamped);
    setBeat(clamped);
    avatarCtrl.current?.setBeat(clamped);
    drillCtrl.current?.setBeat(clamped);
  };

  const togglePlay = () => {
    practice.clearFeedback();
    if (playing) {
      setPlaying(false);
      setBeat(beatRef.current);
      report(secAt(beatRef.current));
      return;
    }
    if (beatRef.current >= total) seekBeat(0);
    if (metro) {
      lastBeatIndex.current = Math.floor(beatRef.current);
      click(timeline.sheet.beats[lastBeatIndex.current]?.count === 1);
    }
    setPlaying(true);
  };

  const currentIdx = Math.min(timeline.sheet.beats.length - 1, Math.max(0, Math.floor(shownBeat)));
  const currentBeat = timeline.sheet.beats[currentIdx];
  const narration = activeNarrationAt(timeline.narration, shownBeat);
  const actionLine = [dirLabel(currentBeat?.dir), phaseLabel(currentBeat?.phase)]
    .filter(Boolean)
    .join(' · ');
  const totalSec = Math.round((total * beatMs(timeline.bpm, speed)) / 1000);
  const elapsedSec = Math.round((shownBeat * beatMs(timeline.bpm, speed)) / 1000);
  const finished = shownBeat >= total && !activePlaying;

  const { count, from } = lessonCuePage(shownBeat, total);
  const seekPaused = (position: number) => {
    if (isLiveSynced) return;
    setPlaying(false);
    seekBeat(position);
  };
  const stepBeat = (delta: number) => seekPaused(Math.floor(beatRef.current) + delta);
  const cameras = isDrill
    ? DRILL_CAMS.map(({ key, label }) => ({
        key,
        label,
        active: drillCam === key,
        select: () => {
          setDrillCam(key);
          drillCtrl.current?.setCamera(key);
        },
      }))
    : AVATAR_CAMS.map(({ key, label }) => ({
        key,
        label,
        active: avatarCam === key,
        select: () => {
          setAvatarCam(key);
          avatarCtrl.current?.setCamera(key);
        },
      }));
  const ticks = total <= 96 ? 1 : Math.ceil(total / 768) * 8;
  const majorTicks = total <= 96 ? 8 : ticks;
  const sets = timeline.sets.filter((s) => s.count <= total);
  return (
    <div className="min-w-0 space-y-4">
      <div
        role="group"
        aria-label="拍点播放器"
        aria-keyshortcuts={isLiveSynced ? undefined : 'Space K ArrowLeft ArrowRight'}
        tabIndex={isLiveSynced ? undefined : 0}
        onKeyDown={(event) => {
          if (isLiveSynced) return;
          const key = playerKey(event);
          if (key === ' ' || key === 'k') togglePlay();
          else if (key === 'arrowleft' || key === 'arrowright')
            stepBeat(key === 'arrowleft' ? -1 : 1);
          else return;
          event.preventDefault();
        }}
        className="@container overflow-hidden bg-white shadow-lift focus-visible:outline-navy lg:rounded-card [&_button:enabled]:cursor-pointer"
      >
        <div ref={playbackArea} className={ui.timelineArea} data-timeline-area="">
          {webglFailed ? (
            <BeatPlayer sheet={timeline.sheet} index={currentIdx} playing={activePlaying} />
          ) : (
            <div className="relative h-[22rem] w-full bg-[#e9eff2] sm:h-[26rem] lg:h-[clamp(20rem,53dvh,31rem)]">
              <div
                ref={stageRef}
                className={clsx(
                  'size-full',
                  isDrill && ui.field,
                  !isDrill && avatarCam !== 'mirror' && 'cursor-grab active:cursor-grabbing',
                )}
              />
              <div
                role="group"
                aria-label="示范视角"
                className={clsx(
                  ui.cameras,
                  'absolute left-3 top-3 flex max-w-[calc(100%-4.75rem)]',
                )}
              >
                {cameras.map(({ key, label, active, select }) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={active}
                    disabled={key === 'me' && !seat}
                    title={
                      key === 'me'
                        ? seat
                          ? '跟随 ' + seatText(seat)
                          : '请先选择席位'
                        : key === 'top'
                          ? '俯视全场，点选队员'
                          : label
                    }
                    onClick={select}
                    className="min-h-11 min-w-0 whitespace-nowrap px-2.5 text-xs font-semibold focus-visible:z-10 disabled:cursor-not-allowed @min-[22rem]:text-caption @min-[32rem]:px-3 @min-[32rem]:text-sm"
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div
                data-downbeat={(currentBeat?.count ?? 1) === 1}
                className={clsx(
                  ui.beat,
                  'pointer-events-none absolute right-3 top-3 flex size-12 flex-col items-center justify-center rounded-full font-num tabular-nums sm:size-14',
                )}
              >
                <span className="text-[1.375rem] leading-none sm:text-2xl sm:leading-none">
                  {currentBeat?.count ?? 1}
                </span>
                <span className="mt-0.5 text-xs leading-none">{timeline.meter}</span>
              </div>
              {(isDrill || avatarCam === 'mirror') && (
                <span
                  className={clsx(
                    'pointer-events-none absolute bottom-2.5 left-3 max-w-[85%] truncate rounded-[3px] bg-navy-deep/85 px-2 py-1 text-xs font-semibold text-white',
                    isDrill && '@min-[32rem]:hidden',
                  )}
                >
                  {isDrill ? seatText(seat) : '镜像跟练 · 示范员与你同侧'}
                </span>
              )}
            </div>
          )}

          <div
            className={clsx(
              ui.deck,
              'px-4 py-3 font-num text-sm font-semibold tabular-nums text-white lg:py-2.5 [&_:focus-visible]:outline-teng',
            )}
          >
            <div className="flex items-center justify-between gap-2 whitespace-nowrap text-caption @min-[22rem]:text-sm @min-[32rem]:text-base">
              <span className={ui.readout}>
                第 <strong>{count}</strong> <span>/ {total}</span> 拍
              </span>
              {isDrill && (
                <span className="hidden min-w-0 truncate text-sm text-white @min-[32rem]:block">
                  {seatText(seat)}
                </span>
              )}
              <span className={ui.readout}>
                <span className="text-white">{elapsedSec}s</span> / {totalSec}s ·{' '}
                <span className="text-white">{practiceTempo(timeline.bpm, speed)} BPM</span>
              </span>
            </div>
            <PlayerRange
              max={total}
              step={0.05}
              value={shownBeat}
              disabled={isLiveSynced}
              onChange={(e) => seekPaused(Number(e.target.value))}
              onKeyDown={(event) => {
                if (
                  event.ctrlKey ||
                  event.altKey ||
                  event.metaKey ||
                  event.shiftKey ||
                  event.nativeEvent.isComposing
                )
                  return;
                const delta =
                  event.key === 'ArrowLeft' || event.key === 'ArrowDown'
                    ? -1
                    : event.key === 'ArrowRight' || event.key === 'ArrowUp'
                      ? 1
                      : event.key === 'PageUp'
                        ? 8
                        : event.key === 'PageDown'
                          ? -8
                          : 0;
                if (!delta) return;
                event.preventDefault();
                stepBeat(delta);
              }}
              aria-label="时间轴（拍）"
              title="左右键逐拍，Page Up 和 Page Down 每次跳 8 拍"
              aria-valuetext={
                shownBeat >= total
                  ? '第 ' + total + ' 拍末'
                  : '第 ' + count + ' 拍，共 ' + total + ' 拍'
              }
            >
              <CueMarkers practice={practice} />
              <div
                className="absolute inset-x-0 top-2.5 h-2 border-r border-teng/70"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, var(--color-teng) 1px, transparent 1px), linear-gradient(to right, rgb(255 255 255 / 52%) 1px, transparent 1px)',
                  backgroundSize:
                    (100 * majorTicks) / total + '% 100%, ' + (100 * ticks) / total + '% 45%',
                  backgroundPosition: 'left top',
                  backgroundRepeat: 'repeat-x',
                }}
              >
                {targetBeat != null && !isLiveSynced && (
                  <span
                    className="absolute bottom-0 h-3 w-1 -translate-x-1/2 bg-white"
                    style={{ left: (100 * targetBeat) / total + '%' }}
                  />
                )}
              </div>
            </PlayerRange>

            <div className={clsx(ui.timelineControls, 'flex items-center gap-2.5 pt-1')}>
              <button
                type="button"
                disabled={isLiveSynced}
                onClick={togglePlay}
                title={'K · ' + (activePlaying ? '暂停' : finished ? '重播' : '播放')}
                aria-label={activePlaying ? '暂停' : finished ? '重播' : '播放'}
                className={clsx(ui.transport, 'size-12 shrink-0')}
              >
                {activePlaying ? (
                  <Pause aria-hidden="true" fill="currentColor" className="size-5" />
                ) : finished ? (
                  <RotateCcw aria-hidden="true" className="size-5" />
                ) : (
                  <Play aria-hidden="true" fill="currentColor" className="size-5 translate-x-0.5" />
                )}
              </button>
              <div
                role="group"
                aria-label="播放速度"
                className={clsx(ui.rates, 'grid min-w-0 flex-1 grid-cols-3')}
              >
                {SPEEDS.map((val) => (
                  <button
                    type="button"
                    key={val}
                    disabled={isLiveSynced}
                    aria-pressed={speed === val}
                    onClick={() => setSpeed(val)}
                    className="h-11 text-base"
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
                title={metro && !isLiveSynced ? '关闭节拍器' : '打开节拍器'}
                className={clsx(ui.tool, 'size-11')}
              >
                {metro && !isLiveSynced ? (
                  <Volume2 aria-hidden="true" className="size-4" />
                ) : (
                  <VolumeX aria-hidden="true" className="size-4" />
                )}
              </button>
              {!isLiveSynced && (
                <div className={ui.steps}>
                  <button
                    type="button"
                    className={ui.tool}
                    onClick={() => stepBeat(-1)}
                    disabled={shownBeat <= 0}
                  >
                    <ChevronLeft aria-hidden="true" className="size-4" /> 上一拍
                  </button>
                  <button
                    type="button"
                    className={ui.tool}
                    onClick={() => stepBeat(1)}
                    disabled={shownBeat >= total}
                  >
                    下一拍 <ChevronRight aria-hidden="true" className="size-4" />
                  </button>
                </div>
              )}
              {!isLiveSynced && (
                <span className="hidden shrink-0 items-center gap-2 pl-2 font-sans text-caption font-normal text-white/90 @min-[35rem]:inline-flex">
                  <kbd>K</kbd> 播放 / 暂停
                  <kbd className="ml-1">← →</kbd> 逐拍
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-line bg-linear-to-r from-[#f8f6ed] to-white px-4 py-2 text-sm [overflow-wrap:anywhere]">
          <div>
            <p className="title border-l-[3px] border-teng pl-3 text-sm text-balance break-keep text-navy @min-[22rem]:text-[0.9375rem] @min-[32rem]:text-base">
              {!isDrill && stageLabel(stageRole(timeline.avatar)) + ' · '}
              {currentBeat?.title || (isDrill ? '队形行进' : '基本功跟练')}
              {actionLine ? ' · ' + actionLine : ''}
            </p>
            {narration && (
              <p className="mt-1 pl-4 text-sm leading-relaxed text-muted">{narration}</p>
            )}
          </div>
          {!isLiveSynced && (
            <div className="flex shrink-0 divide-x divide-line rounded-btn bg-white text-navy shadow-card [&_button:enabled:hover]:bg-teng-soft [&_button:enabled:active]:bg-teng">
              <button
                type="button"
                aria-label={finished ? '回到末拍开始' : '上一拍'}
                title={finished ? '回到末拍开始' : '上一拍'}
                disabled={shownBeat < 1}
                onClick={() => stepBeat(-1)}
                className="grid size-11 place-items-center disabled:opacity-35"
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
              </button>
              <button
                type="button"
                aria-label={count < total ? '下一拍' : '到末拍结束'}
                title={count < total ? '下一拍' : '到末拍结束'}
                disabled={finished}
                onClick={() => stepBeat(1)}
                className="grid size-11 place-items-center disabled:opacity-35"
              >
                <ChevronRight aria-hidden="true" className="size-4" />
              </button>
            </div>
          )}
        </div>
        {!isLiveSynced && (
          <InteractionPanel
            practice={practice}
            labelAt={(ms) =>
              '第 ' + Math.min(total, Math.floor((ms * timeline.bpm) / 60000) + 1) + ' 拍'
            }
            onSeek={(ms) => seekPaused((ms * timeline.bpm) / 60000)}
            onResume={togglePlay}
          />
        )}
        {!isLiveSynced && assignmentLink?.(currentIdx)}
        {track && (
          <SeatMotion
            track={track}
            count={count}
            total={total}
            finished={finished}
            unit={timeline.field.unit}
          />
        )}
        {targetBeat !== undefined && !isLiveSynced && (
          <div className="px-4 pt-2 text-xs text-muted">
            {targetBeat === null ? (
              '课件中没有与老师要求唯一对应的拍点，请按口令手动定位。'
            ) : (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => seekPaused(targetBeat)}
              >
                {reviewTarget ? '定位老师点评' : '定位作业重点'} · 全课第 {targetBeat + 1} 拍
              </button>
            )}
          </div>
        )}
        {!webglFailed && !seat && (
          <p className="px-4 py-2 text-caption leading-relaxed text-muted">
            {isDrill && seats.length > 0
              ? '俯视时可点选队员，拖动可旋转视角。'
              : avatarCam === 'mirror'
                ? '切换其他视角后可拖动旋转。'
                : '拖动画面可旋转视角。'}
            {isDrill && (
              <>
                场地 {timeline.field.width} × {timeline.field.depth} {timeline.field.unit}
              </>
            )}
          </p>
        )}
        {seats.length > 0 && <SeatPicker seats={seats} seat={seat} onSelect={selectSeat} />}
        {sets.length > 0 && !isLiveSynced && (
          <div className="flex items-center gap-2 border-t border-line px-4 py-2 text-caption tabular-nums">
            <span className="shrink-0 font-semibold text-muted">关键队形</span>
            <div className="flex min-w-0 gap-1.5 overflow-x-auto">
              {sets.map((s, index) => (
                <button
                  type="button"
                  key={index}
                  onClick={() => seekPaused(s.count)}
                  aria-pressed={Math.abs(shownBeat - s.count) < 0.05}
                  className="min-h-11 shrink-0 rounded-[3px] border border-line px-2.5 font-semibold text-navy aria-pressed:border-teng aria-pressed:bg-teng"
                >
                  {s.id} · {s.count === 0 ? '起点' : '第 ' + s.count + ' 拍末'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {cueContext && isDrill && !isLiveSynced && (
        <LessonCueSheet
          timeline={timeline}
          seats={seats}
          seat={seat}
          track={track}
          onSelect={selectSeat}
          count={count}
          from={from}
          onSeek={seekPaused}
        />
      )}
    </div>
  );
}
