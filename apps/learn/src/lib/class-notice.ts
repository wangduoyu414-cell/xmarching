/**
 * 班级群通知（B15）：老师把“布置了作业”“直播要开始了”发到班级微信群时用的一段文字，
 * 以及海报上要画的几行字。
 *
 * - 时间一律按北京时间写，并注明“北京时间”，与本机时区无关（北京没有夏令时，加 8 小时即可）；
 * - 只写作业或直播本身：标题、所属乐团或学习营、时间、链接。不写任何学生的名字；
 * - 链接由调用方用当前站点地址拼（learnLink），不写死域名。
 */

export type ClassNoticeKind = 'HOMEWORK' | 'LIVE';

type Common = {
  title: string;
  /** 乐团、声部或学习营的名字，可以不传 */
  group?: string | null;
  /** 完整链接，用 learnLink 拼 */
  url: string;
};

export type ClassNoticeData = {
  HOMEWORK: Common & { dueAt?: string | null };
  LIVE: Common & { startAt: string; endAt: string };
};

export type ClassNotice = {
  kind: ClassNoticeKind;
  /** 开头的标签：作业、直播课 */
  label: string;
  title: string;
  group: string | null;
  /** “截止：12月12日 周五 20:00（北京时间）”；时间读不出来时为空 */
  time: string;
  /** 时间前面的字：截止、时间；海报上分开画 */
  timeLabel: string;
  /** 不带前后缀的时间：“12月12日 周五 20:00” */
  when: string;
  /** 链接前面那句话 */
  action: string;
  url: string;
  /** 发到群里的完整文字 */
  text: string;
};

const BEIJING_MS = 8 * 3_600_000;
const WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function beijing(iso: string): Date | null {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms + BEIJING_MS) : null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dayText = (d: Date) =>
  `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 ${WEEKDAY[d.getUTCDay()]}`;
const clockText = (d: Date) => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;

/** “12月12日 周五 19:00”（北京时间）；读不出来时为空 */
export function beijingText(iso: string): string {
  const d = beijing(iso);
  return d ? `${dayText(d)} ${clockText(d)}` : '';
}

/** 直播时段：同一天写“12月12日 周五 19:00–20:00”，跨天写“…23:00 至 12月13日 周六 01:00” */
export function beijingWindow(startAt: string, endAt: string): string {
  const start = beijing(startAt);
  const end = beijing(endAt);
  if (!start || !end) return '';
  return dayText(start) === dayText(end)
    ? `${dayText(start)} ${clockText(start)}–${clockText(end)}`
    : `${dayText(start)} ${clockText(start)} 至 ${dayText(end)} ${clockText(end)}`;
}

/** 学堂页面的完整链接：当前站点地址 + /learn + 路径 */
export function learnLink(origin: string, path: string): string {
  return `${origin.replace(/\/+$/, '')}/learn${path.startsWith('/') ? path : `/${path}`}`;
}

/** 标题里的换行、连续空白压成一个空格，免得群消息排版乱掉 */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export function classNotice<K extends ClassNoticeKind>(
  kind: K,
  data: ClassNoticeData[K],
): ClassNotice {
  const title = oneLine(data.title);
  const group = data.group ? oneLine(data.group) || null : null;
  let label: string;
  let timeLabel: string;
  let when: string;
  let action: string;
  if (kind === 'LIVE') {
    const live = data as ClassNoticeData['LIVE'];
    label = '直播课';
    timeLabel = '时间';
    when = beijingWindow(live.startAt, live.endAt);
    action = '到点进直播间';
  } else {
    const due = (data as ClassNoticeData['HOMEWORK']).dueAt;
    label = '作业';
    timeLabel = '截止';
    when = due ? beijingText(due) : '';
    action = '打开学堂交作业';
  }
  const time = when && `${timeLabel}：${when}（北京时间）`;
  const text = [`【${label}】${title}`, group, time, `${action}：${data.url}`]
    .filter(Boolean)
    .join('\n');
  return { kind, label, title, group, time, timeLabel, when, action, url: data.url, text };
}

/** 存海报用的文件名：去掉文件系统不认的字符，太长就截断 */
export function posterFileName(notice: Pick<ClassNotice, 'label' | 'title'>): string {
  const safe = notice.title
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${notice.label}-${safe.slice(0, 24) || '通知'}.png`;
}

/**
 * 海报上的折行：逐字量宽度（中文没有空格可断）；行里有空格、且空格前已占到半行以上时，
 * 在空格处断开，免得把“12月13日”这样的词拆开。超过 maxLines 行就在最后一行末尾加省略号。
 * measure 由调用方给（Canvas 的 measureText），这样能脱离浏览器测试。
 */
export function wrapText(
  text: string,
  width: number,
  maxLines: number,
  measure: (s: string) => number,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of Array.from(text)) {
    if (line && measure(line + ch) > width) {
      const cut = line.lastIndexOf(' ');
      if (ch !== ' ' && cut > 0 && measure(line.slice(0, cut)) >= width / 2) {
        lines.push(line.slice(0, cut));
        line = line.slice(cut + 1) + ch;
      } else {
        lines.push(line);
        line = ch === ' ' ? '' : ch;
      }
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const last = Array.from(kept[maxLines - 1]);
  while (last.length && measure(`${last.join('')}…`) > width) last.pop();
  kept[maxLines - 1] = `${last.join('')}…`;
  return kept;
}
