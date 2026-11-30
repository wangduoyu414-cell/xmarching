'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Play, Radio, Send, Video } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { siteHref, useMe } from '@/lib/session';

function fmtMs(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

/**
 * 学堂看片会参与页（WP2.4 / FR-57）：
 * 供认证乐团成员/领队投稿（POST /clinics/{id}/submissions），以及专家/老师按时间锚点写点评（POST /comments）。
 */
export function ClinicSubmitView({ id }: { id: string }) {
  const { me, loading } = useMe();
  const queryClient = useQueryClient();
  const [workId, setWorkId] = useState('');
  const [questions, setQuestions] = useState('');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'EXPERTS' | 'TEAM'>('PUBLIC');
  const [showForm, setShowForm] = useState(false);

  const clinic = useQuery({
    queryKey: ['clinic', id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/clinics/{id}', { params: { path: { id }, query: { lang: 'zh-CN' } } }),
      ),
    enabled: Boolean(me),
  });

  const submissions = useQuery({
    queryKey: ['clinic-submissions', id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/clinic-submissions', {
          params: { query: { sessionId: id, pageSize: 50, lang: 'zh-CN' } },
        }),
      ),
    enabled: Boolean(me),
  });

  const submitWork = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/clinics/{id}/submissions', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            workId: workId.trim(),
            questions: questions.trim(),
            visibility,
          },
        }),
      ),
    onSuccess: () => {
      setWorkId('');
      setQuestions('');
      setShowForm(false);
      void queryClient.invalidateQueries({ queryKey: ['clinic-submissions', id] });
    },
  });

  if (loading) return <Skeleton rows={3} />;
  if (!me) {
    return (
      <main>
        <AppBar title="看片会" back="/community" />
        <LoginCard body="登录后向看片会投稿或按时间锚点参与点评。" />
      </main>
    );
  }
  if (clinic.isError) {
    return (
      <main>
        <AppBar title="看片会" back="/community" />
        <ErrorState error={clinic.error} retry={() => void clinic.refetch()} />
      </main>
    );
  }
  if (!clinic.data) return <Skeleton rows={3} />;

  const c = clinic.data;
  const subs = submissions.data?.items ?? [];

  return (
    <main className="pb-10">
      <AppBar
        title={c.title}
        back="/community"
        right={
          <a
            href={siteHref(`/community/clinics/${c.id}`)}
            className="pr-3 text-xs font-semibold text-navy hover:underline"
          >
            官网公开页
          </a>
        }
      />

      <div className="space-y-5 px-4 pt-4">
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <div>
            <p className="title text-lg text-navy">{c.title}</p>
            <p className="mt-0.5 text-xs text-muted">
              {c.mode === 'LIVE' ? '实时看片会' : '异步看片会'} · 状态：{c.status}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {c.liveSessionId && (
              <Link href={`/live/${c.liveSessionId}`} className="btn btn-navy btn-sm">
                <Radio aria-hidden="true" className="size-4" />
                进入看片直播间
              </Link>
            )}
            {c.status === 'OPEN' && !me.isMinor && (
              <button
                type="button"
                onClick={() => setShowForm((v) => !v)}
                className="btn btn-flag btn-sm"
              >
                {showForm ? '收起投稿' : '提交作品送审'}
              </button>
            )}
          </div>
        </div>

        {showForm && (
          <div className="card space-y-3 p-4 text-sm">
            <p className="font-semibold text-navy">向本场看片会提交作品</p>
            <label className="block font-semibold">
              作品 ID（来自本团作品页）
              <input
                value={workId}
                onChange={(e) => setWorkId(e.target.value)}
                placeholder="输入作品 ID"
                className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-3 font-normal"
              />
            </label>
            <label className="block font-semibold">
              希望专家重点点评的问题
              <textarea
                rows={3}
                value={questions}
                onChange={(e) => setQuestions(e.target.value)}
                placeholder="例如：第 16-32 拍行进转换时的队形间距与铜管音准问题。"
                className="mt-1 block w-full rounded-[3px] border border-line bg-surface px-3 py-2 font-normal"
              />
            </label>
            <label className="block font-semibold">
              点评可见范围
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'PUBLIC' | 'EXPERTS' | 'TEAM')}
                className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-2 font-normal"
              >
                <option value="PUBLIC">公开（审核后进官网看片会案例）</option>
                <option value="EXPERTS">仅专家与老师可见</option>
                <option value="TEAM">仅本团可见</option>
              </select>
            </label>
            {submitWork.isError && <p className="text-zhu">{errorText(submitWork.error)}</p>}
            <button
              type="button"
              disabled={!workId.trim() || !questions.trim() || submitWork.isPending}
              onClick={() => submitWork.mutate()}
              className="btn btn-flag btn-sm disabled:opacity-50"
            >
              {submitWork.isPending ? '提交中…' : '提交送审'}
            </button>
          </div>
        )}

        {submissions.isPending ? (
          <Skeleton rows={2} />
        ) : subs.length ? (
          <div className="space-y-4">
            {subs.map((sub) => (
              <SubmissionCard key={sub.id} clinicId={c.id} submission={sub} />
            ))}
          </div>
        ) : (
          <Empty title="还没有投稿" body="本场看片会开放投稿后，送审作品与专家点评会显示在这里。" />
        )}
      </div>
    </main>
  );
}

function SubmissionCard({
  clinicId,
  submission,
}: {
  clinicId: string;
  submission: {
    id: string;
    workId: string;
    questions: string;
    canReview: boolean;
    reviewCount: number;
  };
}) {
  const queryClient = useQueryClient();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playUrl, setPlayUrl] = useState<string | null>(null);
  const [loadingPlay, setLoadingPlay] = useState(false);
  const [body, setBody] = useState('');
  const [anchorSec, setAnchorSec] = useState('0');
  const [skillTag, setSkillTag] = useState('');

  const comments = useQuery({
    queryKey: ['clinic-comments', clinicId, submission.workId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/comments', {
          params: {
            query: {
              targetType: 'WORK',
              targetId: submission.workId,
              clinicSessionId: clinicId,
              pageSize: 50,
            },
          },
        }),
      ),
  });

  const postCritique = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/comments', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            targetType: 'WORK',
            targetId: submission.workId,
            clinicSessionId: clinicId,
            visibility: 'PUBLIC',
            body: body.trim(),
            anchor: { startMs: Math.max(0, Math.round(Number(anchorSec || 0) * 1000)) },
            ...(skillTag.trim() ? { skillTags: [skillTag.trim()] } : {}),
          },
        }),
      ),
    onSuccess: () => {
      setBody('');
      void queryClient.invalidateQueries({
        queryKey: ['clinic-comments', clinicId, submission.workId],
      });
    },
  });

  const loadPlay = async () => {
    setLoadingPlay(true);
    try {
      const data = await call(() =>
        api.GET('/api/v1/clinic-submissions/{id}/play', {
          params: { path: { id: submission.id } },
        }),
      );
      setPlayUrl(data.url);
    } finally {
      setLoadingPlay(false);
    }
  };

  return (
    <article className="card space-y-4 p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="whitespace-pre-line font-medium text-ink">{submission.questions}</p>
        <span className="shrink-0 font-num text-xs text-muted">{submission.reviewCount} 条点评</span>
      </div>

      {playUrl ? (
        <video
          ref={videoRef}
          src={playUrl}
          controls
          playsInline
          onTimeUpdate={() => {
            if (videoRef.current) setAnchorSec(String(Math.floor(videoRef.current.currentTime)));
          }}
          className="aspect-video w-full rounded-[3px] bg-navy-deep"
        />
      ) : (
        <button
          type="button"
          disabled={loadingPlay}
          onClick={() => void loadPlay()}
          className="flex h-36 w-full flex-col items-center justify-center rounded-[3px] border border-line bg-surface text-navy"
        >
          <Video aria-hidden="true" className="size-6" />
          <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold">
            <Play aria-hidden="true" className="size-3.5" />
            {loadingPlay ? '加载中…' : '播放送审视频'}
          </span>
        </button>
      )}

      {(comments.data?.items.length ?? 0) > 0 && (
        <ul className="divide-y divide-line">
          {comments.data!.items.map((c) => (
            <li key={c.id} className="py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-ink">{c.personaSnapshot.displayName}</span>
                {c.anchor && (
                  <button
                    type="button"
                    onClick={() => {
                      if (videoRef.current) {
                        videoRef.current.currentTime = c.anchor!.startMs / 1000;
                        void videoRef.current.play().catch(() => {});
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-[3px] bg-surface px-2 py-0.5 font-num text-navy"
                  >
                    <Clock aria-hidden="true" className="size-3" />
                    {fmtMs(c.anchor.startMs)}
                  </button>
                )}
              </div>
              <p className="mt-1 whitespace-pre-line text-sm text-ink">{c.body}</p>
            </li>
          ))}
        </ul>
      )}

      {submission.canReview && (
        <div className="space-y-2 border-t border-line pt-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-semibold">
              时间锚点（秒）
              <input
                type="number"
                min={0}
                value={anchorSec}
                onChange={(e) => setAnchorSec(e.target.value)}
                className="mt-1 block h-9 w-full rounded-[3px] border border-line bg-surface px-2 font-normal"
              />
            </label>
            <label className="text-xs font-semibold">
              技能标签（可选）
              <input
                value={skillTag}
                onChange={(e) => setSkillTag(e.target.value)}
                placeholder="如 demo.joints"
                className="mt-1 block h-9 w-full rounded-[3px] border border-line bg-surface px-2 font-normal"
              />
            </label>
          </div>
          <textarea
            rows={2}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="写下对应时间点的动作、音准或队形点评…"
            className="block w-full rounded-[3px] border border-line bg-surface px-3 py-2 text-sm"
          />
          {postCritique.isError && <p className="text-xs text-zhu">{errorText(postCritique.error)}</p>}
          <button
            type="button"
            disabled={!body.trim() || postCritique.isPending}
            onClick={() => postCritique.mutate()}
            className="btn btn-navy btn-sm disabled:opacity-50"
          >
            <Send aria-hidden="true" className="size-3.5" />
            {postCritique.isPending ? '发送中…' : '发表时间锚点点评'}
          </button>
        </div>
      )}
    </article>
  );
}
