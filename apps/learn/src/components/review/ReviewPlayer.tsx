'use client';

import clsx from 'clsx';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, call } from '@/lib/client';
import { type Review, type SubmissionMedia } from '@/lib/homework';
import { anchorActive } from '@/lib/shapes';
import { inClip, leadIn, pointText, type Timing } from '@/lib/review-timing';
import { ReviewTimeline } from './ReviewTimeline';
import { mediaMs, PLAYBACK_RATES } from '@/lib/review-flow';
import { ShapeLayer } from './ShapeLayer';
import { useMediaSource } from './useMediaSource';

/**
 * 按拍点评播放器（WP2.11“老师的标注在学生端对位显示”）。
 * 进度条下面是码线和点评的位置，点一条点评就跳到那一拍并暂停，标注叠在画面上。
 * 以后看片会也用这套点评层（09 §4.2），到时搬进 packages/community-ui。
 */
export function ReviewPlayer({
  media,
  kind,
  reviews,
  primaryId,
  timing,
  autoFocusPoint,
  onRefresh,
}: {
  media: SubmissionMedia;
  kind: 'VIDEO' | 'AUDIO';
  reviews: Review[];
  primaryId?: string;
  timing?: Timing;
  autoFocusPoint?: boolean;
  onRefresh?: () => void;
}) {
  const ref = useRef<HTMLMediaElement | null>(null);
  const [element, setElement] = useState<HTMLMediaElement | null>(null);
  const attach = useCallback((node: HTMLMediaElement | null) => {
    ref.current = node;
    setElement(node);
  }, []);
  const [ms, setMs] = useState(0);
  const [duration, setDuration] = useState(0);
  const [aspect, setAspect] = useState(16 / 9);
  const [rate, setRate] = useState(1);
  const [unavailable, setUnavailable] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const focused = useRef<string | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const primary = reviews.find((review) => review.id === primaryId);
  const point = primary?.anchor;
  const cue = point && leadIn(point, timing);
  const anchored = reviews.filter((r): r is Review & { anchor: NonNullable<Review['anchor']> } =>
    inClip(r.anchor?.startMs, duration),
  );
  const shapes = anchored
    .filter((r) => anchorActive(r.anchor, ms))
    .flatMap((r) => r.anchor.shapes ?? []);

  useMediaSource(element, media);

  // 先等点评与元数据都就绪。通知只定位一次，不在刷新查询时打断学生播放。
  const position = inClip(point?.startMs, duration) ? cue?.ms : undefined;
  useEffect(() => {
    const player = ref.current;
    if (
      !player ||
      !primaryId ||
      focused.current === primaryId ||
      !inClip(position, duration) ||
      unavailable ||
      !player.paused
    )
      return;
    focused.current = primaryId;
    player.currentTime = position / 1000;
    if (autoFocusPoint) container.current?.scrollIntoView({ block: 'start' });
  }, [autoFocusPoint, primaryId, duration, position, unavailable]);

  const seek = (startMs: number, play = false) => {
    const element = ref.current;
    if (!element || unavailable || !inClip(startMs, duration)) return;
    element.pause();
    element.currentTime = startMs / 1000;
    setMs(startMs);
    setBlocked(false);
    if (play) void element.play().catch(() => setBlocked(true));
  };
  const syncTime = () => setMs(mediaMs(ref.current?.currentTime ?? 0));
  const syncDuration = () => {
    const length = ref.current?.duration;
    setDuration(length && Number.isFinite(length) ? length * 1000 : 0);
  };
  const common = {
    controls: true,
    playsInline: true,
    preload: 'metadata' as const,
    onTimeUpdate: syncTime,
    onSeeked: syncTime,
    onError: () => setUnavailable(true),
    onRateChange: () => setRate(ref.current?.playbackRate ?? 1),
    onPlay: () => setBlocked(false),
    onDurationChange: syncDuration,
    onLoadedMetadata: () => {
      const element = ref.current;
      if (!element) return;
      setUnavailable(false);
      syncDuration();
      if (element instanceof HTMLVideoElement && element.videoWidth && element.videoHeight)
        setAspect(element.videoWidth / element.videoHeight);
    },
  };

  return (
    <div
      ref={container}
      className="scroll-mt-20"
      onPlayCapture={(event) => {
        for (const other of event.currentTarget.querySelectorAll<HTMLMediaElement>('video,audio'))
          if (other !== event.target && !other.paused) other.pause();
      }}
    >
      {primary && (
        <div className="card-flat mx-4 mb-3 break-words px-4 py-3">
          <p className="text-sm font-semibold text-navy">
            本次先改{point && ' · ' + pointText(point)}
          </p>
          {primary.body && <ReviewText text={primary.body} />}
          {primary.audioUrl && (
            <audio controls preload="none" src={primary.audioUrl} className="mt-2 h-10 w-full" />
          )}
        </div>
      )}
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
      {unavailable && (
        <p className="mx-4 mt-3 text-sm text-muted">
          素材无法播放，请重新获取。
          <button
            type="button"
            onClick={onRefresh}
            className="ml-2 font-semibold text-navy underline"
          >
            重新获取
          </button>
        </p>
      )}
      {!unavailable && (point || anchored.length > 0) && (
        <div className="mx-4 mt-3">
          <ReviewTimeline
            player={element}
            reviews={reviews}
            ms={ms}
            duration={duration}
            onSeek={seek}
          />
          {point &&
            cue &&
            (duration > 0 && !inClip(point.startMs, duration) ? (
              <p className="text-sm text-muted">点评位置超过这段素材的时长，请联系老师。</p>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => seek(cue.ms, true)}
                  disabled={!duration || cue.ms >= duration}
                  className="btn btn-flag disabled:opacity-50"
                >
                  {cue.label}
                </button>
                <button
                  type="button"
                  disabled={!duration}
                  className="btn btn-ghost disabled:opacity-50"
                  onClick={() => seek(point.startMs)}
                >
                  停在点评处
                </button>
              </div>
            ))}
          {blocked && (
            <p role="status" className="mt-1 text-sm text-muted">
              已定位，请点播放器上的播放键。
            </p>
          )}
          <div
            role="group"
            aria-label="慢放练习"
            className="mt-2 flex flex-wrap items-center gap-2"
          >
            <span className="text-sm text-muted">回放速度</span>
            {PLAYBACK_RATES.map((speed) => (
              <button
                key={speed}
                type="button"
                aria-pressed={rate === speed}
                className={clsx(
                  'h-10 min-w-12 rounded-[3px] px-2 text-sm font-semibold',
                  rate === speed ? 'bg-navy text-white' : 'bg-surface text-muted',
                )}
                onClick={() => {
                  if (ref.current) ref.current.playbackRate = speed;
                }}
              >
                {speed === 1 ? '原速' : speed + '×'}
              </button>
            ))}
          </div>
        </div>
      )}
      <ReviewList
        reviews={reviews.filter((r) => r.id !== primaryId)}
        activeMs={ms}
        duration={duration}
        onSeek={
          !unavailable && duration > 0
            ? (at) => {
                seek(at);
                element?.scrollIntoView({ block: 'center' });
              }
            : undefined
        }
      />
    </div>
  );
}

function ReviewText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 110 || text.split('\n').length > 4;
  return (
    <>
      <p
        className={clsx(
          'mt-2 whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]',
          long && !open && 'line-clamp-3',
        )}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          className="min-h-10 text-sm font-semibold text-navy"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? '收起点评' : '展开点评'}
        </button>
      )}
    </>
  );
}

/** 点评列表；没有录像可放（打卡作业、录像过期）时只列文字和语音，不能跳转 */
export function ReviewList({
  reviews,
  activeMs = -1,
  duration,
  onSeek,
  primaryId,
  onPrimary,
}: {
  reviews: Review[];
  activeMs?: number;
  duration?: number;
  onSeek?: (ms: number) => void;
  primaryId?: string;
  onPrimary?: (comment: Review | null) => void;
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
        const valid = anchor && inClip(anchor.startMs, duration);
        const active = valid && anchorActive(anchor, activeMs);
        return (
          <li
            key={review.id}
            className={clsx(
              'card-flat px-4 py-3 [overflow-wrap:anywhere]',
              active && 'shadow-[inset_3px_0_0_var(--color-teng),0_0_0_1px_var(--color-line)]',
            )}
          >
            <div className="flex flex-wrap items-center gap-2">
              {anchor ? (
                <button
                  type="button"
                  disabled={!onSeek || !valid}
                  onClick={() => onSeek?.(anchor.startMs)}
                  className="min-h-11 max-w-full break-words rounded-[3px] bg-navy px-2 py-1 text-left text-sm font-semibold text-white disabled:bg-surface disabled:text-muted"
                >
                  {pointText(anchor)}
                  {duration && !valid ? ' · 超出素材时长' : ''}
                </button>
              ) : (
                <span className="tag">总评</span>
              )}
              <span className="text-sm text-muted">{review.authorName}</span>
              {onPrimary ? (
                <button
                  type="button"
                  aria-pressed={primaryId === review.id}
                  className={clsx(
                    'ml-auto min-h-10 rounded-[3px] px-2 text-sm font-semibold',
                    primaryId === review.id ? 'bg-navy text-white' : 'bg-surface text-navy',
                  )}
                  onClick={() => onPrimary(primaryId === review.id ? null : review)}
                >
                  {primaryId === review.id ? '已选主点评' : '本次先改'}
                </button>
              ) : (
                primaryId === review.id && <span className="tag">本次先改</span>
              )}
            </div>
            {review.body && <ReviewText text={review.body} />}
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
