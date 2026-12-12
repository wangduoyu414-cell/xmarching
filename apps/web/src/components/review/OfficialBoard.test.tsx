import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/zh-CN.json';
import { OfficialBoard } from './OfficialBoard';

vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));

function render(sortBy?: 'LATEST' | 'AVG_LAST_3') {
  const entries = [1, 1, 3, 4].map((rank, i) => ({
    rank,
    latestScore: i < 2 ? 80 : 74,
    avgLast3: i < 2 ? 90.123 : 80.234,
    eventsCount: i === 3 ? 2 : 5,
    team: { id: String(i), slug: 'band-' + i, name: '乐团' + i, countryCode: 'CN', logo: null },
  }));
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="UTC">
      <OfficialBoard entries={entries} sortBy={sortBy} />
    </NextIntlClientProvider>,
  );
}

describe('官方榜展示的分数和服务端排序口径一致', () => {
  it('均分榜保留并列、千分位精度以及不足三场的实际样本数', () => {
    const html = render('AVG_LAST_3');
    const [podium, table] = html.split('<table');
    expect(podium).toContain('排名依据 · 近三场平均');
    expect(podium.match(/90\.123/g)).toHaveLength(2);
    expect(podium).not.toContain('>80<');
    expect(podium).toContain('计入 3 场');
    expect(table).toContain('计入 2 场');
    expect(table!.indexOf('80.234')).toBeLessThan(table!.indexOf('>74<'));
  });

  it('最近成绩榜显示本场值，保持 API 给出的名次', () => {
    const [podium, table] = render('LATEST').split('<table');
    expect(podium).toContain('排名依据 · 最近成绩');
    expect(podium).not.toContain('90.123');
    expect(podium).not.toContain('计入');
    expect(table).toContain('>74<');
    expect(table).toContain('>4<');
  });

  it('旧响应不猜测排名依据', () => {
    const html = render();
    expect(html).toContain('最近成绩');
    expect(html).not.toContain('排名依据');
  });
});
