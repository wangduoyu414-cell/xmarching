import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { applyWebsite } from '@/i18n/website';
import { JINBAO_2026_ID } from '@/lib/jinbao';
import originals from '../../../messages/zh-CN.json';
import { Partners } from './Partners';
import { StoryTimeline } from './StoryTimeline';

vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));

function render(children: ReactNode, messages = originals) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="UTC">
      {children}
    </NextIntlClientProvider>,
  );
}

describe('官网分区', () => {
  it('首页按发布的顺序跨行展示，关于页保留旧节点和单独的定制', () => {
    const nodes = ['2031', '2029', '2028', '2027', '2026', ''].map((year, i) => ({
      year,
      title: '节点' + i,
      text: '{说明}',
    }));
    const messages = applyWebsite(originals, [
      { slot: 'home.storyNodes', value: { nodes } },
      { slot: 'about.story.y2008.title', value: { text: '关于页的旧文案' } },
    ]);
    const home = render(<StoryTimeline />, messages);
    const about = render(<StoryTimeline more={false} />, messages);
    expect(home.match(/<li /g)).toHaveLength(6);
    expect(home.indexOf('2031')).toBeLessThan(home.indexOf('2029'));
    expect(home).toContain('{说明}');
    expect(home).not.toContain('关于页的旧文案');
    expect(about.match(/<li /g)).toHaveLength(5);
    expect(about).toContain('关于页的旧文案');
    expect(about).not.toContain('节点0');
    expect(render(<StoryTimeline />)).toContain(originals.home.story.y2008.title);
  });
  it('仅津宝 2026 使用专属协办说明，其他赛事展示自身摘要，无数据隐藏整区', () => {
    const event = { id: 'another', slug: 'festival', name: '音乐节', summary: '音乐节介绍' };
    const other = render(<Partners partners={[]} event={event} />);
    expect(other).toContain('/events/festival');
    expect(other).toContain('音乐节介绍');
    expect(other).not.toContain(originals.home.jinbaoRole);
    const jinbao = render(<Partners partners={[]} event={{ ...event, id: JINBAO_2026_ID }} />);
    expect(jinbao).toContain(originals.home.jinbaoRole);
    expect(render(<Partners partners={[]} />)).toBe('');
  });
});
