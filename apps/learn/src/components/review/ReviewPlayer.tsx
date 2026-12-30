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
import { audioLifetime, refreshedVoice } from './review-access';

type ReviewActions = {
  onPrimaryMount?: (node: HTMLElement | null) => void;
  onRefreshReviews: () => Promise<Review[]>;
};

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
  onPrimaryMount,
  onRefreshReviews,
  onRefresh,
}: ReviewActions & {
  media: SubmissionMedia;
  kind: 'VIDEO' | 'AUDIO';
  reviews: Review[];
  primaryId?: string;
  timing?: Timing;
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
  }, [primaryId, duration, position, unavailable]);

  const seek = (startMs: number, play = false) => {
    const element = ref.current;
    if (!element || unavailable || !inClip(startMs, duration)) return;
    element.pause();
    element.currentTime = startMs / 1000;
    setMs(startMs);
    setBlocked(false);
    if (play) {
      if (element instanceof HTMLVideoElement) element.scrollIntoView({ block: 'center' });
      void element.play().catch(() => setBlocked(true));
    }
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
      className="scroll-mt-20"
      onPlayCapture={(event) => {
        for (const other of event.currentTarget.querySelectorAll<HTMLMediaElement>('video,audio'))
          if (other !== event.target && !other.paused) other.pause();
      }}
    >
      {primary && (
        <div
          key={primary.id}
          ref={onPrimaryMount}
          tabIndex={onPrimaryMount ? -1 : undefined}
          className="card-flat mx-4 mb-3 scroll-mt-32 break-words border-l-[3px] border-teng px-4 py-3"
        >
          <p className="title text-base tabular-nums text-navy">
            本次先改{point && ' · ' + pointText(point)}
          </p>
          {primary.body && <ReviewText text={primary.body} />}
          {primary.audioUrl && (
            <ReviewAudio
              key={primary.audioFileId ?? primary.id}
              review={primary}
              refresh={onRefreshReviews}
            />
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
                  'h-10 min-w-12 rounded-[3px] px-2 font-num text-[0.9375rem]',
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
        onRefreshReviews={onRefreshReviews}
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

function ReviewAudio({
  review,
  refresh,
}: {
  review: Review;
  refresh: ReviewActions['onRefreshReviews'];
}) {
  const player = useRef<HTMLAudioElement>(null);
  const [source, setSource] = useState<Pick<Review, 'audioUrl' | 'expiresAt'> | null>(null);
  const [problem, setProblem] = useState<'expired' | 'playback' | 'refresh' | null>(null);
  const [loading, setLoading] = useState(false);
  const { audioUrl, expiresAt } = source ?? review;
  useEffect(() => {
    const element = player.current;
    return () => element?.pause();
  }, [problem]);
  useEffect(() => {
    const remaining = audioLifetime(expiresAt, Date.now());
    if (problem || remaining == null) return;
    const expiry = window.setTimeout(() => {
      if (player.current?.paused) setProblem('expired');
    }, remaining);
    return () => window.clearTimeout(expiry);
  }, [audioUrl, expiresAt, problem]);

  const renew = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const visible = await refresh();
      const next = refreshedVoice(visible, review, Date.now());
      if (!next) {
        setProblem('refresh');
        return;
      }
      setSource(next);
      setProblem(null);
    } catch {
      setProblem('refresh');
    } finally {
      setLoading(false);
    }
  };

  if (problem)
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-3 rounded-[3px] bg-surface px-3 py-1 text-sm">
        <p role="status" className="text-muted">
          {problem === 'expired'
            ? '语音链接已过期。'
            : problem === 'refresh'
              ? '暂时无法获取语音，请稍后再试。'
              : '语音播放失败。'}
        </p>
        <button
          type="button"
          className="min-h-11 font-semibold text-navy underline disabled:opacity-50"
          disabled={loading}
          onClick={renew}
        >
          {loading ? '正在获取…' : '重新获取语音'}
        </button>
      </div>
    );

  return (
    <audio
      ref={player}
      controls
      aria-label="语音点评"
      preload="none"
      src={audioUrl}
      className="mt-2 h-10 w-full"
      onPlay={(event) => {
        if (audioLifetime(expiresAt, Date.now()) === 0) {
          event.currentTarget.pause();
          setProblem('expired');
          return;
        }
        // 播放期间保持当前地址，后台重读其他点评不重置进度。
        setSource({ audioUrl, expiresAt });
      }}
      onPause={() => setSource(null)}
      onError={() => setProblem('playback')}
    />
  );
}

function ReviewText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 110 || text.split('\n').length > 4;
  return (
    <>
      <p className={clsx('lesson-copy mt-2 whitespace-pre-line', long && !open && 'line-clamp-3')}>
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
  onPrimaryMount,
  onRefreshReviews,
}: ReviewActions & {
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
            ref={primaryId === review.id ? onPrimaryMount : undefined}
            tabIndex={primaryId === review.id && onPrimaryMount ? -1 : undefined}
            className={clsx(
              'card-flat scroll-mt-32 px-4 py-3 [overflow-wrap:anywhere]',
              !onPrimary && primaryId === review.id && 'border-l-[3px] border-teng',
              active && 'shadow-[inset_3px_0_0_var(--color-teng),0_0_0_1px_var(--color-line)]',
            )}
          >
            <div className="flex flex-wrap items-center gap-2">
              {anchor ? (
                <button
                  type="button"
                  disabled={!onSeek || !valid}
                  onClick={() => onSeek?.(anchor.startMs)}
                  className="min-h-11 max-w-full break-words rounded-[3px] bg-navy px-2 py-1 text-left font-num text-[0.9375rem] text-white disabled:bg-surface disabled:text-muted"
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
              <ReviewAudio
                key={review.audioFileId ?? review.id}
                review={review}
                refresh={onRefreshReviews}
              />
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
