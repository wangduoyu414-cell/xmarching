import { describe, expect, it } from 'vitest';
import {
  beijingText,
  beijingWindow,
  classNotice,
  learnLink,
  posterFileName,
  wrapText,
} from './class-notice';

const ORIGIN = 'https://xm.example.test';

describe('北京时间的写法与本机时区无关', () => {
  it('UTC 11:00 是北京时间当天 19:00，带星期', () => {
    // 2026-12-12 是周六
    expect(beijingText('2026-12-12T11:00:00Z')).toBe('12月12日 周六 19:00');
  });

  it('UTC 傍晚已经是北京时间第二天', () => {
    expect(beijingText('2026-12-12T17:30:00Z')).toBe('12月13日 周日 01:30');
  });

  it('同一天只写一次日期，跨天写全', () => {
    expect(beijingWindow('2026-12-12T11:00:00Z', '2026-12-12T12:30:00Z')).toBe(
      '12月12日 周六 19:00–20:30',
    );
    expect(beijingWindow('2026-12-12T15:00:00Z', '2026-12-12T17:00:00Z')).toBe(
      '12月12日 周六 23:00 至 12月13日 周日 01:00',
    );
  });

  it('时间读不出来时不写', () => {
    expect(beijingText('不是时间')).toBe('');
    expect(beijingWindow('2026-12-12T11:00:00Z', '')).toBe('');
  });
});

describe('链接用当前站点地址拼', () => {
  it('补上 /learn，去掉多余的斜杠', () => {
    expect(learnLink(ORIGIN, '/homework/hw1')).toBe(`${ORIGIN}/learn/homework/hw1`);
    expect(learnLink(`${ORIGIN}/`, 'live/l1')).toBe(`${ORIGIN}/learn/live/l1`);
  });
});

describe('作业通知', () => {
  const url = learnLink(ORIGIN, '/homework/hw1');

  it('标题、班级、截止时间（北京时间）、链接各占一行', () => {
    const notice = classNotice('HOMEWORK', {
      title: '滑步基本功：第 3–5 小节',
      group: '晨光鼓号队 · 铜管声部',
      dueAt: '2026-12-12T12:00:00Z',
      url,
    });
    expect(notice.text).toBe(
      [
        '【作业】滑步基本功：第 3–5 小节',
        '晨光鼓号队 · 铜管声部',
        '截止：12月12日 周六 20:00（北京时间）',
        `打开学堂交作业：${url}`,
      ].join('\n'),
    );
    expect(notice).toMatchObject({
      label: '作业',
      time: '截止：12月12日 周六 20:00（北京时间）',
      timeLabel: '截止',
      when: '12月12日 周六 20:00',
      action: '打开学堂交作业',
      url,
    });
  });

  it('没有班级名、没有截止时间时省掉那一行；标题里的换行压成空格', () => {
    const notice = classNotice('HOMEWORK', { title: ' 长音\n二十分钟 ', url });
    expect(notice.text).toBe(`【作业】长音 二十分钟\n打开学堂交作业：${url}`);
    expect(notice.group).toBeNull();
    expect(notice.time).toBe('');
  });
});

describe('直播通知', () => {
  it('写开课时段（北京时间）和直播间链接', () => {
    const url = learnLink(ORIGIN, '/live/l1');
    const notice = classNotice('LIVE', {
      title: '鼓号队列：第 3–5 小节分解',
      group: '晨光鼓号队',
      startAt: '2026-12-12T11:00:00Z',
      endAt: '2026-12-12T12:00:00Z',
      url,
    });
    expect(notice.text).toBe(
      [
        '【直播课】鼓号队列：第 3–5 小节分解',
        '晨光鼓号队',
        '时间：12月12日 周六 19:00–20:00（北京时间）',
        `到点进直播间：${url}`,
      ].join('\n'),
    );
  });
});

describe('不写学生的名字', () => {
  it('输入里根本没有学生字段，文字只由标题、班级、时间、链接组成', () => {
    const notice = classNotice('HOMEWORK', {
      title: '长音',
      group: '晨光鼓号队',
      dueAt: '2026-12-12T12:00:00Z',
      url: learnLink(ORIGIN, '/homework/hw1'),
      // 多传的字段不会进文字
      ...({ students: ['李同学'] } as object),
    });
    expect(notice.text).not.toContain('李同学');
    expect(notice.text.split('\n')).toHaveLength(4);
  });
});

describe('海报文件名', () => {
  it('去掉文件系统不认的字符，太长就截断', () => {
    expect(posterFileName({ label: '作业', title: '第 3/5 小节: "长音"' })).toBe(
      '作业-第 3 5 小节 长音.png',
    );
    expect(posterFileName({ label: '直播课', title: '' })).toBe('直播课-通知.png');
    expect(posterFileName({ label: '作业', title: '一'.repeat(40) })).toBe(
      `作业-${'一'.repeat(24)}.png`,
    );
  });
});

describe('海报折行', () => {
  // 每个字 10 个单位宽
  const measure = (s: string) => Array.from(s).length * 10;

  it('按宽度逐字折行，行首不留空格', () => {
    expect(wrapText('滑步基本功 第三小节', 50, 3, measure)).toEqual(['滑步基本功', '第三小节']);
  });

  it('行里有空格且已过半行时在空格处断开，空格太靠前就照常逐字断', () => {
    expect(wrapText('甲乙丙丁戊 己庚辛', 70, 3, measure)).toEqual(['甲乙丙丁戊', '己庚辛']);
    expect(wrapText('甲 乙丙丁戊己庚辛', 70, 3, measure)).toEqual(['甲 乙丙丁戊己', '庚辛']);
  });

  it('超过行数时最后一行截断并加省略号', () => {
    expect(wrapText('一二三四五六七八九十甲乙丙', 40, 2, measure)).toEqual(['一二三四', '五六七…']);
  });

  it('空文字不出行', () => {
    expect(wrapText('', 40, 2, measure)).toEqual([]);
  });
});
