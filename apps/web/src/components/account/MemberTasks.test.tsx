import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/zh-CN.json';
import { MemberTasks } from './MemberTasks';

const features = vi.hoisted(() => ({ notificationsInbox: true, messages: true }));
vi.mock('../providers/AppProviders', () => ({ useSite: () => ({ features }) }));
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));

const key = (section: string) => ['member-tasks', 'owner', 'zh-CN', section];
function fixture() {
  const cache = new QueryClient();
  const put = (section: string, data: unknown) => cache.setQueryData(key(section), data);
  put('features', [{ key: 'learning', available: true }]);
  put('homework', [
    { id: 'p', title: '待交曲目', status: 'OPEN', dueAt: '2099-01-01' },
    {
      id: 'f',
      title: '已交曲目',
      submissionId: 'private',
      submissionStatus: 'GRADED',
      status: 'CLOSED',
    },
  ]);
  put('order', { no: 'o', title: '乐谱', status: 'PAID' });
  put('learn-order', { id: 'c', title: '课程', status: 'PENDING_PAYMENT' });
  put('registration', { no: 'r', title: '秋赛', status: 'CONFIRMED' });
  put('unread', 0);
  put('message', { id: 'm', status: 'REPLIED' });
  function render(userId = 'owner') {
    return renderToStaticMarkup(
      <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
        <QueryClientProvider client={cache}>
          <MemberTasks userId={userId} />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
  }
  return { cache, put, render };
}

describe('personal tasks', () => {
  it('links to the original pages without disclosing a submission id', () => {
    const html = fixture().render();
    expect(html).toContain('/learn/homework/p?from=web-me');
    expect(html).toContain('/learn/homework/f?from=web-me');
    expect(html).toContain('/learn/me/entitlements?from=web-me&amp;order=c');
    expect(html).toContain('/me/registrations/r?from=web-me');
    expect(html).toContain('/me/orders/o?from=web-me');
    expect(html).toContain('/me/messages/m?from=web-me');
    expect(html).toContain('0 条未读');
    expect(html).not.toContain('private');
  });
  it('does not display the previous account while the new account loads', () => {
    const html = fixture().render('another');
    expect(html).toContain('加载中');
    expect(html).not.toMatch(/乐谱|秋赛|待交曲目|0 条未读/);
  });
  it('hides disabled features even when they have cached data', () => {
    const { put, render } = fixture();
    put('features', [{ key: 'learning', available: false }]);
    features.messages = features.notificationsInbox = false;
    try {
      expect(render()).not.toMatch(/learn\/|未读|我的留言|已回复|待交曲目/);
    } finally {
      features.messages = features.notificationsInbox = true;
    }
  });
  it('hides stale data after authorization failure without disabling other rows', async () => {
    const { cache, render } = fixture();
    await cache.prefetchQuery({
      queryKey: key('registration'),
      queryFn: async () => {
        throw new ApiError(403, 'FORBIDDEN', 'private');
      },
    });
    const html = render();
    expect(html).toContain('没有权限');
    expect(html).not.toMatch(/秋赛|private/);
    expect(html).toContain('乐谱');
  });
});
