import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import messages from '../../../messages/zh-CN.json';
import { BaseCards } from './AboutSections';

vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));
vi.mock('../brand/Reveal', () => ({ Reveal: 'ul' }));

test('keeps a published training base navigable when its former cover is unavailable', () => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="UTC">
      <BaseCards
        bases={[
          {
            id: 'base',
            slug: 'marching-base',
            name: '排练基地',
            region: '北京',
            summary: '行进训练',
            cover: null,
            locale: 'zh-CN',
            isFallback: false,
          },
        ]}
      />
    </NextIntlClientProvider>,
  );
  expect(html).toContain('排练基地');
  expect(html).toContain('/about/bases/marching-base');
  expect(html).not.toContain('<img');
});
