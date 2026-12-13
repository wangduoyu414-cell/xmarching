'use client';
import { PageSkeleton } from '../brand/PageSkeleton';

import { useState } from 'react';
import { AccountPager } from '../account/AccountPager';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ChevronRight } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { formatMoney } from '@/lib/currency';
import { useErrorText } from '../account/errors';
import { MePanel, useCurrentUser } from '../account/MeShell';
import { EmptyState } from '../brand/EmptyState';
import { StatusStamp } from '../brand/StatusStamp';
import { canCancelEntry, ENTRY_STAMP } from './entry-status';
import { useConfirm } from '@xmarching/community-ui';

/** 赛事报名：每条报名是一张票根，状态是印章 */
function EventRegistrations() {
  const errorText = useErrorText();
  const t = useTranslations('registration');
  const format = useFormatter();
  const locale = useLocale();
  const [page, setPage] = useState(1),
    user = useCurrentUser();
  const list = useQuery({
    queryKey: ['my-registrations', user.id, page],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/registrations', { params: { query: { page, pageSize: 50 } } }),
      ),
  });

  return (
    <>
      {list.isLoading ? (
        <PageSkeleton />
      ) : list.isError ? (
        <p role="alert" className="py-6 text-accent">
          {errorText(list.error)}
        </p>
      ) : !list.data || list.data.items.length === 0 ? (
        <EmptyState
          illustration="registrations"
          text={t('myEmpty')}
          action={
            <Link href="/season" className="btn btn-navy">
              {t('browseEvents')}
            </Link>
          }
        />
      ) : (
        <ul className="space-y-4">
          {list.data.items.map((entry) => (
            <li key={entry.no}>
              <Link
                href={`/me/registrations/${entry.no}`}
                className="group grid overflow-hidden card transition-shadow hover:shadow-lift sm:grid-cols-[minmax(0,1fr)_12rem]"
              >
                <span className="min-w-0 p-4">
                  <span className="flex flex-wrap items-center gap-x-3 text-xs text-muted">
                    <span className="font-num text-sm tracking-wider">{entry.no}</span>
                    {format.dateTime(new Date(entry.event.startAt), {
                      dateStyle: 'medium',
                      timeZone: entry.event.timezone,
                    })}
                  </span>
                  <span className="mt-1.5 block truncate font-serif text-lg font-bold text-ink group-hover:text-navy">
                    {entry.event.name}
                  </span>
                  <span className="mt-1 block truncate text-sm text-muted">
                    {[
                      entry.teamName,
                      entry.division?.name,
                      t('members', { count: entry.memberCount }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span className="flex items-center justify-between gap-3 border-t-2 border-dashed border-line px-4 py-3 sm:flex-col sm:justify-center sm:border-l-2 sm:border-t-0">
                  <StatusStamp tone={ENTRY_STAMP[entry.status]}>
                    {t(`status.${entry.status}`)}
                  </StatusStamp>
                  <span className="flex items-center gap-2">
                    <span className="font-num text-lg text-navy">
                      {formatMoney(entry.quote.finalBase, 'CNY', 2, locale)}
                    </span>
                    <ChevronRight className="size-4 text-navy sm:hidden" aria-hidden="true" />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <AccountPager page={page} total={list.data?.total ?? 0} size={50} onChange={setPage} />
    </>
  );
}

/** 培训、研学的活动报名（11 月调整“我的报名”活动页签）：点标题回到活动文章，待审核、待缴费的可以取消 */
function ActivityEnrollments() {
  const confirm = useConfirm();
  const errorText = useErrorText();
  const t = useTranslations('registration');
  const te = useTranslations('enroll');
  const format = useFormatter();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1),
    user = useCurrentUser();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['my-enrollments', user.id, page],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/enrollments', { params: { query: { page, pageSize: 50 } } })),
  });

  const cancel = async (no: string) => {
    if (
      !(await confirm({
        title: te('cancelConfirm'),
        confirmText: te('cancel'),
        cancelText: te('keep'),
        tone: 'danger',
      }))
    )
      return;
    setBusy(no);
    setMessage(null);
    try {
      await call(() =>
        api.POST('/api/v1/enrollments/{no}/cancel', { params: { path: { no } }, body: {} }),
      );
      await queryClient.invalidateQueries({ queryKey: ['my-enrollments'] });
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  if (list.isLoading) return <PageSkeleton />;
  if (list.isError)
    return (
      <p role="alert" className="py-6 text-accent">
        {errorText(list.error)}
      </p>
    );
  if (!list.data || list.data.items.length === 0)
    return (
      <EmptyState
        illustration="registrations"
        text={te('myEmpty')}
        action={
          <Link href="/learning" className="btn btn-navy">
            {te('browse')}
          </Link>
        }
      />
    );
  return (
    <>
      {message && (
        <p role="alert" className="mb-4 text-sm text-accent">
          {message}
        </p>
      )}
      <ul className="space-y-4">
        {list.data.items.map((item) => (
          <li
            key={item.no}
            className="grid overflow-hidden card sm:grid-cols-[minmax(0,1fr)_12rem]"
          >
            <span className="min-w-0 p-4">
              <span className="flex flex-wrap items-center gap-x-3 text-xs text-muted">
                <span className="font-num text-sm tracking-wider">{item.no}</span>
                {item.activity.startAt &&
                  format.dateTime(new Date(item.activity.startAt), {
                    dateStyle: 'medium',
                    timeZone: item.activity.timezone ?? undefined,
                  })}
              </span>
              <Link
                href={`/learning/${item.activity.slug}`}
                className="mt-1.5 block truncate font-serif text-lg font-bold text-ink hover:text-navy"
              >
                {item.activity.title}
              </Link>
              <span className="mt-1 block truncate text-sm text-muted">
                {[item.activity.location, te('people', { count: item.participantCount })]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {item.rejectReason && (
                <span className="mt-1 block text-sm text-accent">{item.rejectReason}</span>
              )}
              {item.refundStatus === 'REFUND_PENDING' && (
                <span className="mt-1 block text-sm text-accent">{te('refundPending')}</span>
              )}
            </span>
            <span className="flex items-center justify-between gap-3 border-t-2 border-dashed border-line px-4 py-3 sm:flex-col sm:justify-center sm:border-l-2 sm:border-t-0">
              <StatusStamp tone={ENTRY_STAMP[item.status]}>
                {t(`status.${item.status}`)}
              </StatusStamp>
              {item.quote.finalBase > 0 && (
                <span className="font-num text-lg text-navy">
                  {formatMoney(item.quote.finalBase, 'CNY', 2, locale)}
                </span>
              )}
              {canCancelEntry(item.status) && (
                <button
                  type="button"
                  disabled={busy === item.no}
                  onClick={() => void cancel(item.no)}
                  className="text-xs text-muted underline underline-offset-4 hover:text-accent disabled:opacity-50"
                >
                  {te('cancel')}
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <AccountPager page={page} total={list.data.total} size={50} onChange={setPage} />
    </>
  );
}

type Tab = 'events' | 'activities';

/** 报名记录（思维导图 #28）：赛事报名和活动报名分两个页签，地址里的 ?tab=activities 直接打开活动页签 */
export function MyRegistrations() {
  const tm = useTranslations('me');
  const te = useTranslations('enroll');
  // 账号页只在浏览器里渲染（MeShell 等登录信息到了才渲染子页面），这里可以直接读地址
  const [tab, setTab] = useState<Tab>(() =>
    new URLSearchParams(window.location.search).get('tab') === 'activities'
      ? 'activities'
      : 'events',
  );
  const choose = (next: Tab) => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === 'activities') url.searchParams.set('tab', 'activities');
    else url.searchParams.delete('tab');
    window.history.replaceState(window.history.state, '', url);
  };
  const tabs: { key: Tab; label: string }[] = [
    { key: 'events', label: te('tabEvents') },
    { key: 'activities', label: te('tabActivities') },
  ];
  return (
    <MePanel title={tm('registrations')}>
      <div role="tablist" className="mb-6 inline-flex rounded-btn bg-card shadow-card">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            onClick={() => choose(item.key)}
            className={clsx(
              'min-h-10 px-4 text-sm transition-colors',
              tab === item.key
                ? 'font-semibold text-navy shadow-[inset_0_-2px_0_var(--color-navy)]'
                : 'text-muted hover:text-navy',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      {tab === 'events' ? <EventRegistrations /> : <ActivityEnrollments />}
    </MePanel>
  );
}
