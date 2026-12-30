'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { memberDisplayName } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { ArrowUpRight, Check, ChevronRight, PlayCircle, Plus } from 'lucide-react';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { CourseMeter } from '@/components/CourseTile';
import { FieldDiagram } from '@/components/FieldDiagram';
import { GuardianInvite } from '@/components/me/GuardianInvite';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { MemberTasks } from './MemberTasks';
import { api, call, errorText, idempotencyKey, type MyCourse, type Persona } from '@/lib/client';
import { clock } from '@/lib/homework';
import { isAvailable, useFeatures } from '@/lib/features';
import { courseArt, PERSONA_LABEL, primaryPersona, useMyLearning, usePersonas } from '@/lib/learn';
import {
  ME_GROUPS,
  ME_LINKS,
  type MeLink,
  type MeLinkKey,
  MINOR_COMMON,
  minorMoreGroups,
} from '@/lib/me-menu';
import { isTeaching } from '@/lib/persona-groups';
import { siteHref, useLogout, useMe, useSiteLocale } from '@/lib/session';
import { useProfessionalAccess } from '@/lib/academy-navigation';
import { useIntake, IntakeNotice } from '@/components/IntakeNotice';

/** “我的”里各入口对应的平台功能开关（E2-F）：没开放或外部服务没接通时隐藏入口；没列到的保持原样 */
const FEATURE_BY_ME_KEY: Partial<Record<MeLinkKey, string>> = {
  resume: 'graph',
  credits: 'graph',
  checkin: 'learning',
  annual: 'yearbook',
  participation: 'season',
  companion: 'companion',
  live: 'live',
  opportunities: 'matching',
  requests: 'matching',
  market: 'market',
  entitlements: 'learning',
};

/**
 * 我的（09 §4.8）：身份切换、我的学习，以及回官网的账号、订单与报名。
 * 未成年人首屏只放 5 项，其余收进默认折叠的“更多成长档案”（B3）；
 * 教学组把工作台入口放第一，其他身份保持原来的顺序。
 */
export function MeView() {
  const { me, loading, error } = useMe();
  const personas = usePersonas(me);
  const features = useFeatures();
  const learningOn = features.isSuccess && isAvailable(features.data, 'learning');
  const learning = useMyLearning(learningOn ? me : null);
  const access = useProfessionalAccess(me);
  const intake = useIntake({ kind: 'write' });
  const queryClient = useQueryClient();
  // 功能没开放或外部服务没接通时隐藏对应入口（E2-F）；没返回先当作可用
  const linksFor = (keys: readonly MeLinkKey[]): MeLink[] =>
    keys
      .filter((k) => {
        // 机构与创作入口按实际资格在「专业工具」中列出。
        if (k === 'studio' || k === 'org') return false;
        const feature = FEATURE_BY_ME_KEY[k];
        return !feature || isAvailable(features.data, feature);
      })
      .map((k) => ME_LINKS[k]);
  const doLogout = useLogout();
  const siteLocale = useSiteLocale();
  const primary = primaryPersona(personas.data);
  const teachFirst = access.teach && isTeaching(primary?.persona);
  const switchTo = useMutation({
    mutationFn: (persona: Persona) =>
      call(() =>
        api.PATCH('/api/v1/me/personas/{id}', {
          params: { path: { id: persona.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { primary: true, version: persona.version },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['personas'] });
      void queryClient.invalidateQueries({ queryKey: ['tabs'] });
    },
  });
  const logout = useMutation({
    mutationFn: () => doLogout(),
  });

  if (loading) return <Skeleton rows={4} />;
  if (error)
    return (
      <ErrorState
        error={error}
        retry={() => void queryClient.invalidateQueries({ queryKey: ['me'] })}
      />
    );
  if (!me)
    return (
      <main>
        <AppBar title="我的" />
        <LoginCard />
      </main>
    );

  const displayName = memberDisplayName(me) ?? '我的账号';
  const tasks = me.status === 'ACTIVE' && !me.pendingConsents.length && <MemberTasks me={me} />;
  const identity = (inside: boolean) => (
    <section className={inside ? 'mt-5' : 'mt-5 px-4'}>
      <div className="mb-2 flex items-center justify-between">
        <h2 className={inside ? 'text-sm font-semibold text-muted' : 'title text-lg'}>身份</h2>
        {!intake.block && (
          <Link
            href="/start"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-navy hover:text-qing"
          >
            <Plus className="size-4" aria-hidden="true" />
            添加身份
          </Link>
        )}
      </div>
      <IntakeNotice state={intake} />
      {personas.isPending ? (
        <Skeleton rows={1} />
      ) : (
        <ul className="flex flex-wrap gap-2">
          {personas.data
            ?.filter((p) => p.status !== 'REVOKED')
            .map((persona) => {
              const current = persona.id === primary?.id;
              return (
                <li key={persona.id}>
                  <button
                    type="button"
                    aria-pressed={current}
                    disabled={!!intake.block || current || switchTo.isPending}
                    onClick={() => switchTo.mutate(persona)}
                    className={clsx(
                      'inline-flex min-h-11 items-center gap-1.5 rounded-btn px-3.5 text-sm font-semibold transition-colors',
                      current
                        ? 'bg-navy text-white shadow-[inset_0_-2px_0_var(--color-teng)]'
                        : 'bg-white text-navy shadow-[inset_0_0_0_1px_var(--color-line-strong)] hover:bg-surface',
                    )}
                  >
                    {current && <Check className="size-4 text-teng" aria-hidden="true" />}
                    {PERSONA_LABEL[persona.persona]}
                    {persona.status === 'VERIFIED' && (
                      <span className="ml-1 text-xs opacity-80">已认证</span>
                    )}
                  </button>
                </li>
              );
            })}
        </ul>
      )}
      <p className="mt-2 text-xs text-faint">
        切换主身份会调整首页和底栏。学习记录和管理权限不变。
      </p>
      {switchTo.isError && <p className="mt-2 text-sm text-zhu">{errorText(switchTo.error)}</p>}
    </section>
  );

  const guardian = me.isMinor && isAvailable(features.data, 'schools') && (
    <GuardianInvite userId={me.id} />
  );

  const workbenchLinks = [
    access.teach ? { label: '教师工作台', href: '/teach' } : null,
    access.manage ? { label: '学校与乐团管理', href: '/manage' } : null,
    access.org ? { label: '机构中心', href: '/org' } : null,
    access.studio ? ME_LINKS.studio : null,
  ].filter((x): x is MeLink => x !== null);
  const workbench = workbenchLinks.length > 0 && (
    <section className="mt-6 px-4">
      <h2 className="section-flag title mb-3 text-lg">专业工具</h2>
      <LinkList links={workbenchLinks} />
    </section>
  );

  const learningSection = learningOn && (
    <section id="learning" className="mt-6 scroll-mt-32 px-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="section-flag title text-lg">我的学习</h2>
        {!me.isMinor && isAvailable(features.data, 'graph') && (
          <Link
            href={ME_LINKS.resume.href}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-navy"
          >
            成长时间线
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        )}
      </div>
      {learning.isPending ? (
        <Skeleton rows={1} />
      ) : learning.isError ? (
        <ErrorState error={learning.error} retry={() => void learning.refetch()} />
      ) : learning.data?.length ? (
        <div className="border-y border-line-strong">
          <CourseProgress items={learning.data.slice(0, 3)} />
          {learning.data.length > 3 && (
            <details className="border-t border-line">
              <summary className="xm-disclosure cursor-pointer px-4 py-3 text-sm font-semibold text-navy">
                其他 {learning.data.length - 3} 门课程
              </summary>
              <CourseProgress items={learning.data.slice(3)} />
            </details>
          )}
        </div>
      ) : (
        <p className="card-flat px-4 py-4 text-sm text-muted">
          还没有学习记录。
          <Link href="/courses" className="font-semibold text-navy underline underline-offset-4">
            去看看课程
          </Link>
        </p>
      )}
    </section>
  );

  const account = (
    <section className="mt-6 px-4">
      <h2 className="title mb-2 text-lg">账号与官网</h2>
      <ul className="divide-y divide-line border-y border-line-strong">
        {[
          ['资料与头像', siteHref('/me/profile', siteLocale)],
          ['报名记录', siteHref('/me/registrations', siteLocale)],
          ['订单', siteHref('/me/orders', siteLocale)],
          ['会员', siteHref('/me/membership', siteLocale)],
          ['账号与安全', siteHref('/me/security', siteLocale)],
        ].map(([label, href]) => (
          <li key={href}>
            <a
              href={href}
              className="flex min-h-12 items-center justify-between px-2 text-[0.9375rem] transition-colors hover:bg-white focus-visible:bg-white"
            >
              {label}
              <ArrowUpRight aria-hidden="true" className="size-4 text-faint" />
            </a>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
        className="mt-6 h-12 w-full rounded-btn bg-white text-[0.9375rem] font-semibold text-zhu shadow-card transition-colors hover:bg-zhu-soft"
      >
        退出登录
      </button>
    </section>
  );

  return (
    <main className="pb-10">
      <AppBar title="我的" />
      <section className="relative isolate flex items-center gap-4 overflow-hidden border-b-[3px] border-teng bg-navy-deep px-5 py-6 text-white lg:mx-4 lg:mt-6 lg:gap-6 lg:px-8 lg:py-8">
        <FieldDiagram className="pointer-events-none absolute -right-10 -z-10 w-48 opacity-35 lg:right-0 lg:w-72 lg:opacity-75" />
        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-paper ring-2 ring-teng ring-offset-2 ring-offset-navy-deep lg:size-16">
          {me.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element -- 头像来自 CDN
            <img src={me.avatar.url} alt="" className="size-full object-cover" />
          ) : (
            <span className="title text-2xl text-navy">{[...displayName][0]}</span>
          )}
        </span>
        <span className="min-w-0 lg:max-w-[55%]">
          <span className="title block truncate text-xl lg:text-2xl">{displayName}</span>
          {primary && (
            <span className="mt-1 inline-block text-sm text-white/80">
              主身份：{PERSONA_LABEL[primary.persona]}
            </span>
          )}
        </span>
      </section>

      {me.isMinor ? (
        <>
          {workbench}
          {learningSection}
          <section className="mt-6 px-4">
            <h2 className="title mb-2 text-lg">常用</h2>
            <LinkList links={linksFor(MINOR_COMMON)} />
          </section>
          {guardian}
          {tasks}
          <details className="group mt-6 px-4">
            <summary className="card-flat flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">更多成长档案</span>
                <span className="mt-0.5 block text-xs text-faint">
                  {isAvailable(features.data, 'graph') && '成长时间线、'}
                  认证与学时、伴学、身份和其他设置
                </span>
              </span>
              <ChevronRight
                aria-hidden="true"
                className="size-5 shrink-0 text-faint transition-transform group-open:rotate-90"
              />
            </summary>
            {minorMoreGroups().map((g) => {
              const links = linksFor(g.keys);
              if (!links.length) return null;
              return (
                <div key={g.title} className="mt-5">
                  <h3 className="mb-2 text-sm font-semibold text-muted">{g.title}</h3>
                  <LinkList links={links} />
                </div>
              );
            })}
            {identity(true)}
          </details>
        </>
      ) : (
        <>
          {teachFirst && workbench}
          {tasks}
          {learningSection}
          {isAvailable(features.data, 'schools') && (
            <section className="mt-6 px-4">
              <h2 className="title mb-2 text-lg">家庭</h2>
              <LinkList links={[{ label: '孩子与监护授权', href: '/children' }]} />
            </section>
          )}
          {identity(false)}
          {guardian}
          {!teachFirst && workbench}
          {ME_GROUPS.map((g) => {
            const links = linksFor(g.keys);
            if (!links.length) return null;
            return (
              <section key={g.title} className="mt-6 px-4">
                <h2 className="title mb-2 text-lg">{g.title}</h2>
                <LinkList links={links} />
              </section>
            );
          })}
        </>
      )}

      {account}
    </main>
  );
}

function CourseProgress({ items }: { items: MyCourse[] }) {
  return (
    <ul className="divide-y divide-line [overflow-wrap:anywhere]">
      {items.map(({ course, completedLessons, lastLessonId, lastLessonTitle, lastPositionSec }) => {
        const total = course.lessonCount;
        const complete = total > 0 && completedLessons >= total;
        return (
          <li key={course.id} className="py-3">
            <Link
              href={`/courses/${course.slug}`}
              className="group flex min-h-11 items-center gap-3 font-semibold hover:text-qing"
            >
              <span className="aspect-[4/3] w-[26%] max-w-28 shrink-0 overflow-hidden rounded-btn bg-surface">
                {/* eslint-disable-next-line @next/next/no-img-element -- 课程封面来自 CDN */}
                <img
                  src={courseArt(course)}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="mb-1.5 block leading-snug">{course.title}</span>
                {total > 0 ? (
                  <CourseMeter done={completedLessons} total={total} />
                ) : (
                  <span className="text-xs font-normal text-faint">课时准备中</span>
                )}
              </span>
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
            </Link>
            {total > 0 && lastLessonId && (
              <Link
                href={`/lessons/${encodeURIComponent(lastLessonId)}?course=${encodeURIComponent(course.slug)}`}
                className="mt-2 flex min-h-11 items-center gap-2 rounded-btn bg-white px-2 py-2 text-sm text-navy transition-colors hover:bg-surface"
              >
                <PlayCircle aria-hidden="true" className="size-4 shrink-0 text-lv-deep" />
                <span className="shrink-0 font-semibold">{complete ? '回看' : '继续'}</span>
                <span className="min-w-0 flex-1">{lastLessonTitle || '上次的课时'}</span>
                {lastPositionSec > 0 && (
                  <span className="shrink-0 font-num">{clock(lastPositionSec * 1000)}</span>
                )}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function LinkList({ links }: { links: MeLink[] }) {
  return (
    <ul className="divide-y divide-line border-y border-line-strong">
      {links.map((link) => (
        <li key={link.href}>
          <Link
            href={link.href}
            className="group flex min-h-12 items-center justify-between gap-3 px-2 py-2.5 text-[0.9375rem] transition-colors hover:bg-white focus-visible:bg-white"
          >
            <span className="min-w-0">
              <span className="block">{link.label}</span>
              {link.hint && <span className="mt-0.5 block text-xs text-faint">{link.hint}</span>}
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-faint motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
