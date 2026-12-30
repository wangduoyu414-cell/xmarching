'use client';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarCheck,
  ChevronRight,
  KeyRound,
  MessageSquare,
  Play,
  Radio,
  Search,
  Tent,
} from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { useProfessionalAccess } from '@/lib/academy-navigation';
import { Wordmark } from '@/components/AppBar';
import { Seal } from '@/components/checkin/Seal';
import { CourseMeter, CourseTile } from '@/components/CourseTile';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { beijingToday, useDayCheckIns, useMemberships } from '@/lib/checkin';
import { api, call, type Me, type MyCourse, type PersonaKind } from '@/lib/client';
import { isAvailable, useFeatures } from '@/lib/features';
import { actionableTasks, myTasks, taskLabel } from '@/lib/homework-pages';
import { readyCoursesFirst } from '@/lib/home-today';
import { awaitingMyDecision, isCurrentConsent } from '@/lib/guardians';
import { dueText, HOMEWORK_KIND, localText } from '@/lib/homework';
import {
  courseArt,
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
  return (
    <main className="pb-10">
      <header className="flex h-14 items-center justify-between gap-2 border-b border-line bg-white pl-4 pr-2 lg:hidden">
        <Wordmark />
        <span className="flex items-center">
          <a
            href={siteHref('/', siteLocale)}
            className="inline-flex h-11 items-center gap-0.5 px-1.5 text-xs font-semibold text-navy"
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
          {me ? (
            <UnreadBell />
          ) : (
            !loading && (
              <a
                href={loginHref('/', siteLocale)}
                className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-navy"
              >
                登录
              </a>
            )
          )}
        </span>
      </header>
      {error ? (
        <ErrorState error={error} />
      ) : loading || (me && personas.isPending) ? (
        <Skeleton rows={4} />
      ) : me && personas.isError ? (
        <ErrorState error={personas.error} retry={() => void personas.refetch()} />
      ) : me ? (
        <MemberHome me={me} persona={primaryPersona(personas.data)?.persona} />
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

/** 游客可以先选课、看作品，再决定是否登录。 */
function Welcome() {
  const locale = useSiteLocale();
  const features = useFeatures();
  const courses = useCourses('recommendations');
  const hello = useGreeting();
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-2 lg:pt-8 xl:gap-4 xl:pt-10">
      <section className="lg:px-4">
        <div className="overflow-hidden bg-navy-deep text-white lg:rounded-card">
          {/* eslint-disable-next-line @next/next/no-img-element -- 官网的排练厅场景 */}
          <img
            src="/art/scenes/practice-hall.webp"
            alt="排练厅里，老师指导队员练习小鼓"
            fetchPriority="high"
            className="aspect-[2.1] w-full object-cover lg:aspect-[16/10]"
          />
          <div className="relative px-5 pb-6 pt-5 lg:p-7 xl:p-8">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[3px] bg-teng before:block before:h-full before:w-[12%] before:bg-zhu"
            />
            <p className="hidden items-center gap-3 text-sm font-medium tracking-wide text-teng lg:flex">
              {hello}，欢迎来到 XMarching 学堂
              <span aria-hidden="true" className="h-px w-12 bg-teng/60" />
            </p>
            <h1 className="title text-[clamp(1.125rem,5.6vw,1.5rem)] leading-snug text-balance lg:mt-3 lg:text-[clamp(1.75rem,2.55vw,2.25rem)]">
              从第一拍开始<span className="lg:block">练习行进艺术</span>
            </h1>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-white/85 lg:mt-3 lg:text-base lg:leading-relaxed">
              按方向和难度选课，标有「可试看」的课时可以直接体验。
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 lg:mt-6 lg:gap-x-6">
              <Link href="/courses" className="btn btn-flag btn-flag-light">
                浏览课程 <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
              <a
                href={loginHref('/', locale)}
                className="inline-flex min-h-11 items-center text-sm font-semibold text-white hover:text-teng"
              >
                登录后继续学习
              </a>
            </div>
          </div>
        </div>
        <nav
          aria-label="探索更多"
          className="mx-4 mt-4 divide-y divide-line border-y border-line lg:mx-0"
        >
          {courses.data?.some((c) => c.level === 'BEGINNER') && (
            <Link
              href="/courses?level=BEGINNER"
              className="flex min-h-12 items-center justify-between gap-3 text-sm font-semibold text-navy hover:text-qing"
            >
              零基础入门 <ChevronRight aria-hidden="true" className="size-4" />
            </Link>
          )}
          {isAvailable(features.data, 'live') && (
            <Link
              href="/live"
              className="flex min-h-12 items-center gap-3 text-sm font-semibold text-navy hover:text-qing"
            >
              直播与回放{' '}
              <span className="ml-auto text-xs font-normal text-muted">登录后查看课表</span>
              <ChevronRight aria-hidden="true" className="size-4" />
            </Link>
          )}
          <a
            href={siteHref('/learning#activities', locale)}
            className="flex min-h-12 items-center justify-between gap-3 text-sm font-semibold text-navy hover:text-qing"
          >
            培训与研学 <ArrowUpRight aria-hidden="true" className="size-4" />
          </a>
          <a
            href={siteHref('/review', locale)}
            className="flex min-h-12 items-center justify-between gap-3 text-sm font-semibold text-navy hover:text-qing"
          >
            欣赏乐团作品 <ArrowUpRight aria-hidden="true" className="size-4" />
          </a>
        </nav>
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

function MemberHome({ me, persona }: { me: Me; persona: PersonaKind | undefined }) {
  const access = useProfessionalAccess(me);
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
  const courses = useCourses('recommendations');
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
      <section className="home-identity px-4 pt-4 lg:pt-7">
        <p className="text-sm font-medium text-muted">{hello}</p>
        <div className="mt-0.5 flex items-center gap-2">
          <h1 className="title truncate text-2xl lg:text-3xl">{me.nickname}</h1>
          <Link
            href="/me"
            className="ml-1 inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-teng-text underline-offset-4 hover:underline"
            aria-label={
              persona ? `主身份：${PERSONA_LABEL[persona]}，查看个人资料` : '查看个人资料'
            }
          >
            {persona ? PERSONA_LABEL[persona] : '个人资料'}
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </section>

      {/* 手机端高频学习快捷入口（<1024px 补足桌面侧栏的伴学、学习营、直播与打卡入口） */}
      <nav
        aria-label="快捷入口"
        className="home-shortcuts mx-4 mt-3 border-y border-line lg:hidden"
      >
        <ul
          className={`grid gap-2 ${shortcuts.length === 2 ? 'grid-cols-2' : shortcuts.length === 3 ? 'grid-cols-3' : 'grid-cols-4'}`}
        >
          {shortcuts.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="flex min-h-16 flex-col items-center justify-center gap-1.5 py-2 text-xs font-semibold text-navy transition-colors active:bg-surface"
              >
                <item.icon aria-hidden="true" className="size-5 text-field" />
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

      <div className="lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-2 xl:gap-4">
        <div className="academy-columns min-w-0">
          {isTeaching(persona) && access.teach && <TeacherToday me={me} />}
          {latest?.lastLessonId && <ContinueCard item={latest} />}
          {(!persona || persona === 'STUDENT') && (
            <nav
              aria-label="我的学习"
              className="mx-4 mt-5 flex flex-wrap items-center gap-x-5 border-y border-line text-sm font-semibold text-navy"
            >
              {featureOn('learning') && (
                <Link
                  className="inline-flex min-h-11 items-center hover:text-qing"
                  href="/me#learning"
                >
                  我的课程
                </Link>
              )}
              <Link className="inline-flex min-h-11 items-center hover:text-qing" href="/teams">
                我的乐团
              </Link>
              {featureOn('graph') && !me.isMinor && (
                <Link
                  className="inline-flex min-h-11 items-center hover:text-qing"
                  href="/me/resume"
                >
                  成长记录
                </Link>
              )}
            </nav>
          )}
          {persona === 'STUDENT' && <StudentToday me={me} />}
          {persona === 'PARENT' && <ParentToday me={me} />}
          {persona === 'PERFORMER' && <PerformerToday me={me} />}
          {persona === 'ORG_MEMBER' && access.org && <OrgToday me={me} />}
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
          member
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
  const { course, completedLessons } = item;
  return (
    <section className="home-continue mt-5 px-4">
      <Link
        href={`/lessons/${item.lastLessonId}?course=${encodeURIComponent(course.slug)}`}
        className="group block overflow-hidden rounded-card bg-navy-deep text-white"
      >
        <span className="relative block aspect-[2.4] overflow-hidden border-b-2 border-teng lg:aspect-[2.2]">
          {/* eslint-disable-next-line @next/next/no-img-element -- 学习进度关联的课程封面 */}
          <img
            src={courseArt(course)}
            alt=""
            className="size-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-march motion-safe:group-hover:scale-105 motion-safe:group-focus-visible:scale-105"
          />
          <span className="absolute bottom-0 left-0 flex items-center gap-2 bg-teng px-4 py-2 text-sm font-bold text-night">
            <Play aria-hidden="true" className="size-4 fill-current" />
            接着学
          </span>
        </span>
        <span className="block px-4 py-4 [overflow-wrap:anywhere] lg:p-6">
          <span className="block text-xs text-white/80 lg:text-sm">{course.title}</span>
          <span className="title mb-3 mt-1 block text-lg leading-snug lg:text-xl">
            {item.lastLessonTitle}
          </span>
          <CourseMeter done={completedLessons} total={course.lessonCount} dark />
        </span>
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
    queryKey: ['my-homework', 'OPEN', me.id],
    queryFn: ({ signal }) => myTasks(undefined, signal),
  });
  const requests = useQuery({
    queryKey: ['guardian-requests', me.id],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
    enabled: me.isMinor,
  });
  const pending = awaitingMyDecision(requests.data, me.id).filter(
    (r) => r.kind === 'BIND' && isCurrentConsent(r),
  );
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
                ? '正在核对今天的打卡…'
                : checked
                  ? '今天已打卡'
                  : '今天还没打卡'}
          </span>
          <span className="block text-sm text-muted">
            {day.isError
              ? '打开打卡页重试'
              : checked
                ? '看看本团打卡墙和印章册'
                : '学完一节课会自动打卡'}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
      </Link>
      {requests.isError ? (
        <ErrorState error={requests.error} retry={() => void requests.refetch()} />
      ) : (
        pending.length > 0 && (
          <Link className="card-flat mt-3 flex p-4 text-navy" href="/me#guardian">
            有 {pending.length} 个家长绑定请求待你确认
          </Link>
        )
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
                  <span className="mt-0.5 line-clamp-2 text-[0.9375rem] font-semibold [overflow-wrap:anywhere]">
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
    queryKey: ['children', me.id],
    queryFn: () => call(() => api.GET('/api/v1/me/children')),
  });
  const requests = useQuery({
    queryKey: ['guardian-requests', me.id],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
  });
  const list = children.data ?? [];
  const pending = awaitingMyDecision(requests.data, me.id).filter((r) =>
    isCurrentConsent(r),
  ).length;
  return (
    <Section title="孩子">
      {requests.isError ? (
        <ErrorState error={requests.error} retry={() => void requests.refetch()} />
      ) : (
        pending > 0 && (
          <Link href="/children" className="card-flat mb-3 flex items-center gap-3 px-4 py-3">
            <span aria-hidden="true" className="size-2 rounded-full bg-zhu" />
            <span className="flex-1 text-[0.9375rem] font-semibold">{pending} 件事等你同意</span>
            <ChevronRight aria-hidden="true" className="size-5 text-faint" />
          </Link>
        )
      )}
      {children.isError ? (
        <ErrorState error={children.error} retry={() => void children.refetch()} />
      ) : children.isPending ? (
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
                <span className="min-w-0 flex-1 text-[0.9375rem] font-semibold [overflow-wrap:anywhere]">
                  {child.nickname}
                </span>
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
    queryKey: ['submissions', 'manage', 'SUBMITTED', 'count', me.id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/homework-submissions', {
          params: { query: { status: 'SUBMITTED', pageSize: 1 } },
        }),
      ),
  });
  const count = pending.isSuccess ? pending.data.total : undefined;
  return (
    <Section title="教学任务">
      <Link href="/teach" className="card-flat flex items-center gap-3 px-4 py-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-navy font-num text-white">
          {count ?? '—'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9375rem] font-semibold">
            {count
              ? `${count} 份作业等你点评`
              : pending.isPending
                ? '正在核对待办…'
                : '进入教师工作台'}
          </span>
          <span className="block text-sm text-muted">出勤、请假、布置和点评作业</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
      </Link>
      {pending.isError && (
        <button
          type="button"
          className="mt-2 min-h-11 text-sm text-zhu-text underline"
          onClick={() => void pending.refetch()}
        >
          待点评数量读取失败，重新读取
        </button>
      )}
      <TeacherWaiting me={me} />
    </Section>
  );
}

function Recommended({
  member,
  courses,
  loading,
  error,
  retry,
}: {
  member?: boolean;
  courses: ReturnType<typeof useCourses>['data'];
  loading: boolean;
  error?: unknown;
  retry?: () => void;
}) {
  return (
    <section className={member ? 'mt-5 px-4' : 'mt-5 px-4 lg:mt-0'}>
      <div className="flex min-h-12 items-center justify-between gap-3 border-b-2 border-navy lg:pb-2">
        <h2 className="section-flag title text-xl lg:text-2xl">推荐课程</h2>
        <Link
          href="/courses"
          className="group inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-navy hover:text-qing"
        >
          全部课程
          <ArrowRight
            aria-hidden="true"
            className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
          />
        </Link>
      </div>
      {error ? (
        <ErrorState error={error} retry={retry} />
      ) : loading ? (
        <Skeleton rows={2} />
      ) : courses?.length ? (
        <ul className="divide-y divide-line-strong/70 border-b border-line-strong/70">
          {readyCoursesFirst(courses)
            .slice(0, 4)
            .map((course) => (
              <li key={course.id}>
                <CourseTile course={course} layout="row" />
              </li>
            ))}
        </ul>
      ) : (
        <p className="card-flat px-4 py-5 text-sm text-muted">课程正在准备中。</p>
      )}
    </section>
  );
}
