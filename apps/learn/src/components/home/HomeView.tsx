'use client';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Bell,
  CalendarCheck,
  ChevronRight,
  KeyRound,
  MessageSquare,
  PlayCircle,
  Radio,
  Search,
  Tent,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type CSSProperties, useEffect } from 'react';
import { Wordmark } from '@/components/AppBar';
import { Seal } from '@/components/checkin/Seal';
import { CourseTile } from '@/components/CourseTile';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { beijingToday, useDayCheckIns, useMemberships } from '@/lib/checkin';
import { api, call, type Me, type MyCourse, type PersonaKind } from '@/lib/client';
import { isAvailable, useFeatures } from '@/lib/features';
import { actionableTasks, myTasks, taskLabel } from '@/lib/homework-pages';
import { awaitingMyDecision } from '@/lib/guardians';
import { dueText, HOMEWORK_KIND, localText } from '@/lib/homework';
import {
  PERSONA_LABEL,
  primaryPersona,
  useCourses,
  useGreeting,
  useMyLearning,
  usePersonas,
} from '@/lib/learn';
import { liveWindow, useLiveList } from '@/lib/live';
import { isTeaching } from '@/lib/persona-groups';
import { loginHref, siteHref, useMe, useSiteLocale } from '@/lib/session';
import { EnthusiastToday, OrgToday, PerformerToday, TeacherWaiting } from './TodayBlocks';

/**
 * 学堂首页（09 §4.1）：按主身份换第一屏（B2：11 种身份都有自己的一块）。
 * 学员先看“接着学”和今天的练习；家长先看孩子；教学组先看工作台和待批的事；
 * 演员先看招募中的机会和参演卡；机构成员先看需求收件箱；爱好者先看社区问答。
 */
export function HomeView() {
  const { me, loading, error } = useMe();
  const siteLocale = useSiteLocale();
  const personas = usePersonas(me);
  const router = useRouter();
  const hello = useGreeting();
  const noPersona = Boolean(me) && personas.isSuccess && personas.data.length === 0;
  // 第一次进入：先选身份（09 §2.5）
  useEffect(() => {
    if (noPersona) router.replace('/start');
  }, [noPersona, router]);

  return (
    <main className="pb-10">
      <header className="flex h-14 items-center justify-between px-4 lg:h-12">
        <span className="lg:hidden">
          <Wordmark />
        </span>
        <span className="hidden text-sm font-medium text-muted lg:inline">{hello}</span>
        <span className="flex items-center gap-1 lg:hidden">
          <a
            href={siteHref('/', siteLocale)}
            className="inline-flex items-center gap-0.5 rounded-[3px] border border-line bg-white px-2.5 py-1 text-xs font-medium text-navy"
          >
            官网
            <ArrowUpRight aria-hidden="true" className="size-3" />
          </a>
          <Link
            href="/search"
            aria-label="搜索课程、问答和乐团"
            className="grid size-11 place-items-center text-navy"
          >
            <Search aria-hidden="true" className="size-5" />
          </Link>
          {me && <UnreadBell />}
        </span>
      </header>
      {error ? (
        <ErrorState error={error} />
      ) : loading || (me && (personas.isPending || noPersona)) ? (
        <Skeleton rows={4} />
      ) : me ? (
        <MemberHome me={me} persona={primaryPersona(personas.data)?.persona ?? 'ENTHUSIAST'} />
      ) : (
        <Welcome />
      )}
    </main>
  );
}

function UnreadBell() {
  const unread = useQuery({
    queryKey: ['unread'],
    queryFn: () => call(() => api.GET('/api/v1/me/notifications/unread-count')),
    staleTime: 60_000,
  });
  const count = unread.data?.count ?? 0;
  return (
    <Link
      href="/messages?tab=notices"
      aria-label={count ? `通知，${count} 条未读` : '通知'}
      className="relative grid size-11 place-items-center text-navy"
    >
      <Bell aria-hidden="true" className="size-[1.375rem]" />
      {count > 0 && (
        <span className="absolute right-2 top-2 grid min-w-4 place-items-center rounded-full bg-zhu px-1 font-num text-[0.625rem] leading-4 text-white">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}

/** 没登录：一句话说明学堂是什么，登录；也可以先看课程 */
function Welcome() {
  const courses = useCourses();
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
      <section className="px-4 pt-2">
        <div className="overflow-hidden border-t-2 border-navy">
          {/* eslint-disable-next-line @next/next/no-img-element -- 官网的日场插画 */}
          <img
            src="/art/scenes/practice-hall.webp"
            alt="排练厅里，几名队员拿着鼓和号对着镜子练习"
            className="aspect-[21/9] w-full object-cover lg:aspect-[16/9]"
          />
          <div className="pb-3 pt-5 lg:pr-5">
            <h1 className="title max-w-lg text-[1.375rem] leading-snug lg:text-[1.75rem]">
              行进乐团的课程、练习和乐团生活
            </h1>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">
              跟着拍点学基本功，在乐团里打卡、交作业，老师按拍点评。和官网用同一个账号。
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-4">
              <a href={loginHref('/')} className="btn btn-flag">
                登录进入学堂
              </a>
              <Link
                href="/courses"
                className="inline-flex min-h-11 items-center text-sm font-semibold text-navy underline underline-offset-4"
              >
                先看看课程
              </Link>
            </div>
          </div>
        </div>
      </section>
      <Recommended
        courses={courses.data}
        loading={courses.isPending}
        error={courses.error}
        retry={() => void courses.refetch()}
      />
    </div>
  );
}

function MemberHome({ me, persona }: { me: Me; persona: PersonaKind }) {
  // 功能没开放或外部服务没接通时隐藏对应卡片（E2-F）；没返回先当作可用
  const features = useFeatures();
  const featureOn = (key: string) => isAvailable(features.data, key);
  const shortcuts = [
    { href: '/companion', label: 'AI 伴学', icon: MessageSquare, feature: 'companion' },
    { href: '/camps', label: '学习营', icon: Tent, feature: null },
    { href: '/live', label: '直播课', icon: Radio, feature: 'live' },
    { href: '/checkin', label: '打卡印章', icon: CalendarCheck, feature: null },
  ].filter((item) => !item.feature || featureOn(item.feature));
  const learning = useMyLearning(me);
  const courses = useCourses();
  const live = useLiveList(me);
  const hello = useGreeting();
  const latest = [...(learning.data ?? [])].sort((a, b) =>
    b.lastWatchedAt.localeCompare(a.lastWatchedAt),
  )[0];
  const started = new Set(learning.data?.map((item) => item.course.id));
  const liveItems = live.data?.items ?? [];
  const activeLive = liveItems.find((s) => s.status === 'LIVE');
  const nextLive =
    activeLive ?? liveItems.find((s) => s.status === 'SCHEDULED' || s.status === 'REPLAY_READY');

  return (
    <>
      <section className="px-4 pt-1">
        <p className="text-sm text-muted lg:hidden">{hello}</p>
        <div className="mt-0.5 flex items-center gap-2">
          <p className="title truncate text-[1.5rem]">{me.nickname}</p>
          <Link
            href="/me"
            className="tag shrink-0"
            aria-label={`主身份：${PERSONA_LABEL[persona]}，去切换`}
          >
            {PERSONA_LABEL[persona]}
          </Link>
        </div>
      </section>

      {/* 手机端高频学习快捷入口（<1024px 补足桌面侧栏的伴学、学习营、直播与打卡入口） */}
      <nav aria-label="快捷入口" className="mt-3 px-4 lg:hidden">
        <ul
          className={`grid gap-2 ${shortcuts.length === 2 ? 'grid-cols-2' : shortcuts.length === 3 ? 'grid-cols-3' : 'grid-cols-4'}`}
        >
          {shortcuts.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="card-flat flex min-h-14 flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-semibold text-navy transition-colors hover:bg-surface"
              >
                <item.icon aria-hidden="true" className="size-4 text-navy" />
                <span>{item.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {featureOn('live') && activeLive && (
        <section className="mt-4 px-4">
          <Link
            href={`/live/${activeLive.id}`}
            className="card flex items-center gap-3 border-zhu/35 px-4 py-3"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-zhu text-white">
              <Radio aria-hidden="true" className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-zhu">正在直播</span>
              <span className="block truncate font-semibold text-ink">{activeLive.title}</span>
              <span className="block text-xs text-muted">
                {liveWindow(activeLive.startAt, activeLive.endAt)}
              </span>
            </span>
            <span className="btn btn-flag btn-sm shrink-0">进入直播间</span>
          </Link>
        </section>
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div>
          {latest?.lastLessonId && <ContinueCard item={latest} />}
          {persona === 'STUDENT' && <StudentToday me={me} />}
          {persona === 'PARENT' && <ParentToday me={me} />}
          {isTeaching(persona) && <TeacherToday me={me} />}
          {persona === 'PERFORMER' && <PerformerToday me={me} />}
          {persona === 'ORG_MEMBER' && <OrgToday me={me} />}
          {persona === 'ENTHUSIAST' && <EnthusiastToday me={me} />}
          {featureOn('live') && nextLive && !activeLive && (
            <Section
              title="直播课表"
              more={
                <Link href="/live" className="text-sm font-semibold text-navy">
                  全部场次
                </Link>
              }
            >
              <Link
                href={`/live/${nextLive.id}`}
                className="card-flat flex items-center gap-3 px-4 py-3"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-[3px] bg-surface text-navy">
                  <Radio aria-hidden="true" className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-teng-text">
                    {nextLive.status === 'REPLAY_READY' ? '回放可看' : '即将开播'}
                  </span>
                  <span className="block truncate text-[0.9375rem] font-semibold">
                    {nextLive.title}
                  </span>
                  <span className="block text-xs text-muted">
                    {liveWindow(nextLive.startAt, nextLive.endAt)}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
              </Link>
            </Section>
          )}
        </div>

        <Recommended
          courses={courses.data?.filter((course) => !started.has(course.id))}
          loading={courses.isPending}
          error={courses.error}
          retry={() => void courses.refetch()}
        />
      </div>
    </>
  );
}

/** 接着学：上次看到的课时，一键继续 */
function ContinueCard({ item }: { item: MyCourse }) {
  const total = item.course.lessonCount || 1;
  return (
    <section className="mt-5 px-4">
      <Link
        href={`/lessons/${item.lastLessonId}?course=${encodeURIComponent(item.course.slug)}`}
        className="card flex items-center gap-4 px-4 py-4"
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-navy text-white">
          <PlayCircle aria-hidden="true" className="size-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold text-faint">
            接着学 · {item.course.title}
          </span>
          <span className="title mt-0.5 block truncate text-[1.0625rem]">
            {item.lastLessonTitle}
          </span>
          <span className="mt-2 flex items-center gap-2 text-xs text-muted">
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-surface">
              <span
                className="block h-full bg-navy"
                style={{ width: `${Math.round((item.completedLessons / total) * 100)}%` }}
              />
            </span>
            <span className="font-num">
              {item.completedLessons}/{item.course.lessonCount}
            </span>
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
      </Link>
    </section>
  );
}

/** 学员：今天的练习（09 §4.1）：今天打没打卡，老师和学习营布置的作业 */
function StudentToday({ me }: { me: Me }) {
  const today = beijingToday();
  const day = useDayCheckIns(me, today);
  const memberships = useMemberships(me);
  const homework = useQuery({
    queryKey: ['my-homework', 'OPEN'],
    queryFn: ({ signal }) => myTasks(undefined, signal),
  });
  const requests = useQuery({
    queryKey: ['guardian-requests'],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
    enabled: me.isMinor,
  });
  const pending = awaitingMyDecision(requests.data, me.id).filter((r) => r.kind === 'BIND');
  const items = actionableTasks(homework.data?.items ?? []);
  const checked = (day.data?.items.length ?? 0) > 0;
  return (
    <Section
      title="今天的练习"
      more={
        <Link href="/checkin" className="text-sm font-semibold text-navy">
          打卡与印章
        </Link>
      }
    >
      <Link href="/checkin" className="card-flat flex items-center gap-3 px-4 py-3">
        {checked ? (
          <Seal text="今日打卡" size={40} />
        ) : (
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full shadow-[inset_0_0_0_2px_var(--color-teng)]"
          >
            <CalendarCheck className="size-5 text-navy" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9375rem] font-semibold">
            {day.isError
              ? '打卡状态读取失败'
              : day.isPending
                ? '　'
                : checked
                  ? '今天已打卡'
                  : '今天还没打卡'}
          </span>
          <span className="block text-sm text-muted">
            {checked ? '看看本团打卡墙和印章册' : '学完一节课会自动打卡'}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
      </Link>
      {pending.length > 0 && (
        <Link className="card-flat mt-3 flex p-4 text-navy" href="/me#guardian">
          有 {pending.length} 个家长绑定请求待你确认
        </Link>
      )}
      {homework.isError ? (
        <ErrorState error={homework.error} retry={() => void homework.refetch()} />
      ) : homework.isPending ? (
        <div className="mt-3">
          <Skeleton rows={1} />
        </div>
      ) : items.length ? (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={`/homework/${item.id}`}
                className="card-flat flex items-center gap-3 px-4 py-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-faint">
                    {HOMEWORK_KIND[item.kind]} ·{' '}
                    {item.campTitle ?? localText(item.teamName) ?? '作业'}
                  </span>
                  <span className="mt-0.5 block truncate text-[0.9375rem] font-semibold">
                    {item.title}
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">{dueText(item.dueAt)}</span>
                </span>
                <span
                  className="tag shrink-0"
                  style={
                    {
                      '--tag':
                        item.submissionStatus === 'RETURNED'
                          ? 'var(--color-zhu)'
                          : item.submissionStatus
                            ? 'var(--color-lv-deep)'
                            : 'var(--color-navy)',
                    } as CSSProperties
                  }
                >
                  {taskLabel(item.submissionStatus, item.recordingConsent)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">暂无进行中的作业。可从下面的课程里挑一节跟着练。</p>
      )}
      {memberships.isSuccess && memberships.data.length === 0 && (
        <Link href="/teams" className="card-flat mt-3 flex items-center gap-3 px-4 py-4">
          <KeyRound aria-hidden="true" className="size-5 shrink-0 text-navy" />
          <span className="min-w-0 flex-1">
            <span className="block text-[0.9375rem] font-semibold">还没有加入乐团</span>
            <span className="block text-sm text-muted">输入老师给的邀请码，或者扫码入团</span>
          </span>
          <ChevronRight aria-hidden="true" className="size-5 text-faint" />
        </Link>
      )}
    </Section>
  );
}

/** 家长：孩子和待处理的同意（09 §4.9） */
function ParentToday({ me }: { me: Me }) {
  const children = useQuery({
    queryKey: ['children'],
    queryFn: () => call(() => api.GET('/api/v1/me/children')),
  });
  const requests = useQuery({
    queryKey: ['guardian-requests'],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
  });
  const list = children.data ?? [];
  const pending = awaitingMyDecision(requests.data, me.id).length;
  return (
    <Section title="孩子">
      {pending > 0 && (
        <Link href="/children" className="card-flat mb-3 flex items-center gap-3 px-4 py-3">
          <span aria-hidden="true" className="size-2 rounded-full bg-zhu" />
          <span className="flex-1 text-[0.9375rem] font-semibold">{pending} 件事等你同意</span>
          <ChevronRight aria-hidden="true" className="size-5 text-faint" />
        </Link>
      )}
      {children.isPending ? (
        <Skeleton rows={1} />
      ) : list.length ? (
        <ul className="space-y-2">
          {list.map((child) => (
            <li key={child.id}>
              <Link
                href={`/children#${child.id}`}
                className="card-flat flex items-center gap-3 px-4 py-3"
              >
                <span className="grid size-10 place-items-center rounded-full bg-surface font-semibold text-navy">
                  {[...child.nickname][0]}
                </span>
                <span className="flex-1 text-[0.9375rem] font-semibold">{child.nickname}</span>
                <ChevronRight aria-hidden="true" className="size-5 text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card-flat px-4 py-5">
          <p className="text-[0.9375rem] font-semibold">还没有绑定孩子</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            让孩子在自己的学堂“我的”里出示二维码，你扫码确认就能绑定。
          </p>
        </div>
      )}
    </Section>
  );
}

/** 老师：待点评的作业，一键进工作台（WP2.14）；下面再列待批的请假、等你回复的学员提问（B2） */
function TeacherToday({ me }: { me: Me }) {
  const pending = useQuery({
    queryKey: ['submissions', 'manage', 'SUBMITTED', 'count'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/homework-submissions', {
          params: { query: { status: 'SUBMITTED', pageSize: 1 } },
        }),
      ),
  });
  const count = pending.data?.total ?? 0;
  return (
    <Section title="工作台">
      <Link href="/teach" className="card-flat flex items-center gap-3 px-4 py-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-navy font-num text-white">
          {pending.isSuccess ? count : '·'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9375rem] font-semibold">
            {count ? `${count} 份作业等你点评` : '进入工作台'}
          </span>
          <span className="block text-sm text-muted">出勤、请假、布置和点评作业</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
      </Link>
      <TeacherWaiting me={me} />
    </Section>
  );
}

function Recommended({
  courses,
  loading,
  error,
  retry,
}: {
  courses: ReturnType<typeof useCourses>['data'];
  loading: boolean;
  error?: unknown;
  retry?: () => void;
}) {
  return (
    <Section
      title="推荐课程"
      more={
        <Link
          href="/courses"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-navy"
        >
          全部课程
        </Link>
      }
    >
      {error ? (
        <ErrorState error={error} retry={retry} />
      ) : loading ? (
        <Skeleton rows={2} />
      ) : courses?.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {courses.slice(0, 4).map((course) => (
            <li key={course.id}>
              <CourseTile course={course} layout="row" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="card-flat px-4 py-5 text-sm text-muted">课程正在准备中。</p>
      )}
    </Section>
  );
}
