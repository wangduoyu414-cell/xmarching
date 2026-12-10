'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { GuardianInvite } from '@/components/me/GuardianInvite';
import { LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey, type Persona } from '@/lib/client';
import { PERSONA_LABEL, primaryPersona, useMyLearning, usePersonas } from '@/lib/learn';
import {
  canSeeAdminEntry,
  siteHref,
  useAdminHref,
  useLogout,
  useMe,
  useSiteLocale,
} from '@/lib/session';
import { canManage, useScopes, workScopes } from '@/lib/teach';

/**
 * 我的（09 §4.8）：身份切换、我的学习，以及回官网的账号、订单与报名。
 * 隐私设置、履历、成长档案、印章册随各自模块接入。
 */
export function MeView() {
  const { me, loading } = useMe();
  const personas = usePersonas(me);
  const learning = useMyLearning(me);
  const scopes = useScopes(me);
  const myOrgs = useQuery({
    queryKey: ['my-orgs'],
    queryFn: () => call(() => api.GET('/api/v1/me/org-memberships')),
    enabled: Boolean(me),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const queryClient = useQueryClient();
  const doLogout = useLogout();
  const adminUrl = useAdminHref();
  const siteLocale = useSiteLocale();
  const showAdmin = canSeeAdminEntry(me);
  const primary = primaryPersona(personas.data);
  const hasTeach =
    workScopes(scopes.data ?? []).length > 0 ||
    (primary && ['TEACHER', 'COACH', 'EXPERT', 'JUDGE'].includes(primary.persona));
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
  if (!me)
    return (
      <main>
        <AppBar title="我的" />
        <LoginCard />
      </main>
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
            <span className="title text-2xl text-navy">{[...me.nickname][0]}</span>
          )}
        </span>
        <span className="min-w-0">
          <span className="title block truncate text-xl">{me.nickname}</span>
          {primary && (
            <span className="mt-1 inline-block text-sm text-muted">
              主身份：{PERSONA_LABEL[primary.persona]}
            </span>
          )}
        </span>
      </section>

      <section className="mt-5 px-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="title text-[1.0625rem]">身份</h2>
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

      {(me.isMinor || primary?.persona === 'STUDENT') && <GuardianInvite userId={me.id} />}

      {(hasTeach || hasManage || hasOrg) && (
        <section className="mt-6 px-4 lg:hidden">
          <h2 className="title mb-2 text-[1.0625rem]">工作台入口</h2>
          <ul className="card-flat divide-y divide-line">
            {[
              hasTeach ? (['教师工作台', '/teach'] as [string, string]) : null,
              hasManage ? (['学校与乐团管理', '/manage'] as [string, string]) : null,
              hasOrg ? (['机构中心', '/org'] as [string, string]) : null,
            ]
              .filter((x): x is [string, string] => x !== null)
              .map(([label, href]) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="flex min-h-12 items-center justify-between px-4 text-[0.9375rem]"
                  >
                    {label}
                    <ChevronRight aria-hidden="true" className="size-5 text-faint" />
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      )}

      <section className="mt-6 px-4">
        <h2 className="title mb-2 text-[1.0625rem]">我的学习</h2>
        {learning.data?.length ? (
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

      <section className="mt-6 px-4">
        <h2 className="title mb-2 text-[1.0625rem]">履历与档案</h2>
        <ul className="card-flat divide-y divide-line">
          {[
            ['我的履历', '/me/resume'],
            ['参演卡', '/me/participation-cards'],
            ['署名确认', '/me/credits'],
            ['认领', '/claim'],
            ['认证与学时', '/me/certs'],
            ['毕业与校友', '/me/alumni'],
            ['年度回顾', '/me/annual-review'],
          ].map(([label, href]) => (
            <li key={href}>
              <Link
                href={href}
                className="flex min-h-12 items-center justify-between px-4 text-[0.9375rem]"
              >
                {label}
                <ChevronRight aria-hidden="true" className="size-5 text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-6 px-4">
        <h2 className="title mb-2 text-[1.0625rem]">伴学与共练</h2>
        <ul className="card-flat divide-y divide-line">
          {[
            ['AI 伴学助手', '/companion'],
            ['真人接力答疑', '/me/companion-handoffs'],
            ['学习营与挑战', '/camps'],
            ['直播课表', '/live'],
          ].map(([label, href]) => (
            <li key={href}>
              <Link
                href={href}
                className="flex min-h-12 items-center justify-between px-4 text-[0.9375rem]"
              >
                {label}
                <ChevronRight aria-hidden="true" className="size-5 text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {!me.isMinor && (
        <section className="mt-6 px-4">
          <h2 className="title mb-2 text-[1.0625rem]">对接与市场</h2>
          <ul className="card-flat divide-y divide-line">
            {[
              ['机会与投递', '/opportunities?tab=applied'],
              ['需求单', '/requests'],
              ['我的机构', '/org'],
              ['作品市场', '/market'],
              ['创作中心', '/studio'],
            ].map(([label, href]) => (
              <li key={href}>
                <Link
                  href={href}
                  className="flex min-h-12 items-center justify-between px-4 text-[0.9375rem]"
                >
                  {label}
                  <ChevronRight aria-hidden="true" className="size-5 text-faint" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6 px-4">
        <h2 className="title mb-2 text-[1.0625rem]">学堂设置</h2>
        <ul className="card-flat divide-y divide-line">
          {[
            ['开通与兑换码', '/me/entitlements'],
            ['打卡与印章册', '/checkin'],
            ['隐私设置', '/me/privacy'],
            ['审核与申诉', '/me/moderation'],
          ].map(([label, href]) => (
            <li key={href}>
              <Link
                href={href}
                className="flex min-h-12 items-center justify-between px-4 text-[0.9375rem]"
              >
                {label}
                <ChevronRight aria-hidden="true" className="size-5 text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-6 px-4">
        <h2 className="title mb-2 text-[1.0625rem]">账号与官网</h2>
        <ul className="card-flat divide-y divide-line">
          {[
            ['资料与头像', siteHref('/me/profile', siteLocale)],
            ['报名记录', siteHref('/me/registrations', siteLocale)],
            ['订单', siteHref('/me/orders', siteLocale)],
            ['会员', siteHref('/me/membership', siteLocale)],
            ['账号与安全', siteHref('/me/security', siteLocale)],
            ...(showAdmin ? ([['管理后台', adminUrl]] as const) : []),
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
    </main>
  );
}
