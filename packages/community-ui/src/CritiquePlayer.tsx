'use client';

import { clsx } from 'clsx';
import { Clock, Play, Video } from 'lucide-react';
import { useRef, useState } from 'react';
import { communityApi, communityCall } from './api';
import { IdentityBar, isPersonaKey, PERSONA_LABELS } from './IdentityBar';

export interface ClinicAnchor {
  startMs: number;
  endMs?: number | null;
  set?: string | null;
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

/** 把毫秒时间锚点格式化为 mm:ss（看片会与作业按拍点评共用） */
export function formatAnchorMs(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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
      <span>{formatAnchorMs(anchor.startMs)}</span>
      {anchor.set ? <span>· {anchor.set}</span> : null}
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
 * - 支持底部锚点跳转与点评区点击时间锚点直跳对应秒数；
 * - 可选 onTimeSecChange 供学堂专家点评表单自动回填当前播放秒数。
 */
export function CritiquePlayer({
  submissionId,
  anchors = [],
  comments,
  layout = 'split',
  compact = false,
  labels,
  onTimeSecChange,
}: {
  submissionId: string;
  anchors?: ClinicAnchor[];
  comments: CritiqueCommentItem[];
  layout?: 'split' | 'stacked';
  compact?: boolean;
  labels?: CritiquePlayerLabels;
  onTimeSecChange?: (sec: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playUrl, setPlayUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(false);
  const [activeAnchor, setActiveAnchor] = useState<number | null>(null);

  const playLabel = labels?.playVideo ?? '播放送审视频';
  const loadingLabel = labels?.loadingVideo ?? '加载中…';
  const errorLabel = labels?.videoError ?? '视频暂时无法加载，请稍后再试。';
  const critiquesTitle = labels?.critiquesTitle ?? '专家按时间锚点点评';
  const critiquesEmpty = labels?.critiquesEmpty ?? '还没有公开点评。';
  const verifiedLabel = labels?.verifiedLabel ?? '已认证';
  const resolvePersona = (p: string) =>
    labels?.personaLabel ? labels.personaLabel(p) : isPersonaKey(p) ? PERSONA_LABELS[p] : p;

  const loadVideo = async (seekMs?: number) => {
    if (playUrl) {
      if (seekMs != null && videoRef.current) {
        videoRef.current.currentTime = seekMs / 1000;
        void videoRef.current.play().catch(() => {});
      }
      return;
    }
    setLoading(true);
    setErr(false);
    try {
      const data = await communityCall(() =>
        communityApi.GET('/api/v1/clinic-submissions/{id}/play', {
          params: { path: { id: submissionId } },
        }),
      );
      setPlayUrl(data.url);
      if (seekMs != null) setActiveAnchor(seekMs);
    } catch {
      setErr(true);
    } finally {
      setLoading(false);
    }
  };

  const seekTo = (ms: number) => {
    setActiveAnchor(ms);
    if (videoRef.current && playUrl) {
      videoRef.current.currentTime = ms / 1000;
      void videoRef.current.play().catch(() => {});
    } else {
      void loadVideo(ms);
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
        {playUrl ? (
          <video
            ref={videoRef}
            src={playUrl}
            controls
            playsInline
            onLoadedMetadata={() => {
              if (activeAnchor != null && videoRef.current) {
                videoRef.current.currentTime = activeAnchor / 1000;
              }
            }}
            onTimeUpdate={() => {
              if (onTimeSecChange && videoRef.current) {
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
              onClick={() => void loadVideo()}
              className="btn btn-flag btn-sm mt-3 disabled:opacity-50"
            >
              <Play className="size-4" aria-hidden="true" />
              {loading ? loadingLabel : playLabel}
            </button>
            {err && <p className="mt-2 text-xs text-zhu">{errorLabel}</p>}
          </div>
        )}

        {anchors.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {anchors.map((a, idx) => (
              <AnchorChip
                key={`${a.startMs}-${idx}`}
                anchor={a}
                active={activeAnchor === a.startMs}
                variant="card"
                onClick={() => seekTo(a.startMs)}
              />
            ))}
          </div>
        )}
      </div>

      <div className="min-w-0">
        {!compact && <h3 className="font-serif text-base font-bold text-navy">{critiquesTitle}</h3>}
        {comments.length > 0 ? (
          <ul className={clsx('divide-y divide-line', !compact && 'mt-3')}>
            {comments.map((c) => (
              <li key={c.id} className="py-3 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <IdentityBar
                    displayName={c.personaSnapshot.displayName}
                    persona={c.personaSnapshot.persona}
                    personaLabel={resolvePersona(c.personaSnapshot.persona)}
                    verified={c.personaSnapshot.verificationStatus === 'VERIFIED'}
                    verifiedLabel={verifiedLabel}
                  />
                  {c.anchor && (
                    <AnchorChip
                      anchor={c.anchor}
                      active={activeAnchor === c.anchor.startMs}
                      onClick={() => seekTo(c.anchor!.startMs)}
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
            ))}
          </ul>
        ) : (
          !compact && <p className="mt-3 text-sm text-muted">{critiquesEmpty}</p>
        )}
      </div>
    </div>
  );
}
