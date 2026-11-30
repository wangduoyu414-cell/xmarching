'use client';

import { IdentityBar, isPersonaKey } from '@xmarching/community-ui';
import { Clock, Play, Video } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { api, call } from '@/lib/client';
import type { ClinicComment, ClinicSubmission } from '@/lib/types';

function formatMs(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * 看片会单条投稿的视频与时间锚点点评区（WP2.4 / FR-57）：
 * 点击加载调用 GET /api/v1/clinic-submissions/{id}/play 取播放地址；
 * 点击点评里的 startMs 时间锚点直接跳转到视频对应时刻。
 */
export function ClinicSubmissionViewer({
  submission,
  comments,
}: {
  submission: ClinicSubmission;
  comments: ClinicComment[];
}) {
  const t = useTranslations('clinics');
  const tq = useTranslations('qa');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playUrl, setPlayUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(false);
  const [activeAnchor, setActiveAnchor] = useState<number | null>(null);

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
      const data = await call(() =>
        api.GET('/api/v1/clinic-submissions/{id}/play', {
          params: { path: { id: submission.id } },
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
    <article className="card overflow-hidden">
      <div className="border-b border-line bg-surface/50 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-muted">{t('questions')}</p>
          <span className="font-num text-xs text-muted">
            {t('reviewCount', { count: submission.reviewCount })}
          </span>
        </div>
        <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink">
          {submission.questions}
        </p>
        {submission.skillSummary.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {submission.skillSummary.map((s) => (
              <span
                key={s.code}
                className="rounded-btn border border-line bg-white px-2 py-0.5 font-num text-xs text-navy"
              >
                {s.code} · {s.count}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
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
              className="aspect-video w-full rounded-[3px] bg-navy-deep"
            />
          ) : (
            <div className="flex aspect-video flex-col items-center justify-center rounded-[3px] border border-line bg-surface px-4 text-center">
              <Video className="size-8 text-navy/60" aria-hidden="true" />
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadVideo()}
                className="btn btn-flag btn-sm mt-3"
              >
                <Play className="size-4" aria-hidden="true" />
                {loading ? t('loadingVideo') : t('playVideo')}
              </button>
              {err && <p className="mt-2 text-xs text-zhu">{t('videoError')}</p>}
            </div>
          )}

          {submission.anchors.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {submission.anchors.map((a, idx) => (
                <button
                  key={`${a.startMs}-${idx}`}
                  type="button"
                  onClick={() => seekTo(a.startMs)}
                  className="inline-flex items-center gap-1 rounded-btn border border-line bg-card px-2.5 py-1 font-num text-xs text-navy hover:border-navy"
                >
                  <Clock className="size-3" aria-hidden="true" />
                  {formatMs(a.startMs)}
                  {a.set ? ` · ${a.set}` : ''}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0">
          <h3 className="font-serif text-base font-bold text-navy">{t('critiques')}</h3>
          {comments.length ? (
            <ul className="mt-3 divide-y divide-line">
              {comments.map((c) => (
                <li key={c.id} className="py-3 first:pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <IdentityBar
                      displayName={c.personaSnapshot.displayName}
                      persona={c.personaSnapshot.persona}
                      personaLabel={
                        isPersonaKey(c.personaSnapshot.persona)
                          ? tq(`persona.${c.personaSnapshot.persona}`)
                          : c.personaSnapshot.persona
                      }
                      verified={c.personaSnapshot.verificationStatus === 'VERIFIED'}
                      verifiedLabel={tq('verified')}
                    />
                    {c.anchor && (
                      <button
                        type="button"
                        onClick={() => seekTo(c.anchor!.startMs)}
                        className="inline-flex items-center gap-1 rounded-btn bg-surface px-2 py-0.5 font-num text-xs font-semibold text-navy hover:bg-navy hover:text-white"
                      >
                        <Clock className="size-3" aria-hidden="true" />
                        {formatMs(c.anchor.startMs)}
                        {c.anchor.set ? ` · ${c.anchor.set}` : ''}
                      </button>
                    )}
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink">
                    {c.body}
                  </p>
                  {c.skillTags && c.skillTags.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {c.skillTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-btn bg-surface px-1.5 py-0.5 font-num text-[11px] text-muted"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">{t('critiquesEmpty')}</p>
          )}
        </div>
      </div>
    </article>
  );
}
