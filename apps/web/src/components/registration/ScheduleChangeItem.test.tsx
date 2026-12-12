import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import type { Schemas } from '@xmarching/api-types';
import messages from '../../../messages/zh-CN.json';
import { ScheduleChangeItem } from './ScheduleChangeItem';

const at = '2026-12-11T05:00:00Z';
const initial: Schemas['RegistrationScheduleChangeDto'] = {
  id: 'change',
  itemId: 'checkin',
  timezone: 'Asia/Shanghai',
  createdAt: at,
  before: { title: '旧检录', description: '', startAt: at, endAt: null },
  after: { title: '新检录', description: '', startAt: '2026-12-11T04:40:00Z', endAt: null },
  canAcknowledge: true,
  acknowledgedAt: null,
  supersededAt: null,
};

function render(overrides: Partial<typeof initial>) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="UTC">
      <ScheduleChangeItem
        change={{ ...initial, ...overrides }}
        disabled={false}
        busy={false}
        onAcknowledge={() => {}}
      />
    </NextIntlClientProvider>,
  );
}

describe('报名人的改期记录', () => {
  it('有效待确认项显示操作', () => {
    expect(render({})).toContain('我已知悉这次变更');
  });

  it.each([false, undefined])('归档或缺少服务端许可仍显示历史，许可为 %s', (canAcknowledge) => {
    const html = render({ canAcknowledge });
    expect(html).toContain('旧检录');
    expect(html).toContain('新检录');
    expect(html).toContain('仅供查阅');
    expect(html).not.toContain('<button');
  });

  it('已确认或已被替换的变更不能再次操作', () => {
    expect(render({ acknowledgedAt: at })).not.toContain('<button');
    const html = render({ supersededAt: at });
    expect(html).toContain('已被后续变更取代');
    expect(html).not.toContain('<button');
  });
});
