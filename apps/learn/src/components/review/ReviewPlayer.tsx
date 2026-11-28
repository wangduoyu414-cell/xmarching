'use client';

import clsx from 'clsx';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, call } from '@/lib/client';
import { clock, type Review, type SubmissionMedia } from '@/lib/homework';
import { anchorActive } from '@/lib/shapes';
import { ShapeLayer } from './ShapeLayer';

/**
 * 按拍点评播放器（WP2.11“老师的标注在学生端对位显示”）。
 * 进度条下面是码线和点评的位置，点一条点评就跳到那一拍并暂停，标注叠在画面上。
 * 以后看片会也用这套点评层（09 §4.2），到时搬进 packages/community-ui。
 */
export function ReviewPlayer({
  media,
  kind,
  reviews,
}: {
  media: SubmissionMedia;
  kind: 'VIDEO' | 'AUDIO';
  reviews: Review[];
}) {
  const ref = useRef<HTMLMediaElement | null>(null);
  const attach = (element: HTMLMediaElement | null) => {
    ref.current = element;
  };
  const [ms, setMs] = useState(0);
  const [duration, setDuration] = useState(0);
  const [aspect, setAspect] = useState(16 / 9);
  const anchored = reviews
    .filter((r): r is Review & { anchor: NonNullable<Review['anchor']> } => Boolean(r.anchor))
    .sort((a, b) => a.anchor.startMs - b.anchor.startMs);
  const shapes = anchored
    .filter((r) => anchorActive(r.anchor, ms))
    .flatMap((r) => r.anchor.shapes ?? []);

  // HLS：Safari 和微信能直接播；其他浏览器按需加载 hls.js
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const src = media.hlsUrl ?? media.url;
    if (!src) return;
    if (!media.hlsUrl || element.canPlayType('application/vnd.apple.mpegurl')) {
      element.src = src;
      return;
    }
    let destroyed = false;
    let hls: { destroy: () => void } | null = null;
    void import('hls.js').then(({ default: Hls }) => {
      if (destroyed || !Hls.isSupported()) return;
      const instance = new Hls();
      instance.loadSource(src);
      instance.attachMedia(element);
      hls = instance;
    });
    return () => {
      destroyed = true;
      hls?.destroy();
    };
  }, [media.hlsUrl, media.url]);

  const seek = (startMs: number) => {
    const element = ref.current;
    if (!element) return;
    element.pause();
    element.currentTime = startMs / 1000;
    setMs(startMs);
  };
  const common = {
    controls: true,
    playsInline: true,
    preload: 'metadata' as const,
    onTimeUpdate: () => setMs((ref.current?.currentTime ?? 0) * 1000),
    onSeeked: () => setMs((ref.current?.currentTime ?? 0) * 1000),
    onLoadedMetadata: () => {
      const element = ref.current;
      if (!element) return;
      setDuration(element.duration * 1000);
      if (element instanceof HTMLVideoElement && element.videoWidth && element.videoHeight)
        setAspect(element.videoWidth / element.videoHeight);
    },
  };

  return (
    <div>
      {kind === 'VIDEO' ? (
        <div
          className="relative mx-auto max-h-[70dvh] w-full bg-navy-deep"
          style={{ aspectRatio: aspect }}
        >
          <video ref={attach} {...common} className="absolute inset-0 size-full" />
          <ShapeLayer shapes={shapes} aspect={aspect} />
        </div>
      ) : (
        <audio ref={attach} {...common} className="w-full" />
      )}
      {duration > 0 && anchored.length > 0 && (
        <div className="px-4">
          <div className="yard-ticks relative mt-3 h-7" aria-label="点评在录像里的位置">
            {anchored.map((review) => (
              <button
                key={review.id}
                type="button"
                onClick={() => seek(review.anchor.startMs)}
                aria-label={`跳到 ${clock(review.anchor.startMs)} 的点评`}
                className={clsx('absolute top-0 grid h-7 w-6 -translate-x-1/2 place-items-center')}
                style={{ left: `${Math.min(100, (review.anchor.startMs / duration) * 100)}%` }}
              >
                <span
                  className={clsx(
                    'block h-5 w-1.5 rounded-full',
                    anchorActive(review.anchor, ms) ? 'bg-teng' : 'bg-navy',
                  )}
                />
              </button>
            ))}
          </div>
        </div>
      )}
      <ReviewList reviews={reviews} activeMs={ms} onSeek={seek} />
    </div>
  );
}

/** 点评列表；没有录像可放（打卡作业、录像过期）时只列文字和语音，不能跳转 */
export function ReviewList({
  reviews,
  activeMs = -1,
  onSeek,
}: {
  reviews: Review[];
  activeMs?: number;
  onSeek?: (ms: number) => void;
}) {
  const skills = useSkillNames(reviews.some((r) => r.skillTags.length > 0));
  if (!reviews.length) return null;
  const sorted = [...reviews].sort(
    (a, b) => (a.anchor?.startMs ?? Infinity) - (b.anchor?.startMs ?? Infinity),
  );
  return (
    <ul className="mt-4 space-y-2 px-4">
      {sorted.map((review) => {
        const anchor = review.anchor;
        const active = anchor ? anchorActive(anchor, activeMs) : false;
        return (
          <li
            key={review.id}
            className={clsx(
              'card-flat px-4 py-3',
              active && 'shadow-[inset_3px_0_0_var(--color-teng),0_0_0_1px_var(--color-line)]',
            )}
          >
            <div className="flex items-center gap-2">
              {anchor ? (
                <button
                  type="button"
                  disabled={!onSeek}
                  onClick={() => onSeek?.(anchor.startMs)}
                  className="inline-flex h-8 items-center gap-1 rounded-[3px] bg-navy px-2 font-num text-sm font-semibold text-white"
                >
                  {anchor.set ? `SET ${anchor.set} · ` : ''}
                  {anchor.count != null ? `第 ${anchor.count} 拍` : clock(anchor.startMs)}
                </button>
              ) : (
                <span className="tag">总评</span>
              )}
              <span className="text-sm text-muted">{review.authorName}</span>
            </div>
            {review.body && <p className="mt-2 leading-relaxed">{review.body}</p>}
            {review.audioUrl && (
              <audio controls preload="none" src={review.audioUrl} className="mt-2 h-10 w-full" />
            )}
            {review.skillTags.length > 0 && (
              <p className="mt-2 flex flex-wrap gap-1.5">
                {review.skillTags.map((tag) => (
                  <span key={tag} className="tag">
                    {skills.data?.get(tag) ?? tag}
                  </span>
                ))}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** 技能树的名称（点评的技能标签存的是代码） */
function useSkillNames(enabled: boolean) {
  return useQuery({
    queryKey: ['skill-nodes'],
    queryFn: () => call(() => api.GET('/api/v1/skill-nodes')),
    select: (nodes) => new Map(nodes.map((node) => [node.code, node.name])),
    staleTime: 60 * 60_000,
    enabled,
  });
}
