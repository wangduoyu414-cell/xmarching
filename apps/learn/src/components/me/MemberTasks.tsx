'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { ApiError, memberPractice, memberTaskSources } from '@xmarching/api-types';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { api, call, type Me } from '@/lib/client';
import { useFeatures } from '@/lib/features';
import { dueText } from '@/lib/homework';
import { taskLabel } from '@/lib/homework-pages';
import { useImUnread } from '@/lib/im';
import { siteHref, useSiteLocale } from '@/lib/session';

const sources = memberTaskSources(api, call);
const registrationStatus = {
  SUBMITTED: '已提交',
  AWAITING_PAYMENT: '待付款',
  CONFIRMED: '已确认',
  REJECTED: '未通过',
  CANCELLED: '已取消',
  REFUNDED: '已退款',
};
const orderStatus = {
  PENDING_CONFIRM: '待确认',
  AWAITING_PAYMENT: '待付款',
  PENDING_PAYMENT: '待付款',
  PAID: '已付款',
  SHIPPED: '已发货',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  REFUNDED: '已退款',
};
const messageStatus = { PENDING: '待回复', REPLIED: '已回复', CLOSED: '已关闭' };

type Item = { href: string; text: string; title?: string };
type State = Pick<UseQueryResult, 'isPending' | 'isError' | 'error' | 'refetch' | 'isFetching'>;

function TaskRow({
  label,
  state,
  items,
  empty,
  web,
}: {
  label: string;
  state: State;
  items: Item[];
  empty?: string;
  web?: boolean;
}) {
  const denied = state.error instanceof ApiError && [401, 403].includes(state.error.status);
  if (state.error instanceof ApiError && state.error.code === 'FEATURE_DISABLED') return null;
  function itemLink({ href, title, text }: Item) {
    const content = (
      <>
        <span className="min-w-0 flex-1">
          {title && <span className="block truncate font-semibold">{title}</span>}
          <span className="block text-sm text-navy">{text}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-faint" />
      </>
    );
    const className = 'flex min-h-11 items-center gap-2';
    return web ? (
      <a key={href} href={href} className={className}>
        {content}
      </a>
    ) : (
      <Link key={href} href={href} className={className}>
        {content}
      </Link>
    );
  }
  return (
    <li className="min-w-0 px-4 py-2">
      <h3 className="text-xs font-medium text-muted">{label}</h3>
      {state.isError ? (
        <div role="status" className="flex min-h-11 items-center justify-between gap-2 text-sm">
          {denied ? (
            '当前账号无权查看'
          ) : (
            <>
              暂时无法加载
              <button
                type="button"
                className="min-h-11 font-semibold text-navy"
                disabled={state.isFetching}
                onClick={() => void state.refetch()}
              >
                再试一次
              </button>
            </>
          )}
        </div>
      ) : state.isPending ? (
        <p aria-busy className="py-2 text-sm">
          加载中…
        </p>
      ) : items[0] ? (
        <>
          {itemLink(items[0])}
          {items.length > 1 && (
            <details>
              <summary className="xm-disclosure cursor-pointer py-2 text-sm text-navy">
                再看 {items.length - 1} 项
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

export function MemberTasks({ me }: { me: Me }) {
  const flags = useFeatures();
  const learning =
    flags.isSuccess && flags.data.some((row) => row.key === 'learning' && row.available);
  const im = flags.isSuccess && flags.data.some((row) => row.key === 'im' && row.available);
  const chat = useImUnread(im ? me : null);
  const locale = useSiteLocale();
  const site = (path: string) => siteHref('/me/' + path + '?from=learn-me', locale);
  const options = (name: string) => ({
    queryKey: ['member-tasks', me.id, name],
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always' as const,
  });
  const settings = useQuery({
    ...options('site'),
    queryFn: async ({ signal }) => (await call(() => api.GET('/api/v1/site', { signal }))).features,
  });
  const notifications = settings.isSuccess && settings.data.notificationsInbox;
  const messages = settings.isSuccess && settings.data.messages;
  const homework = useQuery({
    ...options('homework'),
    queryFn: sources.homework,
    enabled: learning,
  });
  const registration = useQuery({ ...options('registration'), queryFn: sources.registration });
  const order = useQuery({ ...options('order'), queryFn: sources.order });
  const course = useQuery({
    ...options('learn-order'),
    queryFn: ({ signal }) => sources.learnOrder({ signal, userId: me.id }),
    enabled: learning,
  });
  const message = useQuery({ ...options('message'), queryFn: sources.message, enabled: messages });
  const unread = useQuery({
    ...options('unread'),
    queryFn: sources.unread,
    enabled: notifications,
  });
  const practice = memberPractice(homework.data ?? []);
  const assignment = (id: string) => '/homework/' + encodeURIComponent(id) + '?from=learn-me';

  return (
    <section id="tasks" className="mt-5 scroll-mt-32 px-4">
      <h2 className="title mb-2 text-[1.0625rem]">我的进度</h2>
      <ul className="card-flat grid divide-y divide-line sm:grid-cols-2">
        {!flags.isSuccess && <TaskRow label="学堂" state={flags} items={[]} />}
        {learning && (
          <>
            <TaskRow
              label="待完成练习"
              state={homework}
              empty="暂无待完成练习"
              items={practice.pending.map((h) => ({
                href: assignment(h.id),
                title: h.title,
                text: taskLabel(h.submissionStatus, h.recordingConsent) + ' · ' + dueText(h.dueAt),
              }))}
            />
            {!homework.isError && (
              <TaskRow
                label="教师反馈"
                state={homework}
                empty="暂无可查看的点评"
                items={practice.feedback.map((h) => ({
                  href: assignment(h.id),
                  title: h.title,
                  text: h.submissionStatus === 'RETURNED' ? '查看退回原因' : '查看点评',
                }))}
              />
            )}
          </>
        )}
        <TaskRow
          web
          label="最近一次赛事报名"
          state={registration}
          empty="还没有赛事报名记录"
          items={
            registration.data
              ? [
                  {
                    href: site('registrations/' + encodeURIComponent(registration.data.no)),
                    title: registration.data.title,
                    text: registrationStatus[registration.data.status],
                  },
                ]
              : []
          }
        />
        {!settings.isSuccess && <TaskRow label="站内消息" state={settings} items={[]} />}
        {notifications && (
          <TaskRow
            label="站内通知"
            state={unread}
            items={
              unread.data == null
                ? []
                : [{ href: '/messages?tab=notices&from=learn-me', text: unread.data + ' 条未读' }]
            }
          />
        )}
        {im && (
          <TaskRow
            label="聊天"
            state={chat}
            items={
              chat.data
                ? [{ href: '/messages?from=learn-me', text: chat.data.total + ' 条未读' }]
                : []
            }
          />
        )}
        {messages && (
          <TaskRow
            web
            label="最近一条官网留言"
            state={message}
            empty="还没有留言"
            items={
              message.data
                ? [
                    {
                      href: site('messages/' + encodeURIComponent(message.data.id)),
                      text: messageStatus[message.data.status],
                    },
                  ]
                : []
            }
          />
        )}
        {learning && (
          <TaskRow
            label="最近一笔学堂订单"
            state={course}
            empty="还没有学堂订单"
            items={
              course.data
                ? [
                    {
                      href:
                        '/me/entitlements?from=learn-me&order=' +
                        encodeURIComponent(course.data.id),
                      title: course.data.title,
                      text: orderStatus[course.data.status],
                    },
                  ]
                : []
            }
          />
        )}
        <TaskRow
          web
          label="最近一笔文创订单"
          state={order}
          empty="还没有文创订单"
          items={
            order.data
              ? [
                  {
                    href: site('orders/' + encodeURIComponent(order.data.no)),
                    title: order.data.title,
                    text: orderStatus[order.data.status],
                  },
                ]
              : []
          }
        />
      </ul>
    </section>
  );
}
