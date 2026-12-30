'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { ApiError, memberPractice, memberTaskSources } from '@xmarching/api-types';
import { ChevronRight } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { api, call } from '@/lib/client';
import { useSite } from '../providers/AppProviders';
import { AccountLink } from './AccountLink';
import { MePanel } from './MeShell';

const sources = memberTaskSources(api, call);
type Item = { href: string; text: string; title?: string };
type State = Pick<UseQueryResult, 'isPending' | 'isError' | 'error' | 'refetch' | 'isFetching'>;

function TaskRow({
  label,
  state,
  items,
  empty,
}: {
  label: string;
  state: State;
  items: Item[];
  empty?: string;
}) {
  const t = useTranslations();
  const denied = state.error instanceof ApiError && [401, 403].includes(state.error.status);
  if (state.error instanceof ApiError && state.error.code === 'FEATURE_DISABLED') return null;
  const itemLink = ({ href, text, title }: Item) => {
    const content = (
      <>
        <span className="min-w-0 flex-1">
          {title && <span className="block truncate font-semibold">{title}</span>}
          <span className="block break-words text-sm text-navy">{text}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-brass-dark" />
      </>
    );
    const className = 'flex min-h-11 items-center gap-2 hover:underline';
    return (
      <AccountLink key={href} href={href} className={className}>
        {content}
      </AccountLink>
    );
  };
  return (
    <li className="min-w-0 border-b border-line py-2">
      <h3 className="text-sm font-medium text-muted">{label}</h3>
      {state.isError ? (
        <div role="status" className="flex min-h-11 items-center justify-between gap-2 text-sm">
          {denied ? (
            t('errors.FORBIDDEN')
          ) : (
            <>
              {t('tasks.failed')}
              <button
                type="button"
                className="min-h-11 text-navy underline"
                disabled={state.isFetching}
                onClick={() => void state.refetch()}
              >
                {t('pages.retry')}
              </button>
            </>
          )}
        </div>
      ) : state.isPending ? (
        <p aria-busy className="py-2 text-sm">
          {t('me.loading')}
        </p>
      ) : items[0] ? (
        <>
          {itemLink(items[0])}
          {items.length > 1 && (
            <details>
              <summary className="xm-disclosure cursor-pointer py-2 text-sm text-navy">
                {t('tasks.more', { count: items.length - 1 })}
              </summary>
              {items.slice(1).map(itemLink)}
            </details>
          )}
        </>
      ) : (
        <p className="py-2 text-sm text-muted">{empty}</p>
      )}
    </li>
  );
}

export function MemberTasks({ userId }: { userId: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const { features } = useSite();
  const options = (name: string) => ({
    queryKey: ['member-tasks', userId, locale, name],
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always' as const,
  });
  const flags = useQuery({
    ...options('features'),
    queryFn: ({ signal }) => call(() => api.GET('/api/v1/features', { signal })),
  });
  const learning =
    flags.isSuccess && flags.data.some((row) => row.key === 'learning' && row.available);
  const homework = useQuery({
    ...options('homework'),
    queryFn: sources.homework,
    enabled: learning,
  });
  const registration = useQuery({ ...options('registration'), queryFn: sources.registration });
  const order = useQuery({ ...options('order'), queryFn: sources.order });
  const course = useQuery({
    ...options('learn-order'),
    queryFn: ({ signal }) => sources.learnOrder({ signal, userId }),
    enabled: learning,
  });
  const message = useQuery({
    ...options('message'),
    queryFn: sources.message,
    enabled: features.messages,
  });
  const unread = useQuery({
    ...options('unread'),
    queryFn: sources.unread,
    enabled: features.notificationsInbox,
  });
  const practice = memberPractice(homework.data ?? []);
  const assignment = (id: string) => '/learn/homework/' + encodeURIComponent(id) + '?from=web-me';

  return (
    <div id="tasks" className="scroll-mt-24">
      <MePanel title={t('tasks.title')}>
        <ul className="-my-2 grid items-start gap-x-6 sm:grid-cols-2">
          <TaskRow
            label={t('tasks.registration')}
            state={registration}
            empty={t('registration.myEmpty')}
            items={
              registration.data
                ? [
                    {
                      href:
                        '/me/registrations/' +
                        encodeURIComponent(registration.data.no) +
                        '?from=web-me',
                      title: registration.data.title,
                      text: t(`registration.status.${registration.data.status}`),
                    },
                  ]
                : []
            }
          />
          {features.notificationsInbox && (
            <TaskRow
              label={t('me.notifications')}
              state={unread}
              items={
                unread.data == null
                  ? []
                  : [
                      {
                        href: '/me/notifications?from=web-me',
                        text: t('tasks.unread', { count: unread.data }),
                      },
                    ]
              }
            />
          )}
          {!flags.isSuccess && <TaskRow label={t('tasks.learning')} state={flags} items={[]} />}
          {learning && (
            <>
              <TaskRow
                label={t('tasks.practice')}
                state={homework}
                empty={t('tasks.noPractice')}
                items={practice.pending.map((h) => ({
                  href: assignment(h.id),
                  title: h.title,
                  text: t('tasks.due', {
                    date: format.dateTime(new Date(h.dueAt), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                  }),
                }))}
              />
              {!homework.isError && (
                <TaskRow
                  label={t('tasks.feedback')}
                  state={homework}
                  empty={t('tasks.noFeedback')}
                  items={practice.feedback.map((h) => ({
                    href: assignment(h.id),
                    title: h.title,
                    text:
                      h.submissionStatus === 'RETURNED' ? t('tasks.returned') : t('tasks.graded'),
                  }))}
                />
              )}
            </>
          )}
          <TaskRow
            label={t('tasks.order')}
            state={order}
            empty={t('orders.empty')}
            items={
              order.data
                ? [
                    {
                      href: '/me/orders/' + encodeURIComponent(order.data.no) + '?from=web-me',
                      title: order.data.title,
                      text: t(`orders.status.${order.data.status}`),
                    },
                  ]
                : []
            }
          />
          {learning && (
            <TaskRow
              label={t('tasks.learnOrder')}
              state={course}
              empty={t('orders.empty')}
              items={
                course.data
                  ? [
                      {
                        href:
                          '/learn/me/entitlements?from=web-me&order=' +
                          encodeURIComponent(course.data.id),
                        title: course.data.title,
                        text: t(
                          `orders.status.${course.data.status === 'PENDING_PAYMENT' ? 'AWAITING_PAYMENT' : course.data.status}`,
                        ),
                      },
                    ]
                  : []
              }
            />
          )}
          {features.messages && (
            <TaskRow
              label={t('tasks.message')}
              state={message}
              empty={t('userMessages.empty')}
              items={
                message.data
                  ? [
                      {
                        href:
                          '/me/messages/' + encodeURIComponent(message.data.id) + '?from=web-me',
                        text: t(`userMessages.${message.data.status}`),
                      },
                    ]
                  : []
              }
            />
          )}
        </ul>
      </MePanel>
    </div>
  );
}
