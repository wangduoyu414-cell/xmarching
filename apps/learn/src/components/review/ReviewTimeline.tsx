'use client';

import clsx from 'clsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type Review } from '@/lib/homework';
import { anchorActive } from '@/lib/shapes';
import { inClip, reviewCursor, reviewMarkers, seconds } from '@/lib/review-timing';

const control =
  'min-h-11 rounded-[3px] bg-surface px-2 text-sm font-semibold text-navy disabled:opacity-45';

/** 教师和学员都只导航当前素材的点评。播放和手动拖动使用媒体本身的时间。 */
export function ReviewTimeline({
  player,
  reviews,
  ms,
  duration,
  onSeek,
}: {
  player: HTMLMediaElement | null;
  reviews: Review[];
  ms: number;
  duration: number;
  onSeek: (at: number) => void;
}) {
  const markers = useMemo(() => reviewMarkers(reviews, duration), [reviews, duration]);
  const { previous, replay, next } = reviewCursor(markers, ms);
  const [blocked, setBlocked] = useState(false);
  const end = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!player) return;
    const clear = () => {
      end.current = undefined;
    };
    const stop = () => {
      if (end.current == null || player.seeking || player.currentTime * 1000 < end.current) return;
      const at = end.current;
      clear();
      player.pause();
      onSeek(at);
    };
    player.addEventListener('timeupdate', stop);
    player.addEventListener('pause', clear);
    player.addEventListener('emptied', clear);
    return () => {
      player.removeEventListener('timeupdate', stop);
      player.removeEventListener('pause', clear);
      player.removeEventListener('emptied', clear);
    };
  }, [player, onSeek]);
  if (!player || !replay) return null;
  const select = (at: number) => {
    end.current = undefined;
    setBlocked(false);
    onSeek(at);
  };
  const play = () => {
    if (!inClip(replay.startMs, player.duration * 1000)) return;
    select(replay.startMs);
    void player
      .play()
      .then(() => {
        end.current = replay.endMs;
      })
      .catch(() => setBlocked(true));
  };
  return (
    <div role="group" aria-label="点评定位" className="mt-2 tabular-nums">
      <div className="yard-ticks relative h-9 rounded-btn bg-navy-deep" aria-label="点评位置">
        {markers.map((point) => (
          <button
            key={point.startMs}
            type="button"
            onClick={() => select(point.startMs)}
            aria-label={`跳到 ${seconds(point.startMs)} 秒的点评`}
            className="absolute top-0 grid h-9 w-6 -translate-x-1/2 place-items-center"
            style={{ left: `${(point.startMs / duration) * 100}%` }}
          >
            <span
              className={clsx(
                'block h-5 w-1.5 rounded-full',
                anchorActive(point, ms) ? 'bg-teng' : 'bg-white/80',
              )}
            />
          </button>
        ))}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 h-full w-0.5 bg-teng"
          style={{ left: `${Math.min(100, (ms / duration) * 100)}%` }}
        />
      </div>
      <div className="mt-1 grid grid-cols-[1fr_minmax(0,1.6fr)_1fr] gap-1">
        <button
          type="button"
          className={control}
          disabled={!previous}
          onClick={() => previous && select(previous.startMs)}
        >
          上一处
        </button>
        <button
          type="button"
          className={control}
          disabled={replay.startMs >= duration}
          onClick={play}
        >
          重放 <span className="inline-block font-num text-base">{seconds(replay.startMs)} 秒</span>
        </button>
        <button
          type="button"
          className={control}
          disabled={!next}
          onClick={() => next && select(next.startMs)}
        >
          下一处
        </button>
      </div>
      {blocked && (
        <p role="status" className="mt-1 text-sm text-muted">
          已定位，请点播放器上的播放键。
        </p>
      )}
    </div>
  );
}
