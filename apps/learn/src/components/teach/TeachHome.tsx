'use client';
import { RehearsalPanel } from '@/components/teams/RehearsalPanel';
import { canAssign } from '@/lib/teach';

import { clsx } from 'clsx';
import { ChevronRight, Settings2 } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import type { Me } from '@/lib/client';
import { canScheduleLive } from '@/lib/live';
import { useMe } from '@/lib/session';
import {
  canManage,
  leaveTeams,
  parseTeachTab,
  ROLE_LABEL,
  type TeachTab,
  teachQuery,
  teachingScope,
  useScopes,
  workScopes,
  type WorkScope,
} from '@/lib/teach';
import { AttendancePanel } from './AttendancePanel';
import { CampPanel } from './CampPanel';
import { CompanionHandoffsPanel } from './CompanionHandoffsPanel';
import { GraduationPanel } from './GraduationPanel';
import { HomeworkPanel } from './HomeworkPanel';
import { LeaveInbox } from './LeaveInbox';
import { LivePanel } from './LivePanel';
import { ReviewQueue } from './ReviewQueue';
import { TeachingReportsPanel } from './TeachingReportsPanel';

/**
 * 教师工作台（10 号计划 WP2.14、09 §2.1 `/learn/teach`）：电脑优先，手机也能处理。
 * 乐团：本周出勤（逐人）、待批请假、本团作业、待点评；学习营：名单、营内作业、待点评。
 * 两者都有“直播”标签（B17）：排直播、指定助教、修改和取消。成员、声部、邀请码在“学校与乐团管理”。
 * 当前乐团和标签写在地址栏（`?team=…&tab=…`，B12），刷新、分享后不变；认不出来的参数回到默认。
 */
export function TeachHome({
  initial,
  initialTab,
  highlight,
}: {
  initial?: string;
  initialTab?: string;
  highlight?: string;
}) {
  const { me, loading } = useMe();
  return (
    <TeachWorkspace
      key={`${me?.id ?? 'signed-out'}:${initial ?? ''}:${initialTab ?? ''}`}
      me={me}
      loading={loading}
      initial={initial}
      initialTab={initialTab}
      highlight={highlight}
    />
  );
}

function TeachWorkspace({
  me,
  loading,
  initial,
  initialTab,
  highlight,
}: {
  me: Me | null;
  loading: boolean;
  initial?: string;
  initialTab?: string;
  highlight?: string;
}) {
  const scopes = useScopes(me);
  const [picked, setPicked] = useState<string | null>(initial ?? null);
  const [tab, setTab] = useState<TeachTab>(() => parseTeachTab(initialTab));
  const list = workScopes(scopes.data ?? []);
  const scope = teachingScope(list, picked);
  if (scopes.isSuccess && picked === null && list[0]) setPicked(`${list[0].type}:${list[0].id}`);

  /** 换乐团、换标签时改写地址栏，不新增历史记录，也不重新请求页面 */
  const remember = (s: WorkScope, t: TeachTab) =>
    window.history.replaceState(null, '', teachQuery(s, activeTabFor(s, t)));

  return (
    <main className="pb-8">
      <AppBar title="工作台" />
      {loading ? (
        <Skeleton rows={4} />
      ) : !me ? (
        <LoginCard body="老师登录后，在这里看出勤、批请假、布置和点评作业。" />
      ) : scopes.isPending ? (
        <Skeleton rows={4} />
      ) : scopes.isError ? (
        <ErrorState error={scopes.error} retry={() => void scopes.refetch()} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
            {(list.length > 1 || !scope) &&
              list.map((s) => {
                const key = `${s.type}:${s.id}`;
                const active = s === scope;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setPicked(key);
                      remember(s, tab);
                    }}
                    className={clsx(
                      'h-9 shrink-0 rounded-[3px] px-3 text-sm font-semibold',
                      active
                        ? 'bg-navy text-white'
                        : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                    )}
                  >
                    {s.type === 'CAMP' ? `学习营 · ${s.name}` : s.name}
                  </button>
                );
              })}
            <div className="ml-auto flex flex-wrap items-center gap-3">
              {canManage(scopes.data ?? []) && (
                <Link
                  href="/manage"
                  className="inline-flex h-9 items-center gap-1.5 text-sm font-semibold text-navy hover:underline"
                >
                  <Settings2 aria-hidden="true" className="size-4" />
                  学校与乐团管理
                </Link>
              )}
            </div>
          </div>
          {scope ? (
            <ScopeBoard
              key={`${me.id}:${scope.type}:${scope.id}:${scope.role}`}
              scope={scope}
              me={me}
              canSchedule={canScheduleLive(scopes.data ?? [], scope, me)}
              canApproveLeave={leaveTeams(scopes.data ?? []).some((t) => t.id === scope.id)}
              tab={activeTabFor(scope, tab)}
              onTab={(t) => {
                setTab(t);
                remember(scope, t);
              }}
              highlight={highlight}
            />
          ) : (
            <Empty
              title={picked ? '原教学范围已失效，请重新选择' : '还没有你带的乐团或学习营'}
              body={
                picked
                  ? '原链接或权限已变化。请明确选择上方有权管理的乐团或学习营后继续。'
                  : '学校或乐团的管理员把你设为老师、教练后，这里会出现本团的出勤和作业。'
              }
              action={
                canManage(scopes.data ?? []) ? (
                  <Link href="/manage" className="btn btn-ghost btn-sm">
                    去学校与乐团管理
                  </Link>
                ) : undefined
              }
            />
          )}
        </>
      )}
    </main>
  );
}

const TEACH_TABS: Record<WorkScope['type'], { key: TeachTab; label: string }[]> = {
  TEAM: [
    { key: 'daily', label: '出勤与作业' },
    { key: 'live', label: '直播' },
    { key: 'reports', label: '学期汇报' },
    { key: 'graduation', label: '毕业与校友' },
    { key: 'handoffs', label: '请老师答疑' },
  ],
  CAMP: [
    { key: 'daily', label: '名单与作业' },
    { key: 'live', label: '直播' },
  ],
};

/** 换到学习营时，乐团才有的标签回到默认；换回乐团时恢复原来的标签 */
function activeTabFor(scope: WorkScope, tab: TeachTab): TeachTab {
  return TEACH_TABS[scope.type].some((t) => t.key === tab) ? tab : 'daily';
}

function ScopeBoard({
  scope,
  me,
  canSchedule,
  canApproveLeave,
  tab: activeTab,
  onTab,
  highlight,
}: {
  scope: WorkScope;
  me: Me | null | undefined;
  canSchedule: boolean;
  /** 乐团管理员、教练才能批请假；声部长打开“待批请假”只会被服务端拒，不显示 */
  canApproveLeave: boolean;
  tab: TeachTab;
  onTab: (tab: TeachTab) => void;
  highlight?: string;
}) {
  const tabs = TEACH_TABS[scope.type];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
        <p className="text-sm text-muted">
          {scope.name} · 你是{ROLE_LABEL[scope.role]}
        </p>
        {tabs.length > 1 && (
          <div role="tablist" aria-label="教师工作台模块" className="flex flex-wrap gap-2">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={activeTab === t.key}
                onClick={() => onTab(t.key)}
                className={clsx(
                  'h-9 rounded-[3px] px-3 text-sm font-semibold transition-colors',
                  activeTab === t.key
                    ? 'bg-navy text-white'
                    : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)] hover:text-navy',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {activeTab === 'live' ? (
        <LivePanel scope={scope} me={me} canSchedule={canSchedule} highlight={highlight} />
      ) : activeTab === 'reports' && scope.type === 'TEAM' ? (
        <TeachingReportsPanel teamId={scope.id} />
      ) : activeTab === 'graduation' && scope.type === 'TEAM' ? (
        <GraduationPanel teamId={scope.id} />
      ) : activeTab === 'handoffs' && scope.type === 'TEAM' ? (
        <CompanionHandoffsPanel view="teacher" />
      ) : (
        <div className="grid gap-x-6 lg:grid-cols-2">
          <div>
            {scope.type === 'TEAM' ? (
              <>
                <AttendancePanel teamId={scope.id} />
                {canAssign(scope) && <RehearsalPanel key={scope.id} teamId={scope.id} manage />}
                {canApproveLeave && <LeaveInbox teamId={scope.id} />}
              </>
            ) : (
              <CampPanel campId={scope.id} />
            )}
          </div>
          <div>
            {canAssign(scope) ? (
              <>
                <ReviewQueue scope={scope} userId={me!.id} />
                <HomeworkPanel scope={scope} />
              </>
            ) : (
              <p className="mt-5 text-sm text-muted">
                声部长可以提醒练习，布置和批改作业请联系乐团管理员或教练。
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** 列表里的一行链接（作业、提交） */
export function RowLink({
  href,
  title,
  meta,
  tag,
}: {
  href: string;
  title: string;
  meta?: string;
  tag?: ReactNode;
}) {
  return (
    <Link href={href} className="card-flat flex items-center gap-3 px-4 py-3">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] font-semibold">{title}</span>
        {meta && <span className="mt-0.5 block truncate text-sm text-muted">{meta}</span>}
      </span>
      {tag}
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
    </Link>
  );
}
