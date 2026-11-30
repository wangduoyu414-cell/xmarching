'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { CalendarClock, CheckCircle2, PlayCircle, Radio, ShieldAlert, Square } from 'lucide-react';
import Link from 'next/link';
import { type CSSProperties, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import {
  isLiveStaff,
  LIVE_STATUS,
  type LiveJoin,
  liveWindow,
  SCOPE_LABEL,
  useLiveSession,
} from '@/lib/live';
import { useMe } from '@/lib/session';

/**
 * 直播场次基础页（`/learn/live/[id]`）：
 * 承接官网赛事直播入口、专题直播条目与学堂课表跳转；支持入场验证、老师开播/停播与回放课时跳转。
 * 完整实时互动（心跳/60s 签到/预审弹幕/连麦/同步跟练/随堂测/课后汇总）在阶段 4 补齐。
 */
export function LiveRoomView({ id }: { id: string }) {
  const { me, loading } = useMe();
  const queryClient = useQueryClient();
  const session = useLiveSession(id, me, true);
  const [ticket, setTicket] = useState<LiveJoin | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['live-session', id] });
    void queryClient.invalidateQueries({ queryKey: ['live-sessions'] });
  };

  const join = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/live/{id}/join', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
        }),
      ),
    onSuccess: (data) => {
      setTicket(data);
      refresh();
    },
  });

  const transition = useMutation({
    mutationFn: (action: 'start' | 'end' | 'cancel') => {
      const version = session.data!.version;
      const params = { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } };
      return call(() =>
        action === 'start'
          ? api.POST('/api/v1/live/{id}/start', { params, body: { version } })
          : action === 'end'
            ? api.POST('/api/v1/live/{id}/end', { params, body: { version } })
            : api.POST('/api/v1/live/{id}/cancel', { params, body: { version } }),
      );
    },
    onSuccess: refresh,
  });

  if (loading) return <Skeleton rows={4} />;
  if (!me) {
    return (
      <main>
        <AppBar title="直播间" back="/live" />
        <LoginCard body="登录后进入直播间、参与互动或观看回放。" />
      </main>
    );
  }
  if (session.isPending) {
    return (
      <main>
        <AppBar title="直播间" back="/live" />
        <Skeleton rows={4} />
      </main>
    );
  }
  if (session.isError) {
    return (
      <main>
        <AppBar title="直播间" back="/live" />
        <ErrorState error={session.error} retry={() => void session.refetch()} />
      </main>
    );
  }

  const s = session.data;
  const st = LIVE_STATUS[s.status];
  const staff = isLiveStaff(s, me);
  const scope = SCOPE_LABEL[s.audienceScope.scopeType] ?? s.audienceScope.scopeType;

  return (
    <main className="pb-10">
      <AppBar title={s.title} back="/live" />
      <div className="space-y-4 px-4 pt-4">
        <section className="card px-4 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tag" style={{ '--tag': st.tone } as CSSProperties}>
              {s.status === 'LIVE' && <Radio aria-hidden="true" className="size-3" />}
              {st.label}
            </span>
            <span className="tag">{scope}</span>
            {staff && <span className="tag">主讲 / 助教</span>}
          </div>
          <h2 className="title mt-2 text-xl leading-snug">{s.title}</h2>
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted">
            <CalendarClock aria-hidden="true" className="size-4 shrink-0 text-faint" />
            <span>{liveWindow(s.startAt, s.endAt)}（北京时间）</span>
          </p>
          <p className="mt-2 text-xs text-muted">
            {[
              s.allowBulletComments ? '弹幕先审后发' : '弹幕已关闭',
              s.inviteOnlyMic ? '举手申请、老师邀麦' : '开放连麦',
              s.quizzes.length > 0 ? `${s.quizzes.length} 道随堂测` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {s.status === 'LIVE' && (
              <button
                type="button"
                disabled={join.isPending}
                onClick={() => join.mutate()}
                className="btn btn-flag btn-sm"
              >
                <Radio aria-hidden="true" className="size-4" />
                {join.isPending ? '正在进入…' : ticket ? '刷新入场凭据' : '进入直播间'}
              </button>
            )}
            {s.status === 'REPLAY_READY' && s.replayLessonId && (
              <Link href={`/lessons/${s.replayLessonId}`} className="btn btn-flag btn-sm">
                <PlayCircle aria-hidden="true" className="size-4" />
                播放直播回放
              </Link>
            )}
            {staff && s.status === 'SCHEDULED' && (
              <button
                type="button"
                disabled={transition.isPending}
                onClick={() => transition.mutate('start')}
                className="btn btn-flag btn-sm"
              >
                开始直播
              </button>
            )}
            {staff && s.status === 'LIVE' && (
              <button
                type="button"
                disabled={transition.isPending}
                onClick={() => {
                  if (window.confirm('结束这场直播？结束后系统会自动整理回放课时。')) {
                    transition.mutate('end');
                  }
                }}
                className="btn btn-ghost btn-sm"
              >
                <Square aria-hidden="true" className="size-3.5" />
                结束直播
              </button>
            )}
          </div>

          {(join.isError || transition.isError) && (
            <p role="alert" className="mt-3 text-sm text-zhu">
              {(() => {
                const err = join.error ?? transition.error;
                if (err instanceof ApiError && err.status === 403) {
                  return (
                    err.message || '你当前没有这场直播的入场权限（可能被移出或不在观看范围内）。'
                  );
                }
                return errorText(err);
              })()}
            </p>
          )}
        </section>

        {ticket && (
          <section className="card-flat px-4 py-4 text-sm">
            <p className="flex items-center gap-2 font-semibold text-lv-deep">
              <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
              已获得入场资格 · 角色 {ticket.role}
            </p>
            <p className="mt-1 font-num text-xs text-muted">
              房间号：{ticket.roomId} · 通道：{ticket.provider}
              {ticket.privateMapKey ? '（含权限票据）' : ''}
            </p>
            {ticket.provider === 'MOCK' && (
              <p className="mt-2 flex items-start gap-2 rounded-[3px] bg-teng-soft px-3 py-2 text-xs text-teng-deep">
                <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>
                  当前为本机模拟直播通道（MOCK），不连接真实 TRTC
                  音视频；完整互动控场与回放联调将在此直播间继续扩展。
                </span>
              </p>
            )}
          </section>
        )}

        {s.status === 'ENDED' && !s.replayLessonId && (
          <p className="rounded-[4px] bg-surface px-4 py-3 text-sm text-muted">
            直播已结束，回放课时正在整理中，稍后刷新即可观看。
          </p>
        )}
      </div>
    </main>
  );
}
