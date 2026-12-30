'use client';

import { dirLabel, phaseLabel, type BeatSheet } from '@xmarching/timeline';
import { clsx } from 'clsx';

/** WebGL 不可用时仍沿用主播放器的拍点、节拍器、练速和定位。 */
export function BeatPlayer({
  sheet,
  index,
  playing,
}: {
  sheet: BeatSheet;
  index: number;
  playing: boolean;
}) {
  const total = sheet.beats.length;
  const beat = sheet.beats[index]!;
  const action = [dirLabel(beat.dir), phaseLabel(beat.phase)].filter(Boolean).join(' · ');

  return (
    <div data-flat-stage="" className="bg-linear-to-b from-paper via-white to-[#e1eee6]">
      <div
        className="relative flex h-[22rem] w-full flex-col items-center justify-center overflow-hidden sm:h-[26rem] lg:h-[clamp(20rem,53dvh,31rem)]"
        style={{
          backgroundImage:
            'linear-gradient(rgb(26 58 92 / 6%) 1px, transparent 1px), linear-gradient(90deg, rgb(26 58 92 / 6%) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
        }}
      >
        <p className="absolute left-3 top-3 border-l-[3px] border-teng bg-navy-deep px-2.5 py-1 text-xs font-semibold text-white">
          平面拍点表
        </p>
        <p className="title line-clamp-2 max-w-[85%] text-center text-[1.0625rem] text-field [overflow-wrap:anywhere]">
          {beat.title}
        </p>
        <p
          key={index}
          aria-live="off"
          className={clsx(
            'mt-2 font-num text-[6.5rem] leading-none font-semibold text-navy tabular-nums',
            playing && 'motion-safe:[animation:beat-pop_0.22s_var(--ease-march)]',
          )}
        >
          {beat.count}
        </p>
        <p className="mt-3 h-6 text-base font-semibold text-field">{action}</p>
        {/* 这个方向的每一拍：走过的字标蓝，当前一拍藤黄（正在进行） */}
        <ol aria-hidden="true" className="mt-4 flex max-w-[90%] gap-1.5">
          {Array.from({ length: Math.min(beat.counts, 16) }, (_, i) => (
            <li
              key={i}
              className={clsx(
                'h-2 w-5 rounded-[1px] transition-colors',
                i === (beat.count - 1) % 16
                  ? 'bg-teng'
                  : i < (beat.count - 1) % 16
                    ? 'bg-navy'
                    : 'bg-line',
              )}
            />
          ))}
        </ol>
        <p className="sr-only" aria-live="polite">
          {playing ? '' : `第 ${index + 1} 拍，共 ${total} 拍。${beat.title}，${action}`}
        </p>
      </div>
    </div>
  );
}
