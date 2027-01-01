'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { parseTimelineV1 } from '@xmarching/timeline';
import { clsx } from 'clsx';
import {
  BarChart3,
  CalendarClock,
  Check,
  CheckCircle2,
  Hand,
  MessageSquare,
  Mic,
  MicOff,
  Play,
  PlayCircle,
  Presentation,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Square,
  UserCheck,
  UserRound,
  UserX,
  Users,
  VolumeX,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type CSSProperties, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { useCourses } from '@/lib/learn';
import {
  isLiveStaff,
  LIVE_AV_ENABLED,
  LIVE_STATUS,
  nextHeartbeatDelay,
  type LiveJoin,
  type LiveMessage,
  type LiveAttendance,
  liveFilter,
  liveFilterQuery,
  liveModeLabel,
  liveReviewers,
  liveRoleLabel,
  liveHostName,
  liveWindow,
  micStatusText,
  onlineText,
  SCOPE_LABEL,
  useLiveSession,
} from '@/lib/live';
import {
  courseSlugForSession,
  DEMO_PRESENTATION_VALUE,
  isPresActive,
  LIVE_DEMO_TIMELINE,
  presentationOptions,
  presentationSeconds,
  LIVE_TIMELINE_UNAVAILABLE,
  studentTimelineSource,
} from '@/lib/live-presentation';
import { useMe } from '@/lib/session';
import { useConfirm } from '@xmarching/community-ui';

const Timeline3DPlayer = dynamic(
  () => import('@/components/lesson/Timeline3DPlayer').then((m) => m.Timeline3DPlayer),
  { ssr: false, loading: () => <Skeleton rows={3} /> },
);
const LiveMediaPanel = dynamic(() => import('./LiveMediaPanel').then((m) => m.LiveMediaPanel), {
  ssr: false,
});

function ClassPages({
  label,
  result,
  current,
  failed,
  select,
  busy,
}: {
  label: string;
  result: { page: number; pageSize: number; total: number } | undefined;
  current: number;
  failed: boolean;
  select: (page: number) => void;
  busy: boolean;
}) {
  const page = result?.page ?? current;
  const last = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : page;
  if (last === 1 && page === 1) return null;
  const status = !result
    ? `第 ${page} 页 · ${failed ? '加载失败' : '加载中'}`
    : page > last
      ? '本页已处理完'
      : `第 ${page} / ${last} 页`;
  return (
    <nav
      aria-label={label + '翻页'}
      className="flex flex-wrap items-center justify-between gap-1 text-xs text-navy"
    >
      <button
        type="button"
        className="btn btn-ghost btn-sm min-h-11 disabled:cursor-not-allowed disabled:opacity-40"
        disabled={busy || page <= 1}
        onClick={() => select(Math.min(page - 1, last))}
      >
        {page > last ? '返回末页' : '上一页'}
      </button>
      <span role="status" className="tabular-nums">
        {status}
      </span>
      <button
        type="button"
        className="btn btn-ghost btn-sm min-h-11 disabled:cursor-not-allowed disabled:opacity-40"
        disabled={busy || page >= last}
        onClick={() => select(page + 1)}
      >
        下一页
      </button>
    </nav>
  );
}

/**
 * 完整互动直播间（WP2.9 / FR-56）：
 * - 课件模式只登记出勤。音视频启用后，获邀接受连麦时重调 join 更新角色票据。
 * - 约每 30 秒 heartbeat 上报跟练进度与随堂测作答，服务端累计在线时长
 * - 在线达到本场要求后可签到（服务端校验时长与首次作答评分）
 * - 弹幕先审后发（学生发弹幕 → 老师审核通过/拒绝 → 仅展示 APPROVED 弹幕）
 * - 连麦控制（学生 REQUEST/ACCEPT/STOP；老师 INVITE/STOP）：学堂还没有音视频能力，LIVE_AV_ENABLED 为 false 时
 *   整块不显示，直播间按“同步课堂（无音视频）”说明；老师移出/允许重进（REMOVE/RESTORE）照常
 * - 同步跟练课件（teacher PATCH presentation，客户端按 serverAt 校准当前秒数）
 * - 随堂测交互、回放课时自动跳转、老师出勤列表与课后汇总（/attendance & /summary）
 */
export function LiveRoomView({ id }: { id: string }) {
  const { me, loading } = useMe();
  return (
    <Suspense fallback={<Skeleton rows={4} />}>
      <LiveRoomWorkspace key={`${id}:${me?.id ?? 'anonymous'}`} id={id} me={me} loading={loading} />
    </Suspense>
  );
}

function hasLiveReason(error: unknown, reason: string) {
  return (
    error instanceof ApiError &&
    (error.details as { reason?: string } | undefined)?.reason === reason
  );
}

function LiveRoomWorkspace({
  id,
  me,
  loading,
}: {
  id: string;
  me: ReturnType<typeof useMe>['me'];
  loading: boolean;
}) {
  const confirm = useConfirm();
  const listUrl = '/live' + liveFilterQuery(liveFilter(useSearchParams().get('filter')));
  const [checkingRemoval, setCheckingRemoval] = useState(false);
  const [rosterNotice, setRosterNotice] = useState('');
  const activeActor = useRef(true);
  useEffect(() => {
    activeActor.current = true;
    return () => {
      activeActor.current = false;
    };
  }, []);
  const queryClient = useQueryClient();
  const session = useLiveSession(id, me, true);
  const [ticket, setTicket] = useState<LiveJoin | null>(null);
  const mediaEnabled = LIVE_AV_ENABLED && !!ticket && ticket.provider !== 'OFF';
  const [attendanceNotice, setAttendanceNotice] = useState('');
  const [mediaTicketVersion, setMediaTicketVersion] = useState(0);
  const [myAttendance, setMyAttendance] = useState<NonNullable<LiveJoin['attendance']> | null>(
    null,
  );
  const [rosterPage, setRosterPage] = useState(1);
  const [reviewPage, setReviewPage] = useState(1);
  const [bulletText, setBulletText] = useState('');
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [followPct, setFollowPct] = useState(0);
  // 老师端下拉的手动选择；null = 没选过，跟随正在同步的课时
  const [presChoice, setPresChoice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const followRef = useRef(0);
  const quizRef = useRef<Record<string, number>>({});

  useEffect(() => {
    followRef.current = followPct;
  }, [followPct]);
  useEffect(() => {
    quizRef.current = quizAnswers;
  }, [quizAnswers]);

  const s = session.data;
  const staff = Boolean(s && isLiveStaff(s, me));
  const isLive = s?.status === 'LIVE';
  const courses = useCourses('directory', Boolean(isLive && staff && s?.courseId));
  // 老师端：本场直播绑定课程里带 3D 时间轴的课时（服务端只接受本课程的课时）
  const courseSlug = courseSlugForSession(courses.data, s?.courseId);
  const courseDetail = useQuery({
    queryKey: ['course', courseSlug],
    queryFn: () =>
      call(() => api.GET('/api/v1/courses/{slug}', { params: { path: { slug: courseSlug! } } })),
    enabled: isLive && staff && Boolean(courseSlug),
  });
  const presOptions = presentationOptions(courseDetail.data?.lessons);
  // 学员端：同步的是课时就按课时拉时间轴；拉不到或是旧的时间轴 id 时明确提示
  const { fetchLessonId } = studentTimelineSource(s?.presentation);
  const syncedLessonTimeline = useQuery({
    queryKey: ['live-lesson-timeline', fetchLessonId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/lessons/{id}/timeline', { params: { path: { id: fetchLessonId! } } }),
      ),
    enabled: Boolean(me && s?.status !== 'MISSED' && fetchLessonId),
    retry: false,
  });
  const presentationKind = s?.presentation?.kind;
  const liveTimeline = useMemo(() => {
    if (presentationKind === 'NONE' || presentationKind === 'DEMO') return LIVE_DEMO_TIMELINE;
    if (!fetchLessonId || syncedLessonTimeline.isError || !syncedLessonTimeline.data?.data)
      return null;
    try {
      return parseTimelineV1(syncedLessonTimeline.data.data, syncedLessonTimeline.data.cues);
    } catch {
      return null;
    }
  }, [presentationKind, fetchLessonId, syncedLessonTimeline.isError, syncedLessonTimeline.data]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['live-session', id] });
    void queryClient.invalidateQueries({ queryKey: ['live-sessions'] });
    void queryClient.invalidateQueries({ queryKey: ['live-messages', id] });
    void queryClient.invalidateQueries({ queryKey: ['live-attendance', id] });
    void queryClient.invalidateQueries({ queryKey: ['live-summary', id] });
  };

  // 每秒刷新本地时钟，用于按 presentation.serverAt 实时校准同步课件秒数
  useEffect(() => {
    if (!isLive || !s?.presentation?.playing) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isLive, s?.presentation?.playing]);

  const buildAttendanceBody = () => {
    const answers = Object.entries(quizRef.current).map(([quizId, answerIndex]) => ({
      id: quizId,
      answerIndex,
    }));
    return {
      ...(followRef.current > 0 ? { followAlongCompletion: followRef.current } : {}),
      ...(answers.length > 0 ? { quizAnswers: answers } : {}),
    };
  };

  const join = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/live/{id}/join', {
          params: {
            path: { id },
            query: { mode: LIVE_AV_ENABLED ? 'RTC' : 'COURSEWARE' },
            header: { 'Idempotency-Key': idempotencyKey() },
          },
        }),
      ),
    onSuccess: (data) => {
      if (!activeActor.current || data.userId !== me?.id || data.sessionId !== id) return;
      setAttendanceNotice('');
      setTicket(data);
      setMyAttendance(data.attendance ?? null);
      setMediaTicketVersion((version) => version + 1);
      if (staff) void queryClient.invalidateQueries({ queryKey: ['live-attendance', id] });
    },
  });

  useEffect(() => {
    if (!ticket || !isLive || ticket.userId !== me?.id) return;
    let active = true;
    let timer: number;
    let recorded = ticket.attendance;
    const sendBeat = () => {
      void call(() =>
        api.POST('/api/v1/live/{id}/heartbeat', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: buildAttendanceBody(),
        }),
      )
        .then((att) => {
          if (!active) return;
          recorded = att;
          setMyAttendance(att);
          setAttendanceNotice('');
        })
        .catch((error: unknown) => {
          if (!active) return;
          if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) {
            active = false;
            setTicket(null);
            if (!hasLiveReason(error, 'LIVE_CAPACITY')) setMyAttendance(null);
            setAttendanceNotice(
              hasLiveReason(error, 'LIVE_CAPACITY')
                ? '课堂人数已满，本次未恢复出勤。请等其他学员离开后重新进入。'
                : '入场状态已失效，请核对场次和登录状态后重新进入。',
            );
            void queryClient.invalidateQueries({ queryKey: ['live-session', id] });
            return;
          }
          recorded = undefined;
          setAttendanceNotice('出勤暂未同步，系统将在下次连接时重试。');
        })
        .finally(() => {
          if (active)
            timer = window.setTimeout(
              sendBeat,
              nextHeartbeatDelay(
                recorded,
                ticket.attendanceSeconds,
                27 + Math.floor(Math.random() * 7),
              ),
            );
        });
    };
    if (!recorded || Object.keys(quizRef.current).length || followRef.current > 0) sendBeat();
    else
      timer = window.setTimeout(
        sendBeat,
        nextHeartbeatDelay(recorded, ticket.attendanceSeconds, 20 + Math.floor(Math.random() * 11)),
      );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [ticket, isLive, id, me?.id, queryClient]);

  const checkIn = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/live/{id}/check-in', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: buildAttendanceBody(),
        }),
      ),
    onSuccess: (att) => {
      setMyAttendance(att);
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

  const messages = useQuery({
    queryKey: ['live-messages', id, me?.id, staff, s?.status, 'feed'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/live/{id}/messages', {
          params: {
            path: { id },
            query: { pageSize: 100, ...(staff ? { status: 'APPROVED' } : {}) },
          },
        }),
      ),
    enabled: Boolean(me && s && s.status !== 'MISSED' && (isLive || staff)),
    refetchInterval: isLive ? 5000 : false,
    retry: false,
  });

  const pending = useQuery({
    queryKey: ['live-messages', id, me?.id, staff, s?.status, 'review', reviewPage],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/live/{id}/messages', {
          params: {
            path: { id },
            query: { page: reviewPage, pageSize: 10, status: 'PENDING_REVIEW' },
          },
        }),
      ),
    enabled: Boolean(me && staff && s?.status !== 'MISSED'),
    refetchInterval: isLive ? 5000 : false,
    retry: false,
  });

  const sendMessage = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/live/{id}/messages', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { text: bulletText.trim() },
        }),
      ),
    onSuccess: () => {
      setBulletText('');
      void queryClient.invalidateQueries({ queryKey: ['live-messages', id] });
    },
  });

  const moderateMsg = useMutation({
    mutationFn: ({
      messageId,
      version,
      status,
    }: {
      messageId: string;
      version: number;
      status: 'APPROVED' | 'REJECTED';
    }) =>
      call(() =>
        api.PATCH('/api/v1/live/{id}/messages/{messageId}', {
          params: {
            path: { id, messageId },
            header: { 'Idempotency-Key': idempotencyKey() },
          },
          body: { version, status },
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['live-messages', id] }),
  });

  const micAction = useMutation({
    mutationFn: ({
      action,
      userId,
    }: {
      action: 'REQUEST' | 'INVITE' | 'ACCEPT' | 'STOP' | 'REMOVE' | 'RESTORE';
      userId?: string;
    }) =>
      call(() =>
        api.POST('/api/v1/live/{id}/mic', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { action, ...(userId ? { userId } : {}) },
        }),
      ),
    onSuccess: (att, vars) => {
      if (!vars.userId) setMyAttendance(att);
      if (vars.action === 'REMOVE') setRosterNotice(`已移出 ${att.userName}，可在名单中允许重进。`);
      if (vars.action === 'RESTORE') setRosterNotice(`已允许 ${att.userName} 重新入场。`);
      // 获邀接受上麦后立即重新 join 获取新 TRTC 角色票据
      if (vars.action === 'ACCEPT' || (vars.action === 'STOP' && !vars.userId)) join.mutate();
      refresh();
    },
  });

  const updatePresentation = useMutation({
    mutationFn: (body: {
      kind: 'DEMO' | 'NONE' | 'TIMELINE' | 'LESSON';
      resourceId?: string;
      positionSeconds: number;
      playing: boolean;
    }) =>
      call(() =>
        api.PATCH('/api/v1/live/{id}/presentation', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { ...body, version: session.data!.version },
        }),
      ),
    onSuccess: refresh,
  });

  const attendance = useQuery({
    queryKey: ['live-attendance', id, me?.id, s?.status, rosterPage],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/live/{id}/attendance', {
          params: { path: { id }, query: { page: rosterPage, pageSize: 25 } },
        }),
      ),
    enabled: Boolean(me && staff && s?.status !== 'MISSED'),
    refetchInterval: isLive ? 8000 : false,
    retry: false,
  });

  const removeMember = async (member: LiveAttendance) => {
    if (checkingRemoval || micAction.isPending) return;
    setCheckingRemoval(true);
    setRosterNotice('');
    try {
      const confirmed = await confirm({
        title: '移出这名学员？',
        body: `学员：${member.userName}（记录尾号 ${member.id.slice(-6)}）\n移出后停止本场计时，已记录的出勤保留。选择「允许重进」后，学员才能再次入场。`,
        confirmText: '确认移出',
        cancelText: '取消',
        tone: 'danger',
      });
      if (!confirmed || !activeActor.current) return;
      const latest = await attendance.refetch();
      if (!activeActor.current) return;
      const row = latest.data?.items.find((item) => item.id === member.id);
      if (
        latest.isError ||
        !row ||
        row.userId !== member.userId ||
        row.userName !== member.userName ||
        row.micStatus === 'REMOVED' ||
        queryClient.getQueryData<typeof s>(['live-session', id])?.status !== 'LIVE'
      ) {
        setRosterNotice('名单或课堂状态已变化，请重新核对后操作。');
        return;
      }
      micAction.mutate({ action: 'REMOVE', userId: member.userId });
    } finally {
      if (activeActor.current) setCheckingRemoval(false);
    }
  };

  const summary = useQuery({
    queryKey: ['live-summary', id, me?.id, s?.status],
    refetchInterval: isLive ? 15000 : false,
    queryFn: () => call(() => api.GET('/api/v1/live/{id}/summary', { params: { path: { id } } })),
    enabled: Boolean(me && staff && s?.status !== 'MISSED'),
    retry: false,
  });

  if (loading) return <Skeleton rows={4} />;
  if (!me) {
    return (
      <main>
        <AppBar title="直播间" back={listUrl} />
        <LoginCard body="登录后进入直播间、参与互动或观看回放。" />
      </main>
    );
  }
  if (session.isPending) {
    return (
      <main>
        <AppBar title="直播间" back={listUrl} />
        <Skeleton rows={4} />
      </main>
    );
  }
  if (session.isError || !s) {
    return (
      <main>
        <AppBar title="直播间" back={listUrl} />
        <ErrorState error={session.error} retry={() => void session.refetch()} />
      </main>
    );
  }

  const st = LIVE_STATUS[s.status];
  const scope = SCOPE_LABEL[s.audienceScope.scopeType] ?? s.audienceScope.scopeType;
  const host = liveHostName(s);
  if (s.status === 'MISSED') {
    return (
      <main className="pb-12">
        <AppBar title="直播场次" back={listUrl} />
        <section className="card mx-4 mt-4 max-w-2xl p-5 md:mx-auto">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tag" style={{ '--tag': st.tone } as CSSProperties}>
              {st.label}
            </span>
            <span className="tag">{scope}</span>
          </div>
          <h2 className="title mt-3 text-xl leading-snug">{s.title}</h2>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted">
            <CalendarClock aria-hidden="true" className="size-4 shrink-0" />
            <span>{liveWindow(s.startAt, s.endAt)}（北京时间）</span>
          </p>
          {host && <p className="mt-1 text-sm text-muted">主讲 {host}</p>}
          <p className="mt-4 border-t border-line pt-4 text-sm">
            本场在排期内未开播，请留意新的排期。
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            {staff &&
              s.hostUserId === me.id &&
              ['TEAM', 'CAMP'].includes(s.audienceScope.scopeType) && (
                <Link href={`/teach/live/${s.id}/edit`} className="btn btn-flag btn-sm">
                  重新排期
                </Link>
              )}
            <Link href={listUrl} className="btn btn-ghost btn-sm">
              返回直播课表
            </Link>
          </div>
        </section>
      </main>
    );
  }
  const allMessages = messages.data?.items ?? [];
  const approvedMessages = allMessages.filter((m) => m.status === 'APPROVED');
  const pendingMessages = pending.data?.items.filter((m) => m.status === 'PENDING_REVIEW') ?? [];
  const pres = s.presentation ?? { kind: 'NONE', playing: false, positionSeconds: 0 };
  const requiredSeconds = ticket?.attendanceSeconds;
  const recordedSeconds = myAttendance?.presentSeconds ?? 0;
  const awaitingTime = requiredSeconds !== undefined && recordedSeconds < requiredSeconds;
  const admissionIssue = isLive && !ticket && Boolean(attendanceNotice || join.isError);
  const presActive = isPresActive(pres);
  const demoPresentation = pres.kind === 'DEMO' || pres.kind === 'NONE';
  const duration = liveTimeline ? (60 * liveTimeline.totalBeats) / liveTimeline.bpm : 86400;
  const anchor = pres.serverAt ? Date.parse(pres.serverAt) : session.dataUpdatedAt;
  const secondsAt = (now: number) =>
    presentationSeconds(pres.positionSeconds, pres.playing, anchor, now, duration);
  const syncedSeconds = presActive ? secondsAt(nowMs) : 0;
  // 老师端下拉当前项：没手动选过时跟随正在同步的课时，否则是演示队形
  const presValue =
    presChoice ??
    (pres.kind === 'LESSON' && presOptions.some((o) => o.value === pres.resourceId)
      ? pres.resourceId!
      : DEMO_PRESENTATION_VALUE);
  const presOption = presOptions.find((o) => o.value === presValue) ?? presOptions[0]!;
  // 换了课件就从 0 秒开始，同一个课件接着当前进度
  const presIsCurrent =
    presOption.kind === 'LESSON'
      ? pres.kind === 'LESSON' && pres.resourceId === presOption.value
      : demoPresentation;
  const startSeconds = () =>
    presIsCurrent && secondsAt(Date.now()) < duration ? secondsAt(Date.now()) : 0;

  return (
    <main className="pb-12">
      <AppBar title={s.title} back={listUrl} />

      <div className="px-4 pt-4 lg:grid lg:grid-cols-[minmax(0,1.45fr)_22rem] lg:items-start lg:gap-6">
        {/* 主画面与互动主栏 */}
        <div className="min-w-0 space-y-4">
          <section className="card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="tag" style={{ '--tag': st.tone } as CSSProperties}>
                {isLive && <Radio aria-hidden="true" className="size-3" />}
                {st.label}
              </span>
              <span className="tag">{scope}</span>
              {staff && <span className="tag">主讲 / 助教</span>}
            </div>
            <h2 className="title mt-2 text-xl leading-snug">{s.title}</h2>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
              <CalendarClock aria-hidden="true" className="size-4 shrink-0 text-faint" />
              <span>{liveWindow(s.startAt, s.endAt)}（北京时间）</span>
            </p>
            {host && (
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
                <UserRound aria-hidden="true" className="size-4 shrink-0 text-faint" />
                <span className="min-w-0 truncate">主讲 {host}</span>
              </p>
            )}
            {(!LIVE_AV_ENABLED || ticket?.provider === 'OFF') && (
              <div className="mt-3 flex items-start gap-2 rounded-[3px] bg-teng-soft px-3 py-2.5 text-navy">
                <VolumeX aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p className="text-sm">
                  <span className="font-semibold">同步课堂（无音视频）</span>
                  <span className="mt-0.5 block text-xs leading-relaxed">
                    老师在现场上课，或另开视频会议时，用它同步 3D
                    队形、签到、弹幕和小测；这里听不到老师的声音。
                  </span>
                </p>
              </div>
            )}

            {/* 模拟/TRTC 直播画布与同步课件校准栏 */}
            <div className="mt-4 overflow-hidden rounded-[4px] border border-line bg-navy-deep text-white">
              <div className="flex min-h-[13rem] flex-col justify-between p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/80">
                  <span>
                    {ticket
                      ? [
                          mediaEnabled && ticket.roomId && `房间号 ${ticket.roomId}`,
                          liveModeLabel(ticket.provider, mediaEnabled),
                          liveRoleLabel(ticket.role, mediaEnabled),
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : admissionIssue
                        ? '等待重新入场'
                        : isLive
                          ? '尚未入场，点击下方按钮加入课堂'
                          : st.label}
                  </span>
                  {myAttendance && (!admissionIssue || myAttendance.presentSeconds > 0) && (
                    <span className="font-num">
                      已记在线 {onlineText(myAttendance.presentSeconds)}
                      {ticket &&
                        micStatusText(myAttendance.micStatus, mediaEnabled) &&
                        ` · ${micStatusText(myAttendance.micStatus, mediaEnabled)}`}
                    </span>
                  )}
                </div>

                {admissionIssue ? (
                  <div className="my-4 text-center">
                    <p className="font-semibold text-white">当前未入场，在线计时已暂停</p>
                    <p className="mt-2 text-sm text-white/85">
                      已记录的时长会保留。重新进入后继续计时，离线期间不计入出勤。
                    </p>
                  </div>
                ) : (
                  <div className="my-4">
                    {presActive ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] bg-white/10 px-4 py-2.5 text-sm">
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-teng">
                            <Presentation aria-hidden="true" className="size-4" />
                            同步跟练课件（
                            {demoPresentation
                              ? '演示队形'
                              : pres.kind === 'TIMELINE'
                                ? '3D 队形时间轴'
                                : '同步课时'}
                            ）
                          </p>
                          <p className="font-num text-xs font-semibold text-white">
                            当前进度 {Math.floor(syncedSeconds)} 秒 ·{' '}
                            {syncedSeconds >= duration
                              ? '已播放完'
                              : pres.playing
                                ? '同步播放中'
                                : '已暂停'}
                          </p>
                        </div>
                        {liveTimeline ? (
                          <div className="text-ink">
                            <Timeline3DPlayer
                              key={pres.resourceId ?? 'demo'}
                              timeline={liveTimeline}
                              mode={liveTimeline.performers.length > 1 ? 'DRILL_3D' : 'AVATAR_3D'}
                              externalSec={pres.positionSeconds}
                              externalAt={anchor}
                              externalPlaying={Boolean(pres.playing)}
                              onProgress={() => {}}
                            />
                          </div>
                        ) : fetchLessonId && syncedLessonTimeline.isPending ? (
                          <p role="status">正在读取课件…</p>
                        ) : (
                          <p role="alert">
                            {LIVE_TIMELINE_UNAVAILABLE}
                            {fetchLessonId && (
                              <button
                                type="button"
                                className="ml-2 underline"
                                onClick={() => void syncedLessonTimeline.refetch()}
                              >
                                重试
                              </button>
                            )}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-center text-sm text-white/75">
                        {s.status === 'CANCELLED'
                          ? '本场排期已取消。'
                          : s.status === 'ENDED'
                            ? '本场已结束，暂无可用回放。'
                            : s.status === 'REPLAY_READY'
                              ? '直播已结束并生成受权限保护的回放课时。'
                              : ticket && !mediaEnabled
                                ? '已进入同步课堂。老师开始同步后，这里会显示 3D 队形。'
                                : ticket?.provider === 'MOCK'
                                  ? '已进入演练互动课堂。'
                                  : isLive
                                    ? '点击“进入课堂”后开始记录在线时长。'
                                    : '等待主讲老师开播。'}
                      </p>
                    )}
                  </div>
                )}

                {/* 仅展示已审核通过的弹幕条 */}
                {approvedMessages.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-t border-white/15 pt-3 text-xs">
                    {approvedMessages.slice(-4).map((m) => (
                      <span
                        key={m.id}
                        className="rounded-full bg-white/15 px-2.5 py-0.5 text-white"
                      >
                        {m.text}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {mediaEnabled &&
              isLive &&
              ticket?.provider === 'TRTC' &&
              ticket.sessionId === id &&
              myAttendance?.micStatus !== 'REMOVED' && (
                <LiveMediaPanel
                  key={mediaTicketVersion}
                  ticket={ticket}
                  canPublish={staff || myAttendance?.micStatus === 'ON'}
                />
              )}
            {/* 核心控制按钮行 */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {isLive && ticket && !mediaEnabled && !attendanceNotice && (
                <span
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy"
                  role="status"
                >
                  <Radio aria-hidden="true" className="size-4" />
                  {myAttendance ? '已入场，在线计时中' : '已入场，正在同步出勤'}
                </span>
              )}
              {isLive && (!ticket || mediaEnabled || attendanceNotice) && (
                <button
                  type="button"
                  disabled={join.isPending}
                  onClick={() => join.mutate()}
                  className="btn btn-flag btn-sm"
                >
                  <Radio aria-hidden="true" className="size-4" />
                  {join.isPending
                    ? '正在进入…'
                    : !ticket
                      ? admissionIssue
                        ? '重新进入课堂'
                        : '进入课堂'
                      : mediaEnabled
                        ? '刷新入场票据'
                        : '重新同步出勤'}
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
                  disabled={
                    transition.isPending ||
                    session.dataUpdatedAt < Date.parse(s.startAt) ||
                    session.dataUpdatedAt >= Date.parse(s.endAt)
                  }
                  onClick={() => transition.mutate('start')}
                  className="btn btn-flag btn-sm"
                >
                  {session.dataUpdatedAt < Date.parse(s.startAt) ? '未到开播时间' : '开始直播'}
                </button>
              )}
              {staff && isLive && (
                <button
                  type="button"
                  disabled={transition.isPending}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: '结束这场直播？',
                        body: '结束后将停止课堂互动和出勤计时。',
                        confirmText: '结束直播',
                        tone: 'danger',
                      })
                    ) {
                      transition.mutate('end');
                    }
                  }}
                  className="btn btn-ghost btn-sm"
                >
                  <Square aria-hidden="true" className="size-3.5" />
                  结束直播
                </button>
              )}

              {/* 学员连麦与签到操作（连麦只在有音视频能力时出现） */}
              {!staff && ticket && isLive && (
                <>
                  {!mediaEnabled ? null : myAttendance?.micStatus === 'INVITED' ? (
                    <button
                      type="button"
                      disabled={micAction.isPending}
                      onClick={() => micAction.mutate({ action: 'ACCEPT' })}
                      className="btn btn-flag btn-sm"
                    >
                      <Mic aria-hidden="true" className="size-4" />
                      老师已邀麦 · 点击上麦
                    </button>
                  ) : myAttendance?.micStatus === 'ON' ? (
                    <button
                      type="button"
                      disabled={micAction.isPending}
                      onClick={() => micAction.mutate({ action: 'STOP' })}
                      className="btn btn-ghost btn-sm"
                    >
                      <MicOff aria-hidden="true" className="size-4" />
                      结束连麦
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={micAction.isPending || myAttendance?.micStatus === 'REQUESTED'}
                      onClick={() => micAction.mutate({ action: 'REQUEST' })}
                      className="btn btn-ghost btn-sm disabled:opacity-50"
                    >
                      <Hand aria-hidden="true" className="size-4" />
                      {myAttendance?.micStatus === 'REQUESTED' ? '已举手等待老师邀请' : '举手连麦'}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={checkIn.isPending || Boolean(myAttendance?.checkedIn) || awaitingTime}
                    onClick={() => checkIn.mutate()}
                    className={clsx(
                      'btn btn-sm',
                      myAttendance?.checkedIn || awaitingTime ? 'btn-ghost' : 'btn-navy',
                    )}
                  >
                    <CheckCircle2 aria-hidden="true" className="size-4" />
                    {myAttendance?.checkedIn
                      ? '已签到打卡'
                      : checkIn.isPending
                        ? '正在签到…'
                        : awaitingTime
                          ? `签到需在线 ${requiredSeconds} 秒，已记 ${recordedSeconds} 秒`
                          : '签到'}
                  </button>
                </>
              )}
            </div>

            {mediaEnabled && ticket?.provider === 'MOCK' && (
              <p className="mt-3 flex items-start gap-2 rounded-[3px] bg-teng-soft px-3 py-2 text-xs text-teng-text">
                <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>
                  当前为站内演练互动通道（未接入外部商用音视频流），所有签到计时、预审弹幕、连麦与
                  3D 同步课件均实时生效。
                </span>
              </p>
            )}

            {attendanceNotice && isLive && !join.isError && (
              <p role="status" className="mt-3 text-sm text-zhu">
                {attendanceNotice}
              </p>
            )}
            {(join.isError || transition.isError || checkIn.isError || micAction.isError) && (
              <p role="alert" className="mt-3 text-sm text-zhu">
                {(() => {
                  const err = join.error ?? transition.error ?? checkIn.error ?? micAction.error;
                  if (hasLiveReason(err, 'LIVE_CAPACITY')) return '课堂人数已满，请稍后重新进入。';
                  if (hasLiveReason(err, 'LIVE_BUSY')) return '课堂请求较多，请稍后重试。';
                  if (hasLiveReason(err, 'LIVE_ATTENDANCE_REQUIRED'))
                    return '在线时长尚未达到本场要求，请继续听课，稍后再签到。';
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

          {/* 随堂测与跟练自报（仅学员或有随堂测时） */}
          {s.quizzes.length > 0 && (
            <section className="card space-y-3 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="title text-base text-navy">随堂测与同步跟练</h3>
                {!staff && ticket && (
                  <button
                    type="button"
                    onClick={() => setFollowPct(100)}
                    className={clsx('btn btn-sm', followPct >= 100 ? 'btn-ghost' : 'btn-navy')}
                  >
                    {followPct >= 100 ? '已标记跟练完成 100%' : '标记本段跟练完成（100%）'}
                  </button>
                )}
              </div>
              {s.quizzes.map((q) => (
                <div key={q.id} className="rounded-[3px] border border-line bg-surface/50 p-3">
                  <p className="font-semibold text-ink">{q.question}</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt, idx) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: idx }))}
                        className={clsx(
                          'rounded-[3px] border px-3 py-1.5 text-left text-xs transition-colors',
                          quizAnswers[q.id] === idx
                            ? 'border-navy bg-navy font-semibold text-white'
                            : 'border-line bg-white text-ink hover:border-navy',
                        )}
                      >
                        {String.fromCharCode(65 + idx)}. {opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {!staff && ticket && (
                <p className="text-xs text-muted">
                  选好后会自动交上去，最晚 30 秒；点“签到”会马上交。只算第一次选的答案。
                </p>
              )}
            </section>
          )}

          {/* 老师同步课件控台 */}
          {staff && isLive && (
            <section className="card space-y-3 p-4 text-sm">
              <h3 className="title flex items-center gap-1.5 text-base text-navy">
                <Presentation aria-hidden="true" className="size-4" />
                全班课件同步
              </h3>
              <p className="break-words text-sm text-muted" role="status">
                {presActive ? (pres.playing ? '全班正在同步播放' : '全班已暂停') : '尚未同步'}
                {presActive && (
                  <strong>
                    {' '}
                    ·{' '}
                    {presOptions.find(
                      (o) =>
                        o.value ===
                        (pres.kind === 'LESSON' ? pres.resourceId : DEMO_PRESENTATION_VALUE),
                    )?.label ?? '当前课件'}
                  </strong>
                )}
              </p>
              <p className="text-xs text-muted">
                切换选项只改变本机选择。点「同步播放」后，全班将跟随所选课件。
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-[min(14rem,100%)] flex-1 text-xs font-semibold">
                  选择同步 3D 队形课件
                  <select
                    value={presOption.value}
                    onChange={(e) => setPresChoice(e.target.value)}
                    className="mt-1 block h-9 w-full rounded-[3px] border border-line bg-surface px-2.5 font-normal"
                  >
                    {presOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.kind === 'LESSON' ? `课时：${o.label}` : o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={updatePresentation.isPending}
                  onClick={() =>
                    updatePresentation.mutate(
                      presOption.kind === 'LESSON'
                        ? {
                            kind: 'LESSON',
                            resourceId: presOption.value,
                            positionSeconds: startSeconds(),
                            playing: true,
                          }
                        : { kind: 'DEMO', positionSeconds: startSeconds(), playing: true },
                    )
                  }
                  className="btn btn-flag btn-sm h-9"
                >
                  <Play aria-hidden="true" className="size-3.5" />
                  同步播放
                </button>
                <button
                  type="button"
                  disabled={updatePresentation.isPending || !presActive || !pres.playing}
                  onClick={() =>
                    updatePresentation.mutate({
                      kind: demoPresentation ? 'DEMO' : pres.kind,
                      ...(!demoPresentation && pres.resourceId
                        ? { resourceId: pres.resourceId }
                        : {}),
                      positionSeconds: secondsAt(Date.now()),
                      playing: false,
                    })
                  }
                  className="btn btn-ghost btn-sm h-9"
                >
                  暂停同步
                </button>
                <button
                  type="button"
                  disabled={updatePresentation.isPending || !presActive}
                  onClick={() =>
                    updatePresentation.mutate({
                      kind: 'NONE',
                      positionSeconds: 0,
                      playing: false,
                    })
                  }
                  className="btn btn-ghost btn-sm h-9"
                >
                  关闭课件
                </button>
              </div>
              {presOptions.length === 1 && !courses.isLoading && !courseDetail.isLoading && (
                <p className="text-xs text-muted">
                  本场直播未绑定含 3D 时间轴的课程，只能同步演示队形。
                </p>
              )}
              {updatePresentation.isError && (
                <p className="text-xs text-zhu">{errorText(updatePresentation.error)}</p>
              )}
            </section>
          )}

          {/* 老师课后汇总（仅老师/助教可读；学生接口返回 403） */}
          {staff && summary.isError && (
            <ErrorState error={summary.error} retry={() => void summary.refetch()} />
          )}
          {staff && !summary.isError && summary.data && (
            <section className="card space-y-3 p-4 text-sm">
              <h3 className="title flex items-center gap-1.5 text-base text-navy">
                <BarChart3 aria-hidden="true" className="size-4" />
                课堂出勤与薄弱项汇总
              </h3>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-[3px] bg-surface px-3 py-2.5">
                  <dt className="text-xs text-muted">实到学员</dt>
                  <dd className="mt-1 font-num text-lg font-bold text-navy">
                    {summary.data.participants}
                  </dd>
                </div>
                <div className="rounded-[3px] bg-surface px-3 py-2.5">
                  <dt className="text-xs text-muted">签到率</dt>
                  <dd className="mt-1 font-num text-lg font-bold text-navy">
                    {summary.data.attendanceRate}%
                  </dd>
                </div>
                <div className="rounded-[3px] bg-surface px-3 py-2.5">
                  <dt className="text-xs text-muted">跟练完成率</dt>
                  <dd className="mt-1 font-num text-lg font-bold text-navy">
                    {summary.data.completionRate}%
                  </dd>
                </div>
                <div className="rounded-[3px] bg-surface px-3 py-2.5">
                  <dt className="text-xs text-muted">已签到人数</dt>
                  <dd className="mt-1 font-num text-lg font-bold text-navy">
                    {summary.data.checkedIn}
                  </dd>
                </div>
              </dl>
              {summary.data.weakSkills.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-navy">随堂测薄弱项</p>
                  <ul className="mt-1.5 space-y-1 text-xs">
                    {summary.data.weakSkills.map((ws) => (
                      <li
                        key={ws.quizId}
                        className="flex items-center justify-between rounded-[3px] bg-surface px-3 py-1.5"
                      >
                        <span className="truncate">{ws.title}</span>
                        <span className="shrink-0 font-num text-zhu">
                          错答率 {ws.incorrectRate}%
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-[11px] leading-relaxed text-faint">{summary.data.methodology}</p>
            </section>
          )}
        </div>

        {/* 右侧互动侧栏：弹幕区 + 老师审弹幕 + 老师出勤与连麦控场 */}
        <aside className="mt-4 space-y-4 lg:sticky lg:top-16 lg:mt-0">
          {/* 弹幕区 */}
          <section className="card space-y-3 p-4 text-sm">
            <h3 className="title flex items-center gap-1.5 text-base text-navy">
              <MessageSquare aria-hidden="true" className="size-4" />
              课堂弹幕（先审后发）
            </h3>
            <p className="text-xs text-muted">由{liveReviewers(s)}审核，通过后大家都能看到。</p>

            {staff && (pending.isError || !pending.data) && reviewPage > 1 && (
              <ClassPages
                label="待审核弹幕"
                current={reviewPage}
                failed={pending.isError}
                result={undefined}
                select={setReviewPage}
                busy={moderateMsg.isPending}
              />
            )}
            {staff && pending.isError && (
              <ErrorState error={pending.error} retry={() => void pending.refetch()} />
            )}
            {staff && moderateMsg.isError && (
              <p role="alert" className="text-sm text-zhu">
                {errorText(moderateMsg.error)}
              </p>
            )}
            {staff &&
              !pending.isError &&
              pending.data &&
              (pendingMessages.length > 0 || reviewPage > 1) && (
                <div className="space-y-2 rounded-[3px] border border-teng/50 bg-teng-soft/40 p-2.5 text-xs">
                  <ReviewQueue
                    key={reviewPage + ':' + s.status}
                    rows={pendingMessages}
                    total={pending.data.total}
                    busy={moderateMsg.isPending}
                    decide={(m, status) =>
                      moderateMsg.mutate({ messageId: m.id, version: m.version, status })
                    }
                  />
                  <ClassPages
                    label="待审核弹幕"
                    current={reviewPage}
                    failed={false}
                    result={pending.data}
                    select={setReviewPage}
                    busy={moderateMsg.isPending}
                  />
                </div>
              )}

            {messages.isError ? (
              <ErrorState error={messages.error} retry={() => void messages.refetch()} />
            ) : (
              <ul className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
                {approvedMessages.length ? (
                  approvedMessages.map((m) => (
                    <li key={m.id} className="rounded-[3px] bg-surface px-2.5 py-1.5 text-ink">
                      {m.text}
                    </li>
                  ))
                ) : (
                  <li className="py-4 text-center text-muted">还没有已通过的课堂弹幕。</li>
                )}
              </ul>
            )}

            {s.allowBulletComments && isLive && !ticket && (
              <p role="status" className="text-sm text-muted">
                {bulletText.trim()
                  ? '问题仍保留在本页，重新进入课堂后可以继续编辑和发送。'
                  : '进入课堂后可以发送弹幕。'}
              </p>
            )}
            {s.allowBulletComments && isLive && ticket && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (bulletText.trim() && !sendMessage.isPending) sendMessage.mutate();
                }}
                className="flex gap-1.5"
              >
                <input
                  value={bulletText}
                  onChange={(e) => setBulletText(e.target.value)}
                  maxLength={120}
                  aria-label="提问弹幕"
                  disabled={sendMessage.isPending}
                  placeholder="输入问题，老师审核后显示"
                  className="h-11 min-w-0 flex-1 rounded-[3px] border border-line bg-white px-2.5 text-sm text-navy focus:border-navy"
                />
                <button
                  type="submit"
                  disabled={!bulletText.trim() || sendMessage.isPending}
                  aria-label="发送弹幕"
                  className="grid size-11 shrink-0 place-items-center rounded-[3px] bg-navy text-white disabled:opacity-40"
                >
                  <Send aria-hidden="true" className="size-4" />
                </button>
              </form>
            )}
            {ticket && sendMessage.isSuccess && (
              <p className="text-[11px] text-lv-deep">已提交，老师审核通过后公开显示。</p>
            )}
            {ticket && sendMessage.isError && (
              <p className="text-[11px] text-zhu">{errorText(sendMessage.error)}</p>
            )}
          </section>

          {staff && (
            <section className="card space-y-3 p-4 text-sm">
              <h3 className="title flex items-center gap-1.5 text-base text-navy">
                <Users aria-hidden="true" className="size-4" />
                {isLive && mediaEnabled ? '出勤记录与连麦控场' : '出勤记录'}
                {attendance.data && !attendance.isError && `（${attendance.data.total}）`}
              </h3>
              <p className="text-xs text-muted">
                包含进入过课堂的主讲、助教和学员。汇总只统计学员。
              </p>
              <ClassPages
                label="出勤记录"
                current={rosterPage}
                failed={attendance.isError}
                result={attendance.isError ? undefined : attendance.data}
                select={setRosterPage}
                busy={micAction.isPending || checkingRemoval}
              />
              {rosterNotice && (
                <p role="status" className="text-xs text-navy">
                  {rosterNotice}
                </p>
              )}
              {attendance.isError ? (
                <ErrorState error={attendance.error} retry={() => void attendance.refetch()} />
              ) : attendance.isPending ? (
                <Skeleton rows={2} />
              ) : attendance.data.items.length ? (
                <ul
                  key={rosterPage}
                  className="max-h-72 divide-y divide-line overflow-y-auto text-xs"
                >
                  {attendance.data.items.map((a) => (
                    <li key={a.id} className="space-y-1.5 py-2.5 first:pt-0">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="min-w-0 break-all font-semibold text-ink">
                          <span>{a.userName}</span>
                          {isLive &&
                            a.userId !== s.hostUserId &&
                            !s.assistantIds.includes(a.userId) && (
                              <span className="ml-1.5 font-num font-normal text-faint">
                                #{a.id.slice(-6)}
                              </span>
                            )}
                        </span>
                        <span className="text-muted">
                          {onlineText(a.presentSeconds)} ·{' '}
                          {a.userId === s.hostUserId
                            ? '主讲'
                            : s.assistantIds.includes(a.userId)
                              ? '助教'
                              : a.checkedIn
                                ? '已签到'
                                : '未签到'}
                          {isLive &&
                            a.isPresent !== undefined &&
                            a.micStatus !== 'REMOVED' &&
                            (a.isPresent ? ' · 在线' : ' · 已离场')}
                          {isLive &&
                            micStatusText(a.micStatus, mediaEnabled && a.isPresent !== false) &&
                            ` · ${micStatusText(a.micStatus, mediaEnabled && a.isPresent !== false)}`}
                        </span>
                      </div>
                      {isLive &&
                        a.userId !== s.hostUserId &&
                        !s.assistantIds.includes(a.userId) && (
                          <div className="flex flex-wrap gap-1.5">
                            {mediaEnabled &&
                              a.isPresent !== false &&
                              a.micStatus !== 'REMOVED' &&
                              a.micStatus !== 'ON' && (
                                <button
                                  type="button"
                                  disabled={micAction.isPending || checkingRemoval}
                                  onClick={() =>
                                    micAction.mutate({ action: 'INVITE', userId: a.userId })
                                  }
                                  className="rounded-[3px] bg-navy px-2 py-1 font-semibold text-white"
                                >
                                  邀麦
                                </button>
                              )}
                            {mediaEnabled &&
                              a.isPresent !== false &&
                              (a.micStatus === 'ON' || a.micStatus === 'INVITED') && (
                                <button
                                  type="button"
                                  disabled={micAction.isPending || checkingRemoval}
                                  onClick={() =>
                                    micAction.mutate({ action: 'STOP', userId: a.userId })
                                  }
                                  className="rounded-[3px] border border-line bg-white px-2 py-1 text-ink"
                                >
                                  下麦
                                </button>
                              )}
                            {a.micStatus === 'REMOVED' ? (
                              <button
                                type="button"
                                disabled={micAction.isPending || checkingRemoval}
                                onClick={() =>
                                  micAction.mutate({ action: 'RESTORE', userId: a.userId })
                                }
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-[3px] border border-line bg-white px-3 py-1 text-lv-deep"
                              >
                                <UserCheck aria-hidden="true" className="size-4" />
                                允许重进
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={micAction.isPending || checkingRemoval}
                                onClick={() => void removeMember(a)}
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-[3px] border border-line bg-white px-3 py-1 text-zhu"
                              >
                                <UserX aria-hidden="true" className="size-4" />
                                移出课堂
                              </button>
                            )}
                          </div>
                        )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted">暂无入场记录。</p>
              )}
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}

function ReviewQueue({
  rows,
  total,
  busy,
  decide,
}: {
  rows: LiveMessage[];
  total: number;
  busy: boolean;
  decide: (row: LiveMessage, status: 'APPROVED' | 'REJECTED') => void;
}) {
  const [visible, setVisible] = useState(rows);
  const [revision, setRevision] = useState(0);
  const changed =
    visible.length !== rows.length ||
    visible.some((m, i) => m.id !== rows[i]?.id || m.version !== rows[i]?.version);
  const canUpdate = changed && rows.length > 0;
  return (
    <>
      <div className="flex min-h-11 items-center justify-between gap-1">
        <p className="font-semibold text-teng-text">待审核弹幕（{total}）</p>
        <button
          type="button"
          disabled={busy || !canUpdate}
          onClick={() => {
            setVisible(rows);
            setRevision((n) => n + 1);
          }}
          className={clsx(
            'inline-flex min-h-11 shrink-0 items-center gap-1 rounded-btn px-2 font-semibold',
            canUpdate ? 'bg-navy text-white' : 'text-muted',
          )}
        >
          <RefreshCw aria-hidden="true" className="size-3.5" />
          <span aria-live="polite">
            {canUpdate ? '有变化，更新本页' : rows.length ? '已是最新' : '本页已清空'}
          </span>
        </button>
      </div>
      <div key={revision} className="max-h-72 space-y-2 overflow-y-auto">
        {visible.map((m) => {
          const current = rows.some((row) => row.id === m.id && row.version === m.version);
          return (
            <div
              key={m.id}
              className="flex min-h-14 items-center justify-between gap-2 rounded-[3px] bg-white px-2.5 py-1.5"
            >
              <span
                className={clsx(
                  'min-w-0 flex-1 wrap-anywhere',
                  current ? 'text-ink' : 'text-muted',
                )}
              >
                {m.text}
              </span>
              {!current ? (
                <span className="w-[92px] shrink-0 text-center text-muted">已不在本页</span>
              ) : (
                <span className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => decide(m, 'APPROVED')}
                    aria-label="通过弹幕"
                    className="grid size-11 place-items-center rounded-[3px] bg-lv text-white"
                  >
                    <Check aria-hidden="true" className="size-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => decide(m, 'REJECTED')}
                    aria-label="拒绝弹幕"
                    className="grid size-11 place-items-center rounded-[3px] bg-surface text-zhu"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </span>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
