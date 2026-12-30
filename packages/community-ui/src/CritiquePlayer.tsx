'use client';

import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight, Clock, Play, RotateCcw, Video } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { communityApi, communityCall } from './api';
import { hlsBuffer, pauseOutsideVideo, releaseHlsWhenIdle, releaseMedia } from './media-budget';
import { clinicSkillLabel } from './clinic-skills';
import { IdentityBar, isPersonaKey, PERSONA_LABELS } from './IdentityBar';

export interface ClinicAnchor {
  startMs: number;
  endMs?: number | null;
  set?: string | null;
  atSec?: number | null;
  label?: string | null;
}

export interface CritiqueCommentItem {
  id: string;
  body: string;
  anchor?: ClinicAnchor | null;
  skillTags?: string[] | null;
  personaSnapshot: {
    displayName: string;
    persona: string;
    verificationStatus?: string | null;
  };
}

/** 兼容毫秒 startMs 与遗留秒级 atSec，防止脏数据渲染出 NaN:NaN */
export function resolveAnchorMs(anchor?: ClinicAnchor | null): number | null {
  if (!anchor) return null;
  if (typeof anchor.startMs === 'number' && Number.isFinite(anchor.startMs)) {
    return Math.max(0, anchor.startMs);
  }
  if (typeof anchor.atSec === 'number' && Number.isFinite(anchor.atSec)) {
    return Math.max(0, Math.round(anchor.atSec * 1000));
  }
  return null;
}

/** 同一时刻只显示一个跳转按钮，保留投稿者设置的标题，补入点评独有的时间点。 */
export function critiqueTimeline(anchors: ClinicAnchor[], comments: CritiqueCommentItem[]) {
  const points = new Map<number, ClinicAnchor>();
  for (const anchor of [...anchors, ...comments.map((comment) => comment.anchor)]) {
    const ms = resolveAnchorMs(anchor);
    if (anchor && ms !== null && !points.has(ms)) points.set(ms, anchor);
  }
  return [...points.entries()].sort(([a], [b]) => a - b);
}

export function currentCritique(timeline: ReturnType<typeof critiqueTimeline>, positionMs: number) {
  for (let index = timeline.length - 1; index >= 0; index--) {
    const [ms, anchor] = timeline[index]!;
    if (ms > positionMs) continue;
    if (anchor.endMs != null && anchor.endMs > ms && positionMs >= anchor.endMs) return null;
    return ms;
  }
  return null;
}

export function critiqueNeighbors(commentTimes: number[], positionMs: number) {
  return {
    previous: commentTimes.filter((ms) => ms < positionMs).at(-1),
    next: commentTimes.find((ms) => ms > positionMs),
  };
}

/** 把毫秒时间锚点格式化为 mm:ss（看片会与作业按拍点评共用） */
export function formatAnchorMs(ms: number): string {
  if (!Number.isFinite(ms)) return '00:00';
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function nativeAppleHls(el: HTMLVideoElement): boolean {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const apple = /iPhone|iPad|iPod|Macintosh/.test(ua) && !/Chrome|CriOS|FxiOS|Android/.test(ua);
  return apple && Boolean(el.canPlayType('application/vnd.apple.mpegurl'));
}

/** 可点击的时间锚点胶囊（点击跳转到对应视频时刻） */
export function AnchorChip({
  anchor,
  active = false,
  onClick,
  variant = 'surface',
  className,
}: {
  anchor: ClinicAnchor;
  active?: boolean;
  onClick: () => void;
  variant?: 'surface' | 'card';
  className?: string;
}) {
  const ms = resolveAnchorMs(anchor);
  if (ms === null) return null;
  const caption = anchor.set || anchor.label || null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'time' : undefined}
      className={clsx(
        'inline-flex min-h-10 max-w-full items-center gap-1 rounded-[3px] px-2.5 py-1 text-left font-num text-xs font-semibold tabular-nums transition-colors [overflow-wrap:anywhere]',
        active
          ? 'bg-navy text-white shadow-[inset_0_-2px_0_var(--color-teng)]'
          : variant === 'card'
            ? 'border border-line bg-card text-navy hover:border-navy'
            : 'bg-surface text-navy hover:bg-navy hover:text-white',
        className,
      )}
    >
      <Clock className="size-3 shrink-0" aria-hidden="true" />
      <span className="shrink-0">{formatAnchorMs(ms)}</span>
      {caption ? <span>· {caption}</span> : null}
    </button>
  );
}

/** 技能标签列表（看片会与社区点评共用） */
export function SkillTagChips({
  tags,
  names,
  variant = 'pill',
  className,
}: {
  tags: { code: string; count?: number }[];
  names?: Record<string, string>;
  variant?: 'pill' | 'subtle';
  className?: string;
}) {
  if (!tags.length) return null;
  return (
    <div className={clsx('flex flex-wrap gap-1.5', className)}>
      {tags.map((item) => (
        <span
          key={item.code}
          className={clsx(
            'rounded-[3px] font-num',
            variant === 'pill'
              ? 'border border-line bg-white px-2 py-0.5 text-xs text-navy'
              : 'bg-surface px-1.5 py-0.5 text-xs text-muted',
          )}
        >
          {clinicSkillLabel(item.code, names)}
          {item.count != null ? ` · ${item.count}` : ''}
        </span>
      ))}
    </div>
  );
}

export interface CritiquePlayerLabels {
  playVideo?: string;
  loadingVideo?: string;
  videoError?: string;
  retryVideo?: string;
  previous?: string;
  next?: string;
  skills?: Record<string, string>;
  critiquesTitle?: string;
  critiquesEmpty?: string;
  verifiedLabel?: string;
  personaLabel?: (persona: string) => string;
}

/**
 * 官网与学堂共用的看片会时间锚点视频点评播放器（Phase 5 收口至 @xmarching/community-ui）：
 * - 按需调用 GET /api/v1/clinic-submissions/{id}/play 换取播放地址；
 * - 同时支持原生 MP4 与 HLS（.m3u8 按需加载 hls.js），点击即自动起播，签名过期或加载报错可一键重签；
 * - 支持底部锚点跳转与点评区点击时间锚点直跳对应秒数。
 */
export function CritiquePlayer({
  submissionId,
  anchors = [],
  comments,
  poster,
  layout = 'split',
  compact = false,
  labels,
  onTimeSecChange,
}: {
  submissionId: string;
  anchors?: ClinicAnchor[];
  comments: CritiqueCommentItem[];
  poster?: string;
  layout?: 'split' | 'stacked';
  compact?: boolean;
  labels?: CritiquePlayerLabels;
  onTimeSecChange?: (sec: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerRef = useRef<HTMLDivElement | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const [playUrl, setPlayUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(false);
  const [positionMs, setPositionMs] = useState(-1);
  const timeline = useMemo(() => critiqueTimeline(anchors, comments), [anchors, comments]);
  const commentTimes = useMemo(() => critiqueTimeline([], comments).map(([ms]) => ms), [comments]);
  const activeAnchor = currentCritique(timeline, positionMs);
  const { previous, next } = critiqueNeighbors(commentTimes, positionMs);

  const playLabel = labels?.playVideo ?? '播放送审视频';
  const loadingLabel = labels?.loadingVideo ?? '加载中…';
  const errorLabel = labels?.videoError ?? '视频暂时无法加载，请点击重试。';
  const critiquesTitle = labels?.critiquesTitle ?? '专家按时间锚点点评';
  const critiquesEmpty = labels?.critiquesEmpty ?? '还没有公开点评。';
  const verifiedLabel = labels?.verifiedLabel ?? '已认证';
  const resolvePersona = (p: string) =>
    labels?.personaLabel ? labels.personaLabel(p) : isPersonaKey(p) ? PERSONA_LABELS[p] : p;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !playUrl || err) return;
    const detach = pauseOutsideVideo(el);
    let cancelled = false;
    let destroy: (() => void) | undefined;

    const applySeekAndPlay = () => {
      if (pendingSeekRef.current != null && Number.isFinite(pendingSeekRef.current)) {
        el.currentTime = pendingSeekRef.current / 1000;
        pendingSeekRef.current = null;
      }
      void el.play().catch(() => {});
    };

    // HLS 清单就绪时首片可能尚未到达，两种播放路径均等元数据就绪再消费最后一次跳转。
    el.addEventListener('loadedmetadata', applySeekAndPlay, { once: true });
    const isHls = /\.m3u8(?:$|\?)/i.test(playUrl);
    if (!isHls || nativeAppleHls(el)) {
      el.src = playUrl;
    } else {
      void import('hls.js')
        .then(({ default: Hls }) => {
          if (cancelled) return;
          if (!Hls.isSupported()) {
            setErr(true);
            return;
          }
          const hls = new Hls(hlsBuffer('review'));
          destroy = releaseHlsWhenIdle(el, hls);
          hls.loadSource(playUrl);
          hls.attachMedia(el);
          hls.on(Hls.Events.ERROR, (_, data) => {
            if (!cancelled && data.fatal) setErr(true);
          });
        })
        .catch(() => {
          if (!cancelled) setErr(true);
        });
    }

    return () => {
      cancelled = true;
      el.removeEventListener('loadedmetadata', applySeekAndPlay);
      detach();
      destroy?.();
      releaseMedia(el);
    };
  }, [playUrl, err]);

  const loadVideo = async (seekMs?: number, forceReload = false) => {
    if (playUrl && !forceReload && !err) {
      if (seekMs != null && Number.isFinite(seekMs) && videoRef.current) {
        videoRef.current.currentTime = seekMs / 1000;
        void videoRef.current.play().catch(() => {});
      }
      return;
    }
    if (seekMs != null && Number.isFinite(seekMs)) {
      pendingSeekRef.current = seekMs;
      setPositionMs(seekMs);
    }
    if (loading) return;
    setLoading(true);
    setErr(false);
    if (forceReload) setPlayUrl(null);
    try {
      const data = await communityCall(() =>
        communityApi.GET('/api/v1/clinic-submissions/{id}/play', {
          params: { path: { id: submissionId } },
        }),
      );
      setPlayUrl(data.url);
    } catch {
      setErr(true);
    } finally {
      setLoading(false);
    }
  };

  const seekTo = (ms: number) => {
    if (!Number.isFinite(ms)) return;
    setPositionMs(ms);
    // 只有用户明确请求跳转时才带回画面，正常播放、暂停和阅读不滚动页面。
    playerRef.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    if (videoRef.current && playUrl && !err) {
      if (!videoRef.current.readyState) {
        pendingSeekRef.current = ms;
        return;
      }
      videoRef.current.currentTime = ms / 1000;
      void videoRef.current.play().catch(() => {});
    } else {
      void loadVideo(ms, err);
    }
  };

  return (
    <div
      className={clsx(
        layout === 'split'
          ? 'grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]'
          : 'space-y-4',
      )}
    >
      <div className="min-w-0">
        <div ref={playerRef} className="scroll-mt-24">
          {playUrl && !err ? (
            <video
              ref={videoRef}
              controls
              playsInline
              poster={poster}
              onError={() => setErr(true)}
              onTimeUpdate={(event) => {
                const sec = event.currentTarget.currentTime;
                if (!Number.isFinite(sec) || pendingSeekRef.current !== null) return;
                setPositionMs(Math.round(sec * 1000));
                onTimeSecChange?.(Math.floor(sec));
              }}
              className="aspect-video w-full rounded-[3px] bg-navy-deep"
            />
          ) : (
            <div
              className={clsx(
                'flex flex-col items-center justify-center rounded-[3px] border border-line bg-surface px-4 text-center',
                compact ? 'h-36' : 'aspect-video',
              )}
            >
              <Video
                className={clsx(compact ? 'size-6' : 'size-8', 'text-navy/65')}
                aria-hidden="true"
              />
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadVideo(activeAnchor ?? undefined, true)}
                className="btn btn-flag btn-sm mt-3 disabled:opacity-50"
              >
                {err ? (
                  <RotateCcw className="size-4" aria-hidden="true" />
                ) : (
                  <Play className="size-4" aria-hidden="true" />
                )}
                {loading ? loadingLabel : err ? (labels?.retryVideo ?? '重新加载视频') : playLabel}
              </button>
              {err && <p className="mt-2 text-sm text-zhu-text">{errorLabel}</p>}
            </div>
          )}
        </div>
        {timeline.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {timeline.map(([ms, a]) => (
              <AnchorChip
                key={ms}
                anchor={a}
                active={activeAnchor === ms}
                variant="card"
                onClick={() => seekTo(ms)}
              />
            ))}
          </div>
        )}
        {commentTimes.length > 3 && (
          <div className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm font-medium text-navy">
            <button
              type="button"
              disabled={previous === undefined}
              onClick={() => previous !== undefined && seekTo(previous)}
              className="inline-flex min-h-11 items-center gap-1 disabled:opacity-50"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              {labels?.previous ?? '上一条点评'}
            </button>
            <button
              type="button"
              disabled={next === undefined}
              onClick={() => next !== undefined && seekTo(next)}
              className="inline-flex min-h-11 items-center gap-1 disabled:opacity-50"
            >
              {labels?.next ?? '下一条点评'}
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div className="min-w-0">
        {!compact && <h3 className="font-serif text-base font-bold text-navy">{critiquesTitle}</h3>}
        {comments.length > 0 ? (
          <ul className={clsx('divide-y divide-line', !compact && 'mt-3')}>
            {comments.map((c) => {
              const ms = resolveAnchorMs(c.anchor);
              const current = ms !== null && activeAnchor === ms;
              return (
                <li
                  key={c.id}
                  aria-current={current ? 'time' : undefined}
                  className={clsx(
                    'border-l-2 py-3 pl-3 first:pt-0 [overflow-wrap:anywhere]',
                    current ? 'border-l-teng-deep bg-teng-soft/40' : 'border-l-transparent',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <IdentityBar
                      displayName={c.personaSnapshot.displayName}
                      persona={c.personaSnapshot.persona}
                      personaLabel={resolvePersona(c.personaSnapshot.persona)}
                      verified={c.personaSnapshot.verificationStatus === 'VERIFIED'}
                      verifiedLabel={verifiedLabel}
                    />
                    {c.anchor && ms !== null && (
                      <AnchorChip
                        anchor={c.anchor}
                        active={activeAnchor === ms}
                        onClick={() => seekTo(ms)}
                      />
                    )}
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink">
                    {c.body}
                  </p>
                  {c.skillTags && c.skillTags.length > 0 && (
                    <SkillTagChips
                      tags={c.skillTags.map((code) => ({ code }))}
                      names={labels?.skills}
                      variant="subtle"
                      className="mt-1.5"
                    />
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          !compact && <p className="mt-3 text-sm text-muted">{critiquesEmpty}</p>
        )}
      </div>
    </div>
  );
}
