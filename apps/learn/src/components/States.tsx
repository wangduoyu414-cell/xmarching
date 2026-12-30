'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { disabledFeature, errorText } from '@/lib/client';
import { loginHref, loginReturnPath } from '@/lib/session';

/** 空状态和出错用的日场插画（官网 public/art/empty，同一域名下直接引用） */
const ART = {
  empty: '/editions/2a84f70/art/empty/no-results.webp',
  lost: '/art/empty/not-found.webp',
  paused: '/art/empty/maintenance.webp',
  messages: '/art/empty/no-messages.webp',
  registrations: '/art/empty/no-registration.webp',
  success: '/editions/2a84f70/art/empty/success.webp',
} as const;

export function Illustration({
  name,
  className = 'size-28',
}: {
  name: keyof typeof ART;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 官网的静态图，不走本应用的图片优化
    <img
      src={ART[name]}
      loading="lazy"
      decoding="async"
      alt=""
      aria-hidden="true"
      width={256}
      height={256}
      className={className}
    />
  );
}

export function Empty({
  title,
  body,
  art = 'empty',
  action,
}: {
  title: string;
  body?: ReactNode;
  art?: keyof typeof ART;
  action?: ReactNode;
}) {
  return (
    <div className="academy-empty flex min-w-0 flex-col items-center px-6 py-10 text-center [overflow-wrap:anywhere]">
      <Illustration name={art} />
      <p className="title mt-4 text-lg">{title}</p>
      {body && <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const feature = disabledFeature(error);
  return (
    <Empty
      art="paused"
      title={feature ? '还没开放' : '没能打开'}
      body={<span role="alert">{errorText(error)}</span>}
      action={
        retry &&
        !feature && (
          <button type="button" onClick={retry} className="btn btn-ghost btn-sm">
            再试一次
          </button>
        )
      }
    />
  );
}

/** 需要登录的页面：说明为什么要登录，登录后回到这一页 */
export function LoginCard({
  title = '登录后继续',
  body,
  returnPath,
}: {
  title?: string;
  body?: string;
  returnPath?: string;
}) {
  return (
    <div className="card mx-4 mt-6 px-5 py-6">
      <p className="title text-lg">{title}</p>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        {body ?? '学堂和官网用同一个账号。登录后会回到这里。'}
      </p>
      {returnPath ? (
        <a href={loginHref(returnPath)} className="btn btn-flag mt-5">
          登录
        </a>
      ) : (
        <Suspense
          fallback={<span className="mt-5 block text-sm text-muted">正在准备登录入口…</span>}
        >
          <ContextLoginLink />
        </Suspense>
      )}
    </div>
  );
}

/** Same finite return context as the global header; no arbitrary query forwarding. */
function ContextLoginLink() {
  const path = loginReturnPath(usePathname(), useSearchParams());
  return (
    <a href={loginHref(path)} className="btn btn-flag mt-5">
      登录
    </a>
  );
}

/** 加载中：几行灰条，形状和内容接近，避免跳动 */
export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="加载中" className="space-y-3 px-4 py-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-20 animate-pulse rounded-[4px] bg-surface" />
      ))}
    </div>
  );
}

export function Section({
  title,
  more,
  children,
}: {
  title: string;
  more?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-7 px-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 [overflow-wrap:anywhere] [&>a]:inline-flex [&>a]:min-h-11 [&>a]:items-center">
        <h2 className="title text-[1.0625rem]">{title}</h2>
        {more}
      </div>
      {children}
    </section>
  );
}
