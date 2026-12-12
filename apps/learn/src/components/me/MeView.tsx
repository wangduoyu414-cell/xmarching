'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { memberDisplayName } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { GuardianInvite } from '@/components/me/GuardianInvite';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { MemberTasks } from './MemberTasks';
import { api, call, errorText, idempotencyKey, type Persona } from '@/lib/client';
import { isAvailable, useFeatures } from '@/lib/features';
import { PERSONA_LABEL, primaryPersona, useMyLearning, usePersonas } from '@/lib/learn';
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
import { canManage, useScopes, workScopes } from '@/lib/teach';

/** “我的”里各入口对应的平台功能开关（E2-F）：没开放或外部服务没接通时隐藏入口；没列到的保持原样 */
const FEATURE_BY_ME_KEY: Partial<Record<MeLinkKey, string>> = {
  companion: 'companion',
  live: 'live',
  opportunities: 'matching',
  requests: 'matching',
  org: 'organizations',
  market: 'market',
  studio: 'market',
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
  const scopes = useScopes(me);
  const myOrgs = useQuery({
    queryKey: ['my-orgs', me?.id],
    queryFn: () => call(() => api.GET('/api/v1/me/org-memberships')),
    enabled: Boolean(me),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const queryClient = useQueryClient();
  // 功能没开放或外部服务没接通时隐藏对应入口（E2-F）；没返回先当作可用
  const linksFor = (keys: readonly MeLinkKey[]): MeLink[] =>
    keys
      .filter((k) => {
        const feature = FEATURE_BY_ME_KEY[k];
        return !feature || isAvailable(features.data, feature);
      })
      .map((k) => ME_LINKS[k]);
  const doLogout = useLogout();
  const siteLocale = useSiteLocale();
  const primary = primaryPersona(personas.data);
  const teachFirst = isTeaching(primary?.persona);
  const hasTeach = workScopes(scopes.data ?? []).length > 0 || teachFirst;
  const hasManage = canManage(scopes.data ?? []);
  const hasOrg = (myOrgs.data?.length ?? 0) > 0 || primary?.persona === 'ORG_MEMBER';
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
        <h2 className={inside ? 'text-sm font-semibold text-muted' : 'title text-[1.0625rem]'}>
          身份
        </h2>
        <Link href="/start" className="text-sm font-semibold text-navy">
          添加身份
        </Link>
      </div>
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
                    disabled={current || switchTo.isPending}
                    onClick={() => switchTo.mutate(persona)}
                    className={clsx(
                      'h-10 rounded-[3px] px-3.5 text-sm font-semibold',
                      current
                        ? 'bg-navy text-white shadow-[inset_0_-2px_0_var(--color-teng)]'
                        : 'bg-white text-navy shadow-[inset_0_0_0_1px_var(--color-line-strong)]',
                    )}
                  >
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
      <p className="mt-2 text-xs text-faint">点一下切换主身份，首页和底栏随之变化。</p>
      {switchTo.isError && <p className="mt-2 text-sm text-zhu">{errorText(switchTo.error)}</p>}
    </section>
  );

  const guardian = me.isMinor && isAvailable(features.data, 'schools') && (
    <GuardianInvite userId={me.id} />
  );

  const workbenchLinks = [
    !me.isMinor && isAvailable(features.data, 'schools')
      ? { label: '孩子与监护授权', href: '/children' }
      : null,
    hasTeach ? { label: '教师工作台', href: '/teach' } : null,
    hasManage ? { label: '学校与乐团管理', href: '/manage' } : null,
    hasOrg && isAvailable(features.data, 'organizations')
      ? { label: '机构中心', href: '/org' }
      : null,
  ].filter((x): x is MeLink => x !== null);
  const workbench = workbenchLinks.length > 0 && (
    <section className="mt-6 px-4">
      <h2 className="title mb-2 text-[1.0625rem]">工作台入口</h2>
      <LinkList links={workbenchLinks} />
    </section>
  );

  const learningSection = learningOn && (
    <section className="mt-6 px-4">
      <h2 className="title mb-2 text-[1.0625rem]">我的学习</h2>
      {learning.isPending ? (
        <Skeleton rows={1} />
      ) : learning.isError ? (
        <ErrorState error={learning.error} retry={() => void learning.refetch()} />
      ) : learning.data?.length ? (
        <ul className="card-flat divide-y divide-line">
          {learning.data.map((item) => (
            <li key={item.course.id}>
              <Link
                href={`/courses/${item.course.slug}`}
                className="flex items-center gap-3 px-4 py-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{item.course.title}</span>
                  <span className="block text-xs text-faint">
                    学完 {item.completedLessons}/{item.course.lessonCount} 课时 · 上次看到“
                    {item.lastLessonTitle}”
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 text-faint" />
              </Link>
            </li>
          ))}
        </ul>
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
      <h2 className="title mb-2 text-[1.0625rem]">账号与官网</h2>
      <ul className="card-flat divide-y divide-line">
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
              className="flex min-h-12 items-center justify-between px-4 text-[0.9375rem]"
            >
              {label}
              <ChevronRight aria-hidden="true" className="size-5 text-faint" />
            </a>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
        className="mt-6 h-12 w-full rounded-[3px] bg-white text-[0.9375rem] font-semibold text-zhu shadow-[inset_0_0_0_1px_var(--color-line)]"
      >
        退出登录
      </button>
    </section>
  );

  return (
    <main>
      <AppBar title="我的" />
      <section className="flex items-center gap-4 bg-white px-4 py-5">
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-surface ring-2 ring-navy ring-offset-2 ring-offset-white">
          {me.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element -- 头像来自 CDN
            <img src={me.avatar.url} alt="" className="size-full object-cover" />
          ) : (
            <span className="title text-2xl text-navy">{[...displayName][0]}</span>
          )}
        </span>
        <span className="min-w-0">
          <span className="title block truncate text-xl">{displayName}</span>
          {primary && (
            <span className="mt-1 inline-block text-sm text-muted">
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
            <h2 className="title mb-2 text-[1.0625rem]">常用</h2>
            <LinkList links={linksFor(MINOR_COMMON)} />
          </section>
          {guardian}
          {tasks}
          <details className="group mt-6 px-4">
            <summary className="card-flat flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">更多成长档案</span>
                <span className="mt-0.5 block text-xs text-faint">
                  履历、认证与学时、伴学、身份和其他设置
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
          {identity(false)}
          {guardian}
          {!teachFirst && workbench}
          {learningSection}
          {ME_GROUPS.map((g) => {
            const links = linksFor(g.keys);
            if (!links.length) return null;
            return (
              <section key={g.title} className="mt-6 px-4">
                <h2 className="title mb-2 text-[1.0625rem]">{g.title}</h2>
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

function LinkList({ links }: { links: MeLink[] }) {
  return (
    <ul className="card-flat divide-y divide-line">
      {links.map((link) => (
        <li key={link.href}>
          <Link
            href={link.href}
            className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 text-[0.9375rem]"
          >
            <span className="min-w-0">
              <span className="block">{link.label}</span>
              {link.hint && <span className="mt-0.5 block text-xs text-faint">{link.hint}</span>}
            </span>
            <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
