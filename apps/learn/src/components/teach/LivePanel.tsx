'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { useConfirm } from '@xmarching/community-ui';
import { clsx } from 'clsx';
import { CheckCircle2, ChevronRight, Plus, Radio, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { type CSSProperties, useEffect, useState } from 'react';
import { Empty, ErrorState, Section, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import {
  LIVE_STATUS,
  type LiveSession,
  liveWindow,
  scopeLiveSessions,
  useLiveSchedule,
} from '@/lib/live';
import type { WorkScope } from '@/lib/teach';
import { ClassNoticeButton } from './ClassNoticeSheet';

/** 工作台链接里的范围参数：?team=ID 或 ?camp=ID */
export function scopeQuery(scope: Pick<WorkScope, 'type' | 'id'>): string {
  return `${scope.type === 'TEAM' ? 'team' : 'camp'}=${encodeURIComponent(scope.id)}`;
}

/** 不能排直播时说清楚为什么（与服务端判断一致：声部长、未成年账号不能排） */
function blockedReason(scope: WorkScope, me: Me | null | undefined): string {
  if (me?.isMinor)
    return me.birthDate
      ? '未成年账号不能排直播，可以在这里看本团的直播。'
      : '你的账号还没填出生日期，系统按未成年处理，暂时不能排直播。补上出生日期后再来。';
  return scope.type === 'TEAM'
    ? '直播由乐团管理员或教练来排；你可以在这里看本团的直播。'
    : '学习营的直播由营负责人来排。';
}

/**
 * 工作台“直播”标签（B17）：本团或本营的直播，正在直播、即将开始、最近结束。
 * 主讲本人可以修改、取消还没开始的场次；开播、控场都在直播间里。
 */
export function LivePanel({
  scope,
  me,
  canSchedule,
  highlight,
}: {
  scope: WorkScope;
  me: Me | null | undefined;
  canSchedule: boolean;
  /** 刚排好或刚改好的场次，列表里标出来 */
  highlight?: string;
}) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const list = useLiveSchedule(me, scope);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);

  const cancel = useMutation({
    mutationFn: (s: LiveSession) =>
      call(() =>
        api.POST('/api/v1/live/{id}/cancel', {
          params: { path: { id: s.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version: s.version },
        }),
      ),
    onSuccess: (s) => {
      queryClient.setQueryData(['live-session', s.id], s);
      setNotice({ tone: 'ok', text: `已取消：${s.title}` });
    },
    onError: (error, s) =>
      setNotice({
        tone: 'warn',
        text: `「${s.title}」没能取消：${
          error instanceof ApiError && error.code === 'INVALID_STATE_TRANSITION'
            ? '这场已经开播或结束了，只有还没开始的才能取消。'
            : error instanceof ApiError && error.code === 'VERSION_CONFLICT'
              ? '这场直播刚被改过，列表已刷新，请再确认一次。'
              : errorText(error)
        }`,
      }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['live-sessions'] }),
  });

  const groups = scopeLiveSessions(list.data?.items ?? [], scope);
  const visible =
    !!highlight &&
    Object.values(groups).some((rows) => rows.some((session) => session.id === highlight));
  useEffect(() => {
    if (visible)
      document.getElementById(`live-row-${highlight}`)?.scrollIntoView({ block: 'center' });
  }, [visible, highlight]);

  const newHref = `/teach/live/new?${scopeQuery(scope)}`;
  const addLink = canSchedule && (
    <Link
      href={newHref}
      className="inline-flex h-9 items-center gap-1 text-sm font-semibold text-navy"
    >
      <Plus aria-hidden="true" className="size-4" />
      安排直播
    </Link>
  );

  if (list.isPending) return <Skeleton rows={3} />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;

  const empty =
    !groups.live.length && !groups.upcoming.length && !groups.missed.length && !groups.past.length;

  const row = (s: LiveSession) => (
    <li key={s.id}>
      <LiveRow
        session={s}
        me={me}
        group={scope.name}
        canSchedule={canSchedule}
        selected={s.id === highlight}
        busy={cancel.isPending && cancel.variables?.id === s.id}
        onCancel={async () => {
          if (
            await confirm({
              title: '取消这场直播？',
              body: `「${s.title}」会在直播课表里标为已取消，学员不能再进入。取消后不能恢复，要上课得重新排。`,
              confirmText: '取消直播',
              cancelText: '先不取消',
              tone: 'danger',
            })
          )
            cancel.mutate(s);
        }}
      />
    </li>
  );

  return (
    <>
      <p
        role="status"
        className={clsx(
          notice
            ? 'mx-4 mt-4 flex items-start gap-2 rounded-[4px] px-3 py-2.5 text-sm font-semibold'
            : 'sr-only',
          notice?.tone === 'ok' && 'bg-lv-soft text-lv-deep',
          notice?.tone === 'warn' && 'bg-teng-soft text-teng-deep',
        )}
      >
        {notice &&
          (notice.tone === 'ok' ? (
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          ) : (
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          ))}
        <span className="min-w-0">{notice?.text}</span>
      </p>

      {highlight && !visible && !list.isFetching && (
        <p role="status" className="mx-4 mt-4 text-sm text-muted">
          当前课表未列出指定场次。请核对教学范围，或查看
          <Link href="/live" className="ml-1 underline">
            全部直播课表
          </Link>
          。
        </p>
      )}
      {!canSchedule && !empty && (
        <p className="mx-4 mt-4 text-sm text-muted">{blockedReason(scope, me)}</p>
      )}
      {empty ? (
        <Empty
          title="还没有排直播"
          body={
            canSchedule
              ? '排好后，本团学员会在直播课表里看到。到点你进直播间开播，可以同步 3D 队形课件、审弹幕、签到和随堂测。'
              : blockedReason(scope, me)
          }
          action={
            canSchedule ? (
              <Link href={newHref} className="btn btn-flag">
                <Plus aria-hidden="true" className="size-4" />
                安排直播
              </Link>
            ) : (
              <Link href="/live" className="btn btn-ghost btn-sm">
                看全部直播课表
              </Link>
            )
          }
        />
      ) : (
        <div className="grid gap-x-6 lg:grid-cols-2">
          <div>
            {groups.live.length > 0 && (
              <Section title="正在直播">
                <ul className="space-y-2">{groups.live.map(row)}</ul>
              </Section>
            )}
            <Section title="即将开始" more={addLink || undefined}>
              {groups.upcoming.length ? (
                <ul className="space-y-2">{groups.upcoming.map(row)}</ul>
              ) : (
                <p className="text-sm text-muted">没有排好的场次。</p>
              )}
            </Section>
          </div>
          <div>
            {groups.missed.length > 0 && (
              <Section title="过期未开播">
                <ul className="space-y-2">{groups.missed.map(row)}</ul>
              </Section>
            )}
            {groups.past.length > 0 && (
              <Section
                title="已结束或取消"
                more={
                  <Link
                    href="/live"
                    className="inline-flex h-9 items-center gap-0.5 text-sm font-semibold text-navy"
                  >
                    全部直播课表
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </Link>
                }
              >
                <ul className="space-y-2">{groups.past.map(row)}</ul>
              </Section>
            )}
            {canSchedule && (
              <Section title="排直播前看一眼">
                <ul className="space-y-1.5 text-sm leading-relaxed text-muted">
                  <li>学堂的直播是同步课堂：没有音视频，老师在现场或另开视频会议讲课。</li>
                  <li>要在直播里同步 3D 队形课件，排的时候要绑定你自己授课的课程。</li>
                  <li>弹幕要你或助教审核后才公开；助教还能移出捣乱的人。</li>
                </ul>
              </Section>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function LiveRow({
  session: s,
  me,
  group,
  canSchedule,
  selected,
  busy,
  onCancel,
}: {
  session: LiveSession;
  me: Me | null | undefined;
  /** 乐团或学习营的名字，写进班级群通知 */
  group: string;
  /** 服务端改、取消都要求主讲仍能管这个范围（成年、管理员或教练） */
  canSchedule: boolean;
  selected: boolean;
  busy: boolean;
  onCancel: () => void;
}) {
  const st = LIVE_STATUS[s.status];
  const isHost = Boolean(me && s.hostUserId === me.id);
  const isAssistant = Boolean(me && !isHost && s.assistantIds.includes(me.id));
  const editable = canSchedule && isHost && (s.status === 'SCHEDULED' || s.status === 'MISSED');
  const active = s.status === 'LIVE' || s.status === 'SCHEDULED';
  // 我是助教时不再把自己列进助教名单
  const names = s.assistants
    .filter((a) => a.userId !== me?.id)
    .map((a) => a.name)
    .join('、');

  return (
    <article
      id={`live-row-${s.id}`}
      aria-current={selected ? 'true' : undefined}
      className={clsx(
        'card-flat px-4 py-3',
        selected && 'shadow-[inset_3px_0_0_var(--color-lv)]',
        s.status === 'CANCELLED' && 'opacity-70',
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="tag shrink-0" style={{ '--tag': st.tone } as CSSProperties}>
          {s.status === 'LIVE' && <Radio aria-hidden="true" className="size-3" />}
          {st.label}
        </span>
        {selected && <span className="text-xs font-semibold text-lv-deep">所选场次</span>}
        <span className="font-num text-xs text-muted">{liveWindow(s.startAt, s.endAt)}</span>
      </div>
      <h3 className="mt-1.5 truncate text-[0.9375rem] font-semibold text-ink">{s.title}</h3>
      <p className="mt-0.5 truncate text-sm text-muted">
        {isHost ? '你主讲' : `主讲 ${s.host.name}`}
        {isAssistant
          ? ` · 你是助教${names ? `，另有 ${names}` : ''}`
          : names
            ? ` · 助教 ${names}`
            : ' · 没有助教'}
        {s.courseId && ' · 已绑定课程'}
      </p>
      {(active || editable) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Link
            href={`/live/${s.id}`}
            className={clsx('btn btn-sm', s.status === 'LIVE' ? 'btn-navy' : 'btn-ghost')}
          >
            {active ? '进入直播间' : '查看场次'}
          </Link>
          {active && (isHost || isAssistant) && (
            <ClassNoticeButton
              kind="LIVE"
              path={`/live/${s.id}`}
              data={{ title: s.title, group, startAt: s.startAt, endAt: s.endAt }}
            />
          )}
          {editable && (
            <>
              <Link href={`/teach/live/${s.id}/edit`} className="btn btn-ghost btn-sm">
                {s.status === 'MISSED' ? '重新排期' : '修改'}
              </Link>
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                className="ml-auto h-9 px-2 text-sm font-semibold text-zhu disabled:opacity-50"
              >
                {busy ? '正在取消…' : '取消这场'}
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
