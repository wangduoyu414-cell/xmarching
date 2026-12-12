'use client';

import { beatMs, dirLabel, phaseLabel, type BeatSheet } from '@xmarching/timeline';
import type { DemoListener } from '@/lib/practice';
import { clsx } from 'clsx';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

const SPEEDS = [60, 80, 100] as const;

/** 节拍器：第 1 拍重音（09 §4.2）。用 WebAudio 发一个短促的方波 */
function useClick(active: boolean) {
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
      osc.type = 'square';
      osc.frequency.value = accent ? 1760 : 1175;
      gain.gain.setValueAtTime(accent ? 0.22 : 0.12, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.06);
      osc.connect(gain).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + 0.07);
    } catch {
      // 不支持 WebAudio 时静默
    }
  }, []);
}

/**
 * 拍点播放器：按拍点表一拍一拍走。屏幕中间是大号拍数，上面是这一段的口令，下面是方向和动作阶段
 * （伸展、保持、还原）。可以调速 60/80/100，开关节拍器，拖动进度条逐拍看。
 * 3D 示范员接入后由同一份逐拍列表驱动动作。
 */
export function BeatPlayer({
  sheet,
  onProgress,
  onDemo,
  externalBeat,
  externalPlaying,
}: {
  sheet: BeatSheet;
  onProgress: (positionSec: number) => void;
  onDemo?: DemoListener;
  externalBeat?: number;
  externalPlaying?: boolean;
}) {
  const [localIndex, setIndex] = useState(0);
  const [localPlaying, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(100);
  const [sound, setSound] = useState(true);
  const click = useClick(localPlaying && sound);
  const total = sheet.beats.length;
  const synced = externalBeat != null;
  const playing = synced ? !!externalPlaying : localPlaying;
  const index = synced ? Math.min(total - 1, Math.floor(externalBeat)) : localIndex;
  useEffect(() => {
    if (!onDemo || synced) return;
    onDemo({ playing, bpm: sheet.bpm, durationSec: (total * 60) / sheet.bpm });
    return () => onDemo({ playing: false });
  }, [onDemo, playing, total, sheet.bpm, synced]);
  const beat = sheet.beats[Math.min(index, total - 1)]!;
  const finished = index >= total - 1 && !playing;
  // 原速下的秒数，用来记进度
  const secAt = useCallback((i: number) => (i * 60) / sheet.bpm, [sheet.bpm]);

  const position = useRef(0);
  useEffect(() => {
    position.current = index;
  }, [index]);

  useEffect(() => {
    if (!playing || synced) return;
    const step = beatMs(sheet.bpm, speed);
    let next = performance.now() + step;
    let timer = 0;
    const tick = () => {
      const following = position.current + 1;
      if (following >= total) {
        setPlaying(false);
        onProgress(secAt(total));
        return;
      }
      position.current = following;
      setIndex(following);
      if (following % 8 === 0) onProgress(secAt(following));
      // 自校正：按预定时刻排下一拍，避免误差累积
      next += step;
      timer = window.setTimeout(tick, Math.max(0, next - performance.now()));
    };
    timer = window.setTimeout(tick, step);
    return () => window.clearTimeout(timer);
  }, [playing, synced, speed, sheet.bpm, total, onProgress, secAt]);

  // 每一拍响一下：每个方向的第 1 拍重音
  useEffect(() => {
    if (playing && sound && !synced) click(beat.count === 1);
  }, [index, playing, sound, beat.count, click, synced]);

  const toggle = () => {
    if (finished) setIndex(0);
    setPlaying((p) => !p);
  };
  const seconds = Math.round((total * beatMs(sheet.bpm, speed)) / 1000);
  const elapsed = Math.round(((index + 1) * beatMs(sheet.bpm, speed)) / 1000);
  const action = [dirLabel(beat.dir), phaseLabel(beat.phase)].filter(Boolean).join(' · ');

  return (
    <div className="bg-white pb-5">
      <div
        className="relative flex aspect-[4/3] max-h-[60dvh] w-full flex-col items-center justify-center overflow-hidden"
        style={{
          backgroundImage:
            'linear-gradient(rgb(26 58 92 / 6%) 1px, transparent 1px), linear-gradient(90deg, rgb(26 58 92 / 6%) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
        }}
      >
        <p className="title max-w-[85%] text-center text-[1.0625rem] text-muted">{beat.title}</p>
        <p
          key={index}
          aria-live="off"
          className={clsx(
            'mt-2 font-num text-[6.5rem] leading-none font-semibold text-navy tabular-nums',
            playing && '[animation:beat-pop_0.22s_var(--ease-march)]',
          )}
        >
          {beat.count}
        </p>
        <p className="mt-3 h-6 text-base font-semibold text-navy">{action}</p>
        {/* 这个方向的每一拍：走过的字标蓝，当前一拍藤黄（正在进行） */}
        <ol aria-hidden="true" className="mt-4 flex gap-1.5">
          {Array.from({ length: Math.min(beat.counts, 16) }, (_, i) => (
            <li
              key={i}
              className={clsx(
                'h-2 w-5 rounded-[1px] transition-colors',
                i + 1 === beat.count ? 'bg-teng' : i + 1 < beat.count ? 'bg-navy' : 'bg-line',
              )}
            />
          ))}
        </ol>
        <p className="sr-only" aria-live="polite">
          {playing ? '' : `第 ${index + 1} 拍，共 ${total} 拍。${beat.title}，${action}`}
        </p>
      </div>

      <div className="px-4 pt-4">
        <input
          disabled={synced}
          type="range"
          min={0}
          max={total - 1}
          value={index}
          onChange={(event) => {
            setPlaying(false);
            setIndex(Number(event.target.value));
          }}
          aria-label="拖动到某一拍"
          aria-valuetext={`第 ${index + 1} 拍，共 ${total} 拍`}
          className="w-full accent-[var(--color-navy)]"
        />
        <div className="mt-1 flex justify-between font-num text-xs text-faint">
          <span>
            {index + 1}/{total} 拍
          </span>
          <span>
            {elapsed}s / {seconds}s · {Math.round((sheet.bpm * speed) / 100)} BPM
          </span>
        </div>

        {!synced && (
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? '暂停' : finished ? '从头再练一遍' : '开始'}
              className="grid size-14 shrink-0 place-items-center rounded-full bg-navy text-white active:scale-95"
            >
              {playing ? (
                <Pause aria-hidden="true" className="size-6" />
              ) : finished ? (
                <RotateCcw aria-hidden="true" className="size-6" />
              ) : (
                <Play aria-hidden="true" className="size-6 translate-x-0.5" />
              )}
            </button>
            <div
              role="group"
              aria-label="速度"
              className="flex flex-1 rounded-[3px] shadow-[inset_0_0_0_1px_var(--color-line-strong)]"
            >
              {SPEEDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={speed === value}
                  onClick={() => setSpeed(value)}
                  className={clsx(
                    'h-11 flex-1 font-num text-sm font-semibold first:rounded-l-[3px] last:rounded-r-[3px]',
                    speed === value ? 'bg-navy text-white' : 'text-navy',
                  )}
                >
                  {value}%
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSound((s) => !s)}
              aria-pressed={sound}
              aria-label="节拍器"
              className="grid size-11 shrink-0 place-items-center rounded-[3px] text-navy shadow-[inset_0_0_0_1px_var(--color-line-strong)]"
            >
              {sound ? (
                <Volume2 aria-hidden="true" className="size-5" />
              ) : (
                <VolumeX aria-hidden="true" className="size-5" />
              )}
            </button>
          </div>
        )}
        {!synced && finished && (
          <p className="mt-4 rounded-[3px] bg-lv-soft px-4 py-3 text-sm font-semibold text-lv-deep">
            这一节练完了。可以换 60% 慢速再练一遍，看清每个方向的伸展和还原。
          </p>
        )}
        <p className="mt-4 text-xs leading-relaxed text-faint">
          此设备暂用平面拍点表。中间的小格对应当前动作的拍数。
        </p>
      </div>
    </div>
  );
}
