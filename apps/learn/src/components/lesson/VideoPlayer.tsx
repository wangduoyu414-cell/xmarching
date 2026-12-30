'use client';

import { hlsBuffer, pauseOutsideVideo, releaseHlsWhenIdle, releaseMedia } from '@/lib/media-budget';

import { activeTextCueAt, nextQuizCue } from '@xmarching/timeline';
import { clsx } from 'clsx';
import {
  FlipHorizontal2,
  Maximize,
  Minimize,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { DemoListener } from '@/lib/practice';
import { mountAliyunPlayer, type AliyunSource } from '@/lib/aliyun-player';
import { nativeHls } from '@/lib/hls';
import { lessonPoster, type LessonCovers } from '@/lib/lesson-poster';
import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from 'react';
import {
  CueMarkers,
  InteractionPanel,
  useLessonInteractions,
  type LessonInteractions,
  type ReportLesson,
} from './LessonInteractions';
import { VideoCaptions } from './VideoCaptions';
import { usePlayerFullscreen } from './usePlayerFullscreen';
import { playerKey } from './player-key';
import { PlayerRange } from './PlayerRange';
import ui from './Player.module.css';

export type VideoIntro = LessonCovers & {
  courseTitle: string;
  title: string;
  duration?: number | null;
};

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25] as const;
const LOAD_FAILED = '视频加载失败，请检查网络后重试。';

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * 课时视频：私有加密只走 VidAuth。普通签名 HLS 与直链 MP4 用原生播放或按需加载 hls.js。
 * 内置行进乐团跟练常用控制条：水平镜像翻转、倍速（0.5×–1.25×）、±5 秒快进退、A-B 段落循环。
 * 动态水印每 20 秒换一次位置；播放中每 15 秒、暂停和结束时记一次进度，拖回进度条后自动重置计时基线。
 */
export function VideoPlayer({
  src,
  intro,
  watermark,
  resumeAt,
  onProgress,
  cues,
  onDemo,
  onRetry,
  retrying,
  mirrorHost,
}: {
  src: string | AliyunSource;
  intro: VideoIntro;
  watermark: string;
  resumeAt: number;
  onProgress: ReportLesson;
  cues?: LessonInteractions;
  onDemo?: DemoListener;
  onRetry?: (positionSec: number) => void;
  retrying?: boolean;
  mirrorHost?: (node: HTMLDivElement | null) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const prepare = useRef<((start: () => void) => void) | null>(null);
  const privateHost = useRef<HTMLDivElement>(null);
  const encrypted = typeof src !== 'string';
  const [attached, setAttached] = useState(false);
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState('');
  const failed = !!failure;
  const loading = encrypted && !attached && !failed;
  const disabled = failed || loading || opening;
  useEffect(() => {
    const el = video.current;
    if (!el || !onDemo || disabled) return;
    let playing = false;
    const sync = (event: Event) => {
      if (event.type === 'playing' || event.type === 'seeked')
        playing = !el.paused && !el.seeking && el.readyState >= 3;
      else if (event.type !== 'durationchange' && event.type !== 'loadedmetadata') playing = false;
      onDemo({ playing, durationSec: el.duration });
    };
    const events = [
      'playing',
      'pause',
      'waiting',
      'seeking',
      'seeked',
      'ended',
      'emptied',
      'error',
      'loadedmetadata',
      'durationchange',
    ];
    events.forEach((name) => el.addEventListener(name, sync));
    return () => {
      events.forEach((name) => el.removeEventListener(name, sync));
      onDemo({ playing: false });
    };
  }, [src, onDemo, disabled]);
  const player = useRef<HTMLDivElement>(null);
  const { expanded, toggle: fullscreen } = usePlayerFullscreen(player);
  const [spot, setSpot] = useState({ x: 8, y: 28 });
  const [mirrored, setMirrored] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [failedCovers, setFailedCovers] = useState<string[]>([]);
  const poster = lessonPoster(intro, failedCovers);
  const [rate, setRate] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [notice, setNotice] = useState('');
  const [loop, setLoop] = useState<{ a: number; b?: number } | null>(null);
  const last = useRef(0);
  const ready = duration > 0 && !disabled;
  const silent = muted || volume === 0;
  const completed = ready && time >= duration && !playing;
  const action = playing ? '暂停' : completed ? '重播' : '播放';
  const preview = !revealed && !failed;
  const displayDuration = duration || intro.duration || 0;
  const resume = preview && resumeAt > 0 && resumeAt < displayDuration - 5 ? resumeAt : 0;
  const practice = useLessonInteractions(cues, time * 1000, duration * 1000, onProgress);
  const { report, due, quizCues, solved, textCues } = practice;
  const nextQuestionMs = nextQuizCue(quizCues, Infinity, solved)?.atMs;
  // Both the SDK and the native video use the media clock, including speed changes and seeks.
  useEffect(() => {
    if (playing && due) video.current?.pause();
  }, [playing, due]);

  useEffect(() => {
    if (failed) return;
    if (typeof src !== 'string') {
      let stop: (() => void) | undefined;
      if (!privateHost.current) return;
      const dispose = mountAliyunPlayer(
        privateHost.current,
        src,
        (el) => {
          stop?.();
          stop = pauseOutsideVideo(el);
          video.current = el;
          setAttached(true);
        },
        setFailure,
      );
      return () => {
        stop?.();
        video.current = null;
        dispose();
      };
    }
    const el = video.current;
    if (!el) return;
    const stop = pauseOutsideVideo(el);
    let destroy: (() => void) | undefined;
    let cancelled = false;
    const fail = () => {
      if (!cancelled) {
        setOpening(false);
        setFailure(LOAD_FAILED);
      }
    };
    prepare.current = (start) => {
      if (!/\.m3u8(?:$|[?#])/i.test(src) || nativeHls(el)) {
        el.src = src;
        start();
        return;
      }
      setOpening(true);
      void import('hls.js')
        .then(({ default: Hls }) => {
          if (cancelled) return;
          if (!Hls.isSupported()) return fail();
          const hls = new Hls(hlsBuffer('lesson'));
          destroy = releaseHlsWhenIdle(el, hls);
          hls.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal) fail();
          });
          hls.once(Hls.Events.MANIFEST_PARSED, () => {
            if (cancelled) return;
            setOpening(false);
            start();
          });
          hls.loadSource(src);
          hls.attachMedia(el);
        })
        .catch(fail);
    };
    return () => {
      cancelled = true;
      prepare.current = null;
      stop();
      destroy?.();
      releaseMedia(el);
    };
  }, [src, failed]);

  // A-B 短循环、反复拖动与慢放都不能延后服务端对单设备令牌和学习权益的核对。
  const heartbeat = useEffectEvent(() => {
    const el = video.current;
    if (el && !el.paused && !el.ended && el.readyState) report(el.currentTime);
  });
  useEffect(() => {
    if (!encrypted || disabled) return;
    const timer = window.setInterval(heartbeat, 15_000);
    return () => window.clearInterval(timer);
  }, [encrypted, disabled]);

  useEffect(() => {
    if (disabled || !playing) return;
    const timer = window.setInterval(
      () => setSpot({ x: 6 + Math.random() * 52, y: 25 + Math.random() * 38 }),
      20_000,
    );
    return () => window.clearInterval(timer);
  }, [disabled, playing]);

  // timeupdate 可能跨过短提示或循环终点。逐帧核对原片时间，只在提示切换或有题时更新 UI。
  useEffect(() => {
    const el = video.current;
    if (!el || !playing || failed) return;
    if (loop?.b == null && nextQuestionMs == null && !textCues.length) return;
    let hint = activeTextCueAt(textCues, Math.round(el.currentTime * 1000));
    let frame = 0;
    const tick = () => {
      if (!el.paused && !el.seeking) {
        const ms = Math.round(el.currentTime * 1000);
        if (
          nextQuestionMs != null &&
          ms >= nextQuestionMs &&
          (loop?.b == null || nextQuestionMs <= loop.b * 1000)
        ) {
          setTime(el.currentTime);
          el.pause();
          return;
        }
        if (loop?.b != null && el.currentTime >= loop.b) el.currentTime = loop.a;
        else {
          const next = activeTextCueAt(textCues, ms);
          if (next !== hint) {
            hint = next;
            setTime(el.currentTime);
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, failed, loop, nextQuestionMs, textCues]);

  function play(el: HTMLVideoElement) {
    setNotice('');
    const start = () => {
      void el.play().catch((error) => {
        if (el.isConnected && error.name !== 'AbortError') setNotice('播放中断，请点播放重试。');
      });
    };
    const load = prepare.current;
    prepare.current = null;
    if (load) load(start);
    else start();
  }

  const toggle = () => {
    const el = video.current;
    if (!el || disabled) return;
    practice.clearFeedback();
    if (el.paused) play(el);
    else el.pause();
  };
  const seek = (seconds: number) => {
    const el = video.current;
    if (!el || !ready) return;
    practice.clearFeedback();
    const next = Math.max(0, Math.min(duration, seconds));
    if (loop?.b != null && (next < loop.a || next >= loop.b)) setLoop(null);
    setRevealed(true);
    setNotice('');
    setTime(next);
    el.currentTime = next;
  };
  const skip = (delta: number) => seek((video.current?.currentTime ?? time) + delta);
  const mute = () => {
    const el = video.current;
    if (!el) return;
    if (el.volume === 0) el.volume = 1;
    el.muted = !silent;
  };
  const adjustVolume = (value: number) => {
    const el = video.current;
    if (!el) return;
    el.volume = Math.max(0, Math.min(value, 1));
    el.muted = el.volume === 0;
  };

  const markLoopPoint = () => {
    const el = video.current;
    if (!el || !ready) return;
    const t = el.currentTime;
    setRevealed(true);
    setNotice('');
    if (!loop || loop.b != null) {
      if (duration - t < 0.5) return setNotice('距片尾不足半秒，请向前选择起点。');
      setLoop({ a: t });
    } else if (t - loop.a >= 0.5) {
      setLoop({ a: loop.a, b: t });
      el.currentTime = loop.a;
      play(el);
    } else {
      setNotice('终点需比起点晚至少半秒。');
    }
  };

  const keydown = (e: KeyboardEvent<HTMLDivElement>) => {
    const key = playerKey(e);
    if (key === 'f') void fullscreen();
    else if (disabled) return;
    else if (key === 'k' || key === ' ') toggle();
    else if (key === 'm') mute();
    else if (key === 'arrowleft' || key === 'arrowright') skip(key === 'arrowleft' ? -5 : 5);
    else if (key === 'arrowup' || key === 'arrowdown')
      adjustVolume(volume + (key === 'arrowup' ? 0.1 : -0.1));
    else return;
    e.preventDefault();
  };

  return (
    <div
      ref={player}
      role="group"
      aria-label="课时视频"
      aria-keyshortcuts="Space K M F ArrowLeft ArrowRight"
      tabIndex={0}
      onKeyDown={keydown}
      className={clsx(
        '@container flex w-full scroll-mt-16 flex-col bg-navy-deep text-white focus-visible:outline-navy lg:scroll-mt-[7.5rem] [&_button:enabled]:cursor-pointer [&_:focus-visible]:outline-teng',
        !expanded && 'overflow-hidden lg:rounded-card lg:shadow-lift',
        expanded &&
          'fixed inset-0 z-[100] h-dvh overflow-y-auto bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
      )}
    >
      <div ref={mirrorHost} className={clsx('shrink-0', expanded && 'sticky top-0 z-10')} />
      <div data-lesson-video="" className={clsx(ui.videoArea, expanded && ui.expanded)}>
        <div
          className={clsx(
            'relative w-full overflow-hidden bg-black',
            expanded ? 'min-h-24 flex-1' : clsx(ui.film, 'aspect-video'),
          )}
        >
          {/* 媒体事件不冒泡。用容器捕获，原生和 SDK 创建的 video 共用进度、字幕和跟练控制。 */}
          <div
            className={clsx(
              'pointer-events-none absolute inset-0 [&_video]:size-full [&_video]:object-contain',
              mirrored && '[&_video]:-scale-x-100',
            )}
            onLoadedMetadataCapture={({ target: el }) => {
              if (!(el instanceof HTMLVideoElement)) return;
              el.playbackRate = rate;
              const start = last.current || resumeAt;
              if (start > 0 && Number.isFinite(el.duration) && start < el.duration - 5) {
                setRevealed(true);
                el.currentTime = start;
                last.current = start;
              }
            }}
            onDurationChangeCapture={({ target: el }) => {
              if (el instanceof HTMLVideoElement)
                setDuration(Number.isFinite(el.duration) ? el.duration : 0);
            }}
            onTimeUpdateCapture={({ target: el }) => {
              if (!(el instanceof HTMLVideoElement)) return;
              if (el.seeking || el.ended) return;
              if (
                loop?.b != null &&
                el.currentTime >= loop.b &&
                (nextQuestionMs == null || nextQuestionMs > loop.b * 1000)
              ) {
                el.currentTime = loop.a;
                return;
              }
              setTime(el.currentTime);
              if (!encrypted && !el.paused && el.currentTime - last.current >= 15) {
                last.current = el.currentTime;
                report(el.currentTime);
              }
            }}
            onSeekedCapture={({ target: el }) => {
              if (!(el instanceof HTMLVideoElement)) return;
              if (el.currentTime > 0) setRevealed(true);
              last.current = el.currentTime;
              setTime(el.currentTime);
              setWaiting(false);
            }}
            onPlayCapture={() => {
              setRevealed(true);
              setPlaying(true);
            }}
            onWaitingCapture={() => setWaiting(true)}
            onPlayingCapture={() => setWaiting(false)}
            onPauseCapture={({ target: el }) => {
              if (!(el instanceof HTMLVideoElement)) return;
              setPlaying(false);
              setWaiting(false);
              if (!el.ended && el.readyState && !failed) {
                last.current = el.currentTime;
                report(el.currentTime);
              }
            }}
            onEndedCapture={({ target: el }) => {
              if (!(el instanceof HTMLVideoElement)) return;
              if (loop?.b != null && (nextQuestionMs == null || nextQuestionMs > loop.b * 1000)) {
                el.currentTime = loop.a;
                play(el);
              } else {
                setTime(el.currentTime);
                setPlaying(false);
                // 服务端按向上取整的原片秒数判断完成，4.2 秒的短片需报 5 秒。
                report(Math.ceil(el.currentTime));
              }
            }}
            onRateChangeCapture={({ target: el }) => {
              if (el instanceof HTMLVideoElement) setRate(el.playbackRate);
            }}
            onVolumeChangeCapture={({ target: el }) => {
              if (!(el instanceof HTMLVideoElement)) return;
              setMuted(el.muted);
              setVolume(el.volume);
            }}
            onErrorCapture={({ target }) => {
              if (target instanceof HTMLVideoElement) setFailure(LOAD_FAILED);
            }}
          >
            {encrypted ? (
              <div ref={privateHost} className="size-full" />
            ) : (
              <video ref={video} playsInline preload="none" />
            )}
          </div>
          <button
            type="button"
            tabIndex={preview ? 0 : -1}
            aria-hidden={!preview}
            aria-label={preview ? '开始本节练习' : undefined}
            disabled={disabled}
            onClick={() => {
              player.current?.focus({ preventScroll: true });
              toggle();
            }}
            className="absolute inset-0 size-full focus-visible:-outline-offset-4"
          >
            {preview && (
              <span className={ui.poster} data-lesson-poster="">
                {poster && (
                  // eslint-disable-next-line @next/next/no-img-element -- 使用本课 CDN 封面，不替换签名视频。
                  <img
                    key={poster}
                    src={poster}
                    alt=""
                    onError={() => setFailedCovers((urls) => [...urls, poster])}
                  />
                )}
                <span className={ui.slate}>{intro.courseTitle}</span>
                <span className={ui.start}>
                  <Play
                    fill="currentColor"
                    aria-hidden="true"
                    className="size-[40%] translate-x-[5%]"
                  />
                </span>
                <span className={ui.headline}>{intro.title}</span>
              </span>
            )}
          </button>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute max-w-[40%] select-none text-xs font-semibold text-white/55 motion-safe:transition-[left,top] motion-safe:duration-1000 [overflow-wrap:anywhere] [text-shadow:0_1px_2px_rgb(0_0_0/40%)]"
            style={preview ? { left: '5%', top: '23%' } : { left: spot.x + '%', top: spot.y + '%' }}
          >
            {watermark}
          </span>
          {mirrored && (
            <span className="pointer-events-none absolute left-3 top-3 rounded-[2px] bg-navy/85 px-2 py-1 text-xs font-semibold text-teng">
              镜像跟练已开启
            </span>
          )}
          {!disabled && <VideoCaptions video={video} />}
          {(loading || opening) && !failed && (
            <p
              role="status"
              className="absolute inset-x-0 top-1/2 bg-navy-deep/90 py-2 text-center text-sm"
            >
              {loading ? '正在加载加密播放器…' : '正在加载视频…'}
            </p>
          )}
          {!failed && waiting && playing && (
            <p
              role="status"
              className="pointer-events-none absolute inset-x-0 top-1/2 text-center text-sm"
            >
              缓冲中…
            </p>
          )}
          {failed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-navy-deep/95 px-4 text-center text-sm">
              <p role="alert">{failure}</p>
              <button
                type="button"
                disabled={retrying}
                className="min-h-11 rounded-[3px] bg-white px-4 font-semibold text-navy"
                onClick={() => {
                  if (!encrypted) {
                    setOpening(false);
                    setPlaying(false);
                    setWaiting(false);
                    setLoop(null);
                    setNotice('');
                    setFailure('');
                  }
                  onRetry?.(duration > 0 ? time : resumeAt);
                }}
              >
                {retrying ? '正在获取播放权限…' : encrypted ? '重新获取播放权限' : '重新加载'}
              </button>
            </div>
          )}
        </div>
        <div className={clsx(ui.deck, 'shrink-0 px-3 pt-2 text-white sm:px-4')}>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={disabled}
              aria-label={action}
              title={'K · ' + action}
              onClick={toggle}
              className={clsx(ui.transport, 'mr-2 size-11')}
            >
              {playing ? (
                <Pause aria-hidden="true" fill="currentColor" className="size-5" />
              ) : completed ? (
                <RotateCcw aria-hidden="true" className="size-5" />
              ) : (
                <Play aria-hidden="true" fill="currentColor" className="size-5 translate-x-0.5" />
              )}
            </button>
            <span className="mr-auto whitespace-nowrap font-num text-base text-teng">
              {fmtSec(resume || time)} <span className="mx-1 text-white/75">/</span>{' '}
              <span className="text-white/90">
                {displayDuration ? fmtSec(displayDuration) : '--:--'}
              </span>
            </span>
            <span
              className={clsx(
                ui.shortcuts,
                'mr-auto hidden whitespace-nowrap text-caption text-white/90 @min-[40rem]:block',
              )}
            >
              <kbd>K</kbd> 播放 / 暂停 <kbd className="ml-3">← →</kbd> 5 秒{' '}
              <kbd className="ml-3">F</kbd> 全屏
            </span>
            <button
              type="button"
              disabled={disabled}
              aria-label={silent ? '取消静音' : '静音'}
              title={'M · ' + (silent ? '取消静音' : '静音')}
              onClick={mute}
              className={ui.icon}
            >
              {silent ? (
                <VolumeX aria-hidden="true" className="size-5" />
              ) : (
                <Volume2 aria-hidden="true" className="size-5" />
              )}
            </button>
            <PlayerRange
              compact
              max={1}
              step={0.05}
              value={silent ? 0 : volume}
              disabled={disabled}
              aria-label="音量"
              aria-valuetext={Math.round((silent ? 0 : volume) * 100) + '%'}
              onChange={(e) => adjustVolume(Number(e.target.value))}
              className="hidden w-20 @min-[27rem]:block"
            />
            <button
              type="button"
              aria-label={expanded ? '退出全屏' : '全屏'}
              title={'F · ' + (expanded ? '退出全屏' : '全屏')}
              onClick={() => void fullscreen()}
              className={ui.icon}
            >
              {expanded ? (
                <Minimize aria-hidden="true" className="size-5" />
              ) : (
                <Maximize aria-hidden="true" className="size-5" />
              )}
            </button>
          </div>
          <PlayerRange
            max={duration || 1}
            step={0.1}
            value={Math.min(time, duration)}
            disabled={!ready}
            aria-label="视频时间"
            aria-valuetext={fmtSec(time) + ' / ' + fmtSec(duration)}
            onChange={(e) => seek(Number(e.target.value))}
          >
            {ready && <CueMarkers practice={practice} />}
            {loop && ready && (
              <span
                className={ui.loop}
                data-complete={loop.b != null}
                style={{
                  left: (100 * loop.a) / duration + '%',
                  width: (100 * ((loop.b ?? loop.a) - loop.a)) / duration + '%',
                }}
              />
            )}
          </PlayerRange>
        </div>
        <div
          role="group"
          aria-label="跟练控制条"
          className={clsx(
            ui.tools,
            'grid shrink-0 grid-cols-[minmax(0,1fr)] gap-2 px-3 py-2.5 text-caption font-semibold text-white @min-[40rem]:grid-cols-2 sm:px-4 sm:text-sm',
          )}
        >
          <div className="flex min-w-0 gap-1">
            <button
              type="button"
              disabled={disabled}
              aria-pressed={mirrored}
              onClick={() => setMirrored((m) => !m)}
              className={clsx(ui.tool, 'px-2')}
            >
              <FlipHorizontal2 aria-hidden="true" className="size-4" /> 镜像
            </button>
            <button
              type="button"
              disabled={!ready}
              aria-label="后退 5 秒"
              onClick={() => skip(-5)}
              className={clsx(ui.tool, 'w-11 font-num')}
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              5s
            </button>
            <button
              type="button"
              disabled={!ready}
              aria-label="前进 5 秒"
              onClick={() => skip(5)}
              className={clsx(ui.tool, 'w-11 font-num')}
            >
              5s
              <RotateCw aria-hidden="true" className="size-3.5" />
            </button>
            <button
              type="button"
              disabled={!ready}
              onClick={markLoopPoint}
              aria-label={
                !loop
                  ? '设 A-B 循环'
                  : loop.b == null
                    ? 'A ' + fmtSec(loop.a) + '，设终点 B'
                    : '循环 ' + fmtSec(loop.a) + ' 至 ' + fmtSec(loop.b) + '，重设起点'
              }
              data-active={!!loop}
              className={clsx(ui.tool, 'min-w-0 flex-1 tabular-nums')}
            >
              {!loop ? (
                <>
                  <Repeat aria-hidden="true" className="size-4" />设 A-B 循环
                </>
              ) : (
                <span className="flex flex-wrap items-center justify-center gap-x-1 leading-4">
                  <span className="whitespace-nowrap">A {fmtSec(loop.a)}</span>
                  <span className="whitespace-nowrap">
                    {loop.b == null ? '设终点' : 'B ' + fmtSec(loop.b)}
                  </span>
                </span>
              )}
            </button>
            {loop && (
              <button
                type="button"
                aria-label="清除 A-B 循环"
                className={clsx(ui.tool, 'w-11')}
                onClick={() => {
                  setLoop(null);
                  setNotice('');
                }}
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            )}
          </div>
          <div role="group" aria-label="播放倍速" className={clsx(ui.rates, 'grid grid-cols-4')}>
            {PLAYBACK_RATES.map((r) => (
              <button
                type="button"
                key={r}
                disabled={disabled}
                aria-pressed={rate === r}
                onClick={() => {
                  const el = video.current;
                  if (!el) return;
                  el.defaultPlaybackRate = r;
                  el.playbackRate = r;
                }}
                className="h-11 font-num text-base"
              >
                {r}×
              </button>
            ))}
          </div>
          {notice && !failed && (
            <p role="status" className="col-span-full text-teng">
              {notice}
            </p>
          )}
        </div>
      </div>
      {!failed && (
        <InteractionPanel
          practice={practice}
          disabled={!ready}
          onSeek={(ms) => {
            video.current?.pause();
            seek(ms / 1000);
          }}
          onResume={() => {
            if (video.current) play(video.current);
          }}
        />
      )}
    </div>
  );
}
