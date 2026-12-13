import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/zh-CN.json';
import { EventRegistrationProgress } from './EventRegistrationProgress';

const user = vi.hoisted(() => ({ id: '' }));
vi.mock('@/lib/session', () => ({ useMe: () => ({ me: user.id ? user : null }) }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
const key = ['my-registrations', 'owner', 'event', 'one', 'zh-CN', 1];
function setup() {
  const client = new QueryClient();
  client.setQueryData(key, {
    total: 2,
    items: [
      { no: 'one-1', status: 'AWAITING_PAYMENT', teamName: 'A' },
      { no: 'one-2', status: 'CONFIRMED', teamName: 'B' },
    ],
  });
  function render(id: string, eventId = 'one') {
    user.id = id;
    return renderToStaticMarkup(
      <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
        <QueryClientProvider client={client}>
          <EventRegistrationProgress eventId={eventId} />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
  }
  return { client, render };
}

describe('赛事详情只展示本人的本场报名', () => {
  it('游客、另一账号、另一赛事和无记录时均不显示旧数据或额外提示', () => {
    const { render, client } = setup();
    expect(render('')).toBe('');
    expect(render('other')).toBe('');
    expect(render('owner', 'two')).toBe('');
    client.setQueryData(key, { total: 0, items: [] });
    expect(render('owner')).toBe('');
  });
  it('每个报名号都有当前状态和独立详情入口', () => {
    const html = setup().render('owner');
    expect(html).toContain('我的报名进度');
    expect(html).toMatch(/registrations\/one-1.*待缴费/);
    expect(html).toMatch(/registrations\/one-2.*已确认/);
  });
  it('刷新失败时提供重试并隐藏所有旧报名信息', async () => {
    const { client, render } = setup();
    await client.prefetchQuery({
      queryKey: key,
      queryFn: async () => {
        throw new Error('private');
      },
      retry: false,
    });
    const html = render('owner');
    expect(html).toContain('重试');
    expect(html).not.toMatch(/private|one-1|one-2|待缴费|已确认/);
  });
});
