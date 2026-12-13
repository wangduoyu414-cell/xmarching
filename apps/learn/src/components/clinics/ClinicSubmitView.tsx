'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ResponseData } from '@xmarching/api-types';
import { clinicSkillLabel, CritiquePlayer, SkillTagChips } from '@xmarching/community-ui';
import { Radio, Send } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import { siteHref, useMe } from '@/lib/session';

/**
 * 学堂看片会参与页（WP2.4 / FR-57）：
 * 供认证乐团成员/领队投稿（POST /clinics/{id}/submissions），以及专家/老师按时间锚点写点评（POST /comments）。
 */
export function ClinicSubmitView({ id }: { id: string }) {
  const { me, loading, error } = useMe();
  const queryClient = useQueryClient();
  if (loading) return <Skeleton rows={3} />;
  if (error || !me) {
    return (
      <main>
        <AppBar title="看片会" back="/community" />
        {error ? (
          <ErrorState
            error={error}
            retry={() => void queryClient.invalidateQueries({ queryKey: ['me'] })}
          />
        ) : (
          <LoginCard body="登录后向看片会投稿或按时间锚点参与点评。" />
        )}
      </main>
    );
  }
  return <ClinicWorkspace key={`${me.id}:${id}`} id={id} me={me} />;
}

function ClinicWorkspace({ id, me }: { id: string; me: Me }) {
  const queryClient = useQueryClient();
  const [workId, setWorkId] = useState('');
  const [questions, setQuestions] = useState('');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'EXPERTS' | 'TEAM'>('PUBLIC');
  const [showForm, setShowForm] = useState(false);
  const skills = useQuery({
    queryKey: ['skill-nodes'],
    queryFn: () => call(() => api.GET('/api/v1/skill-nodes')),
    staleTime: 60 * 60_000,
  });

  const clinic = useQuery({
    queryKey: ['clinic', id, me.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/clinics/{id}', {
          params: { path: { id }, query: { lang: 'zh-CN' } },
          signal,
        }),
      ),
    gcTime: 0,
    retry: false,
  });

  const submissions = useQuery({
    queryKey: ['clinic-submissions', id, me.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/clinic-submissions', {
          params: { query: { sessionId: id, pageSize: 50, lang: 'zh-CN' } },
          signal,
        }),
      ),
    gcTime: 0,
    retry: false,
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
      void queryClient.invalidateQueries({ queryKey: ['clinic-submissions', id, me.id] });
    },
  });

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
  const subs = submissions.isSuccess ? submissions.data.items : [];
  const names = Object.fromEntries((skills.data ?? []).map(({ code, name }) => [code, name]));
  const statuses = { DRAFT: '筹备中', OPEN: '征集中', CLOSED: '已截止', PUBLISHED: '已公开' };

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
              {c.mode === 'LIVE' ? '实时看片会' : '异步看片会'} · {statuses[c.status]} ·{' '}
              <time dateTime={c.date}>
                {new Intl.DateTimeFormat('zh-CN', {
                  dateStyle: 'medium',
                  timeZone: 'Asia/Shanghai',
                }).format(new Date(c.date))}
              </time>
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

        {submissions.isError ? (
          <ErrorState error={submissions.error} retry={() => void submissions.refetch()} />
        ) : submissions.isPending ? (
          <Skeleton rows={2} />
        ) : subs.length ? (
          <div className="space-y-4">
            {subs.map((sub) => (
              <SubmissionCard
                key={sub.id}
                userId={me.id}
                clinicId={c.id}
                submission={sub}
                names={names}
              />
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
  userId,
  clinicId,
  submission,
  names,
}: {
  userId: string;
  clinicId: string;
  names: Record<string, string>;
  submission: ResponseData<'/api/v1/clinic-submissions', 'get'>['items'][number];
}) {
  const queryClient = useQueryClient();
  const [body, setBody] = useState('');
  const [anchorSec, setAnchorSec] = useState('0');
  const [anchorDirty, setAnchorDirty] = useState(false);
  const [playerSec, setPlayerSec] = useState(0);
  const [skillTag, setSkillTag] = useState('');

  const comments = useQuery({
    queryKey: ['clinic-comments', clinicId, submission.workId, userId],
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/comments', {
          signal,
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
            visibility: 'TEAM',
            body: body.trim(),
            anchor: { startMs: Math.max(0, Math.round(Number(anchorSec || 0) * 1000)) },
            ...(skillTag.trim() ? { skillTags: [skillTag.trim()] } : {}),
          },
        }),
      ),
    onSuccess: () => {
      setBody('');
      void queryClient.invalidateQueries({ queryKey: ['clinic-submissions', clinicId, userId] });
      void queryClient.invalidateQueries({
        queryKey: ['clinic-comments', clinicId, submission.workId, userId],
      });
    },
  });

  if (comments.isError)
    return <ErrorState error={comments.error} retry={() => void comments.refetch()} />;
  if (comments.isPending) return <Skeleton rows={2} />;
  const canReview =
    submission.canReview && ['ACCEPTED', 'REVIEWED', 'PUBLISHED'].includes(submission.status);
  return (
    <article className="card space-y-4 p-4 text-sm [overflow-wrap:anywhere]">
      <div className="flex items-start justify-between gap-3">
        <p className="whitespace-pre-line font-medium text-ink">{submission.questions}</p>
        <span className="shrink-0 font-num text-xs text-muted">
          {submission.reviewCount} 条点评
        </span>
      </div>

      <SkillTagChips tags={submission.skillSummary} names={names} />
      <CritiquePlayer
        submissionId={submission.id}
        labels={{ skills: names }}
        anchors={submission.anchors}
        comments={comments.data.items}
        layout="stacked"
        compact
        onTimeSecChange={(sec) => {
          setPlayerSec(sec);
          if (!anchorDirty) setAnchorSec(String(sec));
        }}
      />

      {canReview && (
        <div className="space-y-2 border-t border-line pt-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="text-xs font-semibold">
              <span className="flex items-center justify-between gap-2">
                <span>时间锚点（秒）</span>
                <button
                  type="button"
                  onClick={() => {
                    setAnchorSec(String(playerSec));
                    setAnchorDirty(false);
                  }}
                  className="font-normal text-navy underline underline-offset-2 hover:text-zhu"
                >
                  取当前播放时间 ({playerSec}s)
                </button>
              </span>
              <input
                type="number"
                min={0}
                value={anchorSec}
                onChange={(e) => {
                  setAnchorDirty(true);
                  setAnchorSec(e.target.value);
                }}
                className="mt-1 block h-9 w-full rounded-[3px] border border-line bg-surface px-2 font-normal"
              />
            </label>
            <label className="text-xs font-semibold">
              技能标签（可选）
              <select
                value={skillTag}
                onChange={(e) => setSkillTag(e.target.value)}
                className="mt-1 block h-9 w-full rounded-[3px] border border-line bg-surface px-2 font-normal"
              >
                <option value="">不添加技能标签</option>
                {Object.keys(names).map((code) => (
                  <option key={code} value={code}>
                    {clinicSkillLabel(code, names)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <textarea
            rows={2}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="写下对应时间点的动作、音准或队形点评…"
            className="block w-full rounded-[3px] border border-line bg-surface px-3 py-2 text-sm"
          />
          {postCritique.isError && (
            <p className="text-xs text-zhu">{errorText(postCritique.error)}</p>
          )}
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
