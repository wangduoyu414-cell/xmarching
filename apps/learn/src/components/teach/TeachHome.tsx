'use client';
import { RehearsalView, useRehearsalBoard } from '@/components/teams/RehearsalPanel';
import { canAssign } from '@/lib/teach';

import { clsx } from 'clsx';
import {
  ArrowDown,
  ChevronRight,
  ClipboardCheck,
  GraduationCap,
  MessageCircleQuestion,
  Radio,
  ChartColumn,
  Settings2,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import type { Me } from '@/lib/client';
import { canScheduleLive } from '@/lib/live';
import { useMe } from '@/lib/session';
import { reviewHref } from '@/lib/review-context';
import {
  canManage,
  leaveTeams,
  parseTeachTab,
  ROLE_LABEL,
  type TeachTab,
  teachQuery,
  teachingLiveTarget,
  teachingScope,
  teachingTargetFromQuery,
  useScopes,
  workScopes,
  type WorkScope,
} from '@/lib/teach';
import { AttendancePanel } from './AttendancePanel';
import { CampPanel } from './CampPanel';
import { CompanionHandoffsPanel } from './CompanionHandoffsPanel';
import { GraduationPanel } from './GraduationPanel';
import { HomeworkPanel, NewHomeworkLink } from './HomeworkPanel';
import { LeaveInbox } from './LeaveInbox';
import { LivePanel } from './LivePanel';
import { ReviewQueue, useReviewQueue } from './ReviewQueue';
import { TeachingReportsPanel } from './TeachingReportsPanel';

/**
 * 教师工作台（10 号计划 WP2.14、09 §2.1 `/learn/teach`）：电脑优先，手机也能处理。
 * 乐团：本周出勤（逐人）、待批请假、本团作业、待点评；学习营：名单、营内作业、待点评。
 * 两者都有“直播”标签（B17）：排直播、指定助教、修改和取消。成员、声部、邀请码在“学校与乐团管理”。
 * 当前乐团和标签写在地址栏（`?team=…&tab=…`，B12），刷新、分享后不变；认不出来的参数回到默认。
 */
export function TeachHome({ initial, initialTab }: { initial?: string; initialTab?: string }) {
  const { me, loading } = useMe();
  return (
    <TeachWorkspace
      key={`${me?.id ?? 'signed-out'}:${initial ?? ''}:${initialTab ?? ''}`}
      me={me}
      loading={loading}
    />
  );
}

function TeachWorkspace({ me, loading }: { me: Me | null; loading: boolean }) {
  const scopes = useScopes(me, 'teaching');
  const query = useSearchParams();
  const [picked, setPicked] = useState(() => teachingTargetFromQuery(query));
  const [tab, setTab] = useState<TeachTab>(() => parseTeachTab(query.get('tab')));
  const list = workScopes(scopes.data ?? []);
  const scope = teachingScope(list, picked);
  if (scopes.isSuccess && scopes.isFetchedAfterMount && picked === null && list[0])
    setPicked(`${list[0].type}:${list[0].id}`);

  /** 换乐团、换标签时改写地址栏，不新增历史记录，也不重新请求页面 */
  const remember = (s: WorkScope, t: TeachTab) =>
    window.history.replaceState(null, '', teachQuery(s, activeTabFor(s, t)));
  const manageLink = me && scopes.isSuccess && canManage(scopes.data) && (
    <Link
      href="/manage"
      className="inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-navy underline-offset-4 hover:underline focus-visible:underline"
    >
      <Settings2 aria-hidden="true" className="size-4" />
      学校与乐团管理
    </Link>
  );

  return (
    <main className="min-w-0 pb-8 [overflow-wrap:anywhere]">
      <AppBar title="工作台" right={manageLink && <span className="pr-1">{manageLink}</span>} />
      {loading ? (
        <Skeleton rows={4} />
      ) : !me ? (
        <LoginCard body="老师登录后，在这里看出勤、批请假、布置和点评作业。" />
      ) : scopes.isPending || !scopes.isFetchedAfterMount ? (
        <Skeleton rows={4} />
      ) : scopes.isError ? (
        <ErrorState error={scopes.error} retry={() => void scopes.refetch()} />
      ) : (
        <>
          <div
            className={clsx(
              'flex flex-wrap items-center gap-2 px-4 pt-1 lg:pt-3',
              list.length <= 1 && scope && 'hidden',
            )}
          >
            {list.length > 2 ? (
              <label className="flex w-full min-w-0 items-center gap-3 text-sm font-semibold text-navy">
                教学范围
                <select
                  value={scope ? scope.type + ':' + scope.id : ''}
                  className="h-11 min-w-0 flex-1 rounded-btn border border-line bg-white px-2 text-base"
                  onChange={(event) => {
                    const next = teachingScope(list, event.currentTarget.value);
                    if (!next) return;
                    setPicked(next.type + ':' + next.id);
                    remember(next, tab);
                  }}
                >
                  {!scope && (
                    <option disabled value="">
                      请选择教学范围
                    </option>
                  )}
                  {list.map((s) => (
                    <option key={s.type + ':' + s.id} value={s.type + ':' + s.id}>
                      {s.type === 'CAMP' ? '学习营' : '乐团'} · {s.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              (list.length > 1 || !scope) &&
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
                      'min-h-11 max-w-full rounded-btn px-3 text-sm font-semibold lg:cursor-pointer',
                      active
                        ? 'bg-navy text-white'
                        : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)] lg:hover:bg-surface lg:hover:text-navy',
                    )}
                  >
                    {s.type === 'CAMP' ? `学习营 · ${s.name}` : s.name}
                  </button>
                );
              })
            )}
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
              highlight={teachingLiveTarget(query)}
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

const MODULE_ICONS: Record<TeachTab, LucideIcon> = {
  daily: ClipboardCheck,
  live: Radio,
  reports: ChartColumn,
  graduation: GraduationCap,
  handoffs: MessageCircleQuestion,
};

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
  me: Me;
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
      <div className="teach-heading mx-4 flex flex-wrap items-center justify-between gap-2 border-b border-line-strong pt-2 lg:gap-4 lg:pt-6">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pb-1 text-sm text-muted lg:pb-3">
          <span className="title text-xl text-ink lg:text-2xl">{scope.name}</span>
          <span className="text-xs font-semibold text-field lg:text-sm">
            你是{ROLE_LABEL[scope.role]}
          </span>
        </p>
        {tabs.length > 1 && (
          <div
            role="tablist"
            aria-label="教师工作台模块"
            className="teach-tabs flex w-full min-w-0 gap-x-1 lg:w-auto lg:flex-wrap lg:gap-x-4"
          >
            {tabs.map((t, index) => {
              const Icon = MODULE_ICONS[t.key];
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  id={`teach-tab-${t.key}`}
                  aria-controls="teach-panel"
                  tabIndex={activeTab === t.key ? 0 : -1}
                  aria-selected={activeTab === t.key}
                  onKeyDown={(event) => {
                    const direction =
                      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                    const target =
                      event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? tabs.length - 1
                          : direction
                            ? (index + direction + tabs.length) % tabs.length
                            : null;
                    if (target == null) return;
                    event.preventDefault();
                    document.getElementById(`teach-tab-${tabs[target].key}`)?.focus();
                    onTab(tabs[target].key);
                  }}
                  onClick={() => onTab(t.key)}
                  className="group relative inline-flex min-h-12 min-w-fit flex-1 flex-col items-center justify-center gap-1 whitespace-nowrap px-0.5 pb-2 pt-1 text-xs font-medium text-muted transition-colors hover:text-navy aria-selected:font-bold aria-selected:text-navy lg:scroll-mt-32 lg:flex-none lg:flex-row lg:gap-1.5 lg:pb-3 lg:text-sm"
                >
                  <Icon
                    className="size-4 group-aria-selected:text-teng-text lg:size-[1.125rem]"
                    aria-hidden="true"
                  />
                  {t.label}
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-px h-[3px] scale-x-0 bg-teng transition-transform duration-200 ease-march group-aria-selected:scale-x-100"
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div id="teach-panel" role="tabpanel" aria-labelledby={`teach-tab-${activeTab}`}>
        {activeTab === 'live' ? (
          <LivePanel scope={scope} me={me} canSchedule={canSchedule} highlight={highlight} />
        ) : activeTab === 'reports' && scope.type === 'TEAM' ? (
          <TeachingReportsPanel teamId={scope.id} />
        ) : activeTab === 'graduation' && scope.type === 'TEAM' ? (
          <GraduationPanel teamId={scope.id} />
        ) : activeTab === 'handoffs' && scope.type === 'TEAM' ? (
          <CompanionHandoffsPanel view="teacher" />
        ) : canAssign(scope) ? (
          <DailyBoard scope={scope} userId={me.id} canApproveLeave={canApproveLeave} />
        ) : (
          <>
            <AttendancePanel teamId={scope.id} />
            <p className="mt-5 px-4 text-sm text-muted">
              声部长可以提醒练习，布置和批改作业请联系乐团管理员或教练。
            </p>
          </>
        )}
      </div>
    </>
  );
}

function DailyBoard({
  scope,
  userId,
  canApproveLeave,
}: {
  scope: WorkScope;
  userId: string;
  canApproveLeave: boolean;
}) {
  const team = scope.type === 'TEAM';
  const queue = useReviewQueue(scope, userId);
  const board = useRehearsalBoard({
    teamId: scope.id,
    manage: true,
    enabled: team,
    actorId: userId,
  });
  const { summary } = board;
  const pending = queue.onlyRetry ? queue.retry : queue.items;
  const link =
    'group flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-3 text-center text-[0.8125rem] font-semibold text-white transition-colors hover:bg-white/10 focus-visible:bg-white/10 focus-visible:-outline-offset-4 focus-visible:outline-teng lg:flex-row lg:gap-2.5 lg:px-3 lg:py-4 lg:text-sm';
  const down = (
    <ArrowDown
      aria-hidden="true"
      className="hidden size-4 text-white/60 group-hover:text-teng group-focus-visible:text-teng motion-safe:transition-transform motion-safe:group-hover:translate-y-0.5 lg:block"
    />
  );
  return (
    <>
      <div className="teach-summary mx-4 mt-4 flex items-center overflow-hidden rounded-card bg-navy-deep lg:mt-5 lg:gap-5 lg:pr-5">
        <nav aria-label="教学待办" className="flex min-w-0 flex-1 divide-x divide-white/20">
          <a href="#review-queue" className={link}>
            <span className="block font-num text-2xl tabular-nums text-teng lg:text-4xl">
              {queue.submissions.isSuccess ? pending.length : '—'}
            </span>
            {queue.onlyRetry ? '重交待评' : '待点评'}
            {down}
          </a>
          {team && summary && (
            <>
              <a
                href="#rehearsals"
                className={link}
                onClick={() => {
                  if (!board.editing && summary.first) board.select(summary.first, true);
                }}
              >
                <span className="block font-num text-2xl tabular-nums text-teng lg:text-4xl">
                  {summary.unmarked}
                </span>
                <span>
                  未点名<span className="ml-1 text-xs font-normal text-white/75">人次</span>
                </span>
                {down}
              </a>
              <a href="#rehearsals" className={link}>
                <span className="block font-num text-2xl tabular-nums text-teng lg:text-4xl">
                  {summary.scheduled}
                </span>
                <span>
                  排练<span className="ml-1 text-xs font-normal text-white/75">场</span>
                </span>
                {down}
              </a>
            </>
          )}
        </nav>
        <NewHomeworkLink scope={scope} desktop />
      </div>
      <nav
        aria-label="日常教学操作"
        className="teach-actions mx-4 flex flex-wrap items-center gap-x-4 border-b border-line-strong text-sm font-semibold text-navy"
      >
        <NewHomeworkLink scope={scope} />
        <a href="#assignment-list">作业清单</a>
        {team && <a href="#weekly-attendance">出勤</a>}
        {team && canApproveLeave && <a href="#team-leave">请假</a>}
        {!team && <a href="#camp-roster">营员名单</a>}
        {queue.submissions.isSuccess && pending[0] && (
          <Link
            className="ml-auto text-field"
            href={reviewHref(pending[0].id, { ...scope, retry: queue.onlyRetry })}
          >
            开始点评
          </Link>
        )}
      </nav>
      <div className="academy-columns grid grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-x-1 xl:gap-x-3">
        <div className="min-w-0">
          <ReviewQueue queue={queue} />
          <div id="assignment-list" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
            <HomeworkPanel scope={scope} />
          </div>
        </div>
        <div className="min-w-0">
          {team ? (
            <>
              <div id="rehearsals" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
                <RehearsalView board={board} />
              </div>
              <div id="weekly-attendance" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
                <AttendancePanel teamId={scope.id} />
              </div>
              {canApproveLeave && (
                <div id="team-leave" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
                  <LeaveInbox teamId={scope.id} />
                </div>
              )}
            </>
          ) : (
            <div id="camp-roster" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
              <CampPanel campId={scope.id} />
            </div>
          )}
        </div>
      </div>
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
    <Link
      href={href}
      className="card-flat flex min-w-0 items-center gap-3 px-4 py-3 lg:scroll-mt-32 lg:hover:bg-surface lg:focus-visible:bg-surface"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9375rem] font-semibold [overflow-wrap:anywhere]">
          {title}
        </span>
        {meta && (
          <span className="mt-0.5 block text-sm text-muted [overflow-wrap:anywhere]">{meta}</span>
        )}
      </span>
      {tag}
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
    </Link>
  );
}
