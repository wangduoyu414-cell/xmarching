'use client';

import { clsx } from 'clsx';
import { Clock, Play, RotateCcw, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { communityApi, communityCall } from './api';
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
      className={clsx(
        'inline-flex items-center gap-1 rounded-[3px] px-2.5 py-1 font-num text-xs font-semibold transition-colors',
        active
          ? 'bg-navy text-white'
          : variant === 'card'
            ? 'border border-line bg-card text-navy hover:border-navy'
            : 'bg-surface text-navy hover:bg-navy hover:text-white',
        className,
      )}
    >
      <Clock className="size-3" aria-hidden="true" />
      <span>{formatAnchorMs(ms)}</span>
      {caption ? <span>· {caption}</span> : null}
    </button>
  );
}

/** 技能标签列表（看片会与社区点评共用） */
export function SkillTagChips({
  tags,
  variant = 'pill',
  className,
}: {
  tags: { code: string; count?: number }[];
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
              : 'bg-surface px-1.5 py-0.5 text-[11px] text-muted',
          )}
        >
          {item.code}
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
  const pendingSeekRef = useRef<number | null>(null);
  const [playUrl, setPlayUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(false);
  const [activeAnchor, setActiveAnchor] = useState<number | null>(null);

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
    if (!el || !playUrl) return;
    let cancelled = false;
    let destroy: (() => void) | undefined;

    const applySeekAndPlay = () => {
      if (pendingSeekRef.current != null && Number.isFinite(pendingSeekRef.current)) {
        el.currentTime = pendingSeekRef.current / 1000;
        pendingSeekRef.current = null;
      }
      void el.play().catch(() => {});
    };

    const isHls = /\.m3u8(?:$|\?)/i.test(playUrl);
    if (!isHls || nativeAppleHls(el)) {
      el.src = playUrl;
      const onReady = () => applySeekAndPlay();
      el.addEventListener('loadedmetadata', onReady, { once: true });
      destroy = () => el.removeEventListener('loadedmetadata', onReady);
    } else {
      void import('hls.js')
        .then(({ default: Hls }) => {
          if (cancelled) return;
          if (!Hls.isSupported()) {
            setErr(true);
            return;
          }
          const hls = new Hls();
          hls.loadSource(playUrl);
          hls.attachMedia(el);
          hls.on(Hls.Events.MANIFEST_PARSED, () => applySeekAndPlay());
          hls.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal) setErr(true);
          });
          destroy = () => hls.destroy();
        })
        .catch(() => {
          if (!cancelled) setErr(true);
        });
    }

    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [playUrl]);

  const loadVideo = async (seekMs?: number, forceReload = false) => {
    if (playUrl && !forceReload && !err) {
      if (seekMs != null && Number.isFinite(seekMs) && videoRef.current) {
        videoRef.current.currentTime = seekMs / 1000;
        void videoRef.current.play().catch(() => {});
      }
      return;
    }
    setLoading(true);
    setErr(false);
    if (seekMs != null && Number.isFinite(seekMs)) {
      pendingSeekRef.current = seekMs;
      setActiveAnchor(seekMs);
    }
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
    setActiveAnchor(ms);
    if (videoRef.current && playUrl && !err) {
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
      <div>
        {playUrl && !err ? (
          <video
            ref={videoRef}
            controls
            playsInline
            poster={poster}
            onError={() => setErr(true)}
            onTimeUpdate={() => {
              if (
                onTimeSecChange &&
                videoRef.current &&
                Number.isFinite(videoRef.current.currentTime)
              ) {
                onTimeSecChange(Math.floor(videoRef.current.currentTime));
              }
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
              {loading ? loadingLabel : err ? '重新加载视频' : playLabel}
            </button>
            {err && <p className="mt-2 text-xs text-zhu">{errorLabel}</p>}
          </div>
        )}

        {anchors.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {anchors.map((a, idx) => {
              const ms = resolveAnchorMs(a);
              if (ms === null) return null;
              return (
                <AnchorChip
                  key={`${ms}-${idx}`}
                  anchor={a}
                  active={activeAnchor === ms}
                  variant="card"
                  onClick={() => seekTo(ms)}
                />
              );
            })}
          </div>
        )}
      </div>

      <div className="min-w-0">
        {!compact && <h3 className="font-serif text-base font-bold text-navy">{critiquesTitle}</h3>}
        {comments.length > 0 ? (
          <ul className={clsx('divide-y divide-line', !compact && 'mt-3')}>
            {comments.map((c) => {
              const ms = resolveAnchorMs(c.anchor);
              return (
                <li key={c.id} className="py-3 first:pt-0">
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
