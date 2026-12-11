/**
 * 分区版主审核（B16）：认证老师在学堂里处理自己负责分区的待审内容。
 *
 * - 服务端只让分区版主“通过 / 隐藏 / 上报平台”（moderatorDecide 只放行 APPROVE、HIDE、ESCALATE）；
 *   警告、禁言、删除等处罚由平台运营在后台做。这里只放这三个按钮，免得点了才被拒。
 * - 每条的处理时限由服务端给（slaDueAt，按运营队列的优先级算），这里只负责标红和排序。
 * - 发布人的名字和是否未成年、被举报次数、进入待审的时间、上报时间，由版主专用的返回给出（FR-61）；
 *   发布人自己在“审核与申诉”里看不到举报数和这些信息。
 */
import type { ResponseData } from '@xmarching/api-types';

export type ModCase = ResponseData<
  '/api/v1/spaces/{spaceId}/moderation-cases',
  'get'
>['items'][number];
export type ModDecision = Extract<
  NonNullable<ModCase['decision']>,
  'APPROVE' | 'HIDE' | 'ESCALATE'
>;

/** 为什么进了待审（站在版主的角度说） */
export const TRIGGER_TEXT: Record<ModCase['trigger'], string> = {
  MINOR_AUDIENCE: '未成年人相关，先审后发',
  NEW_USER: '新账号先审',
  REPORT: '有人举报',
  KEYWORD: '命中关键词',
  RULE: '社区规则',
  MACHINE: '机器检测',
  RESULTS_COOLDOWN: '成绩公布后的冷静期',
};

export const TARGET_TEXT: Record<string, string> = {
  POST: '帖子',
  COMMENT: '评论',
  OPPORTUNITY: '机会',
};

/**
 * 版主能做的三种处理。效果按服务端 decideTx 写：通过时举报记为不成立；隐藏时发布人记一次违规、
 * 收到通知、可以申诉；上报只把这条标给平台，状态仍是待审。理由发布人在“审核与申诉”里看得到。
 */
export const DECISIONS: readonly {
  key: ModDecision;
  label: string;
  confirm: string;
  done: string;
  effect: string;
  reasons: readonly string[];
}[] = [
  {
    key: 'APPROVE',
    label: '通过',
    confirm: '确认通过',
    done: '已通过',
    effect: '内容公开；有人举报的，举报记为不成立。',
    reasons: ['内容正常', '举报不成立'],
  },
  {
    key: 'HIDE',
    label: '隐藏',
    confirm: '确认隐藏',
    done: '已隐藏',
    effect: '内容不再公开，发布人记一次违规并收到通知，可以申诉。',
    reasons: ['广告或刷屏', '攻击、骚扰', '涉及未成年人安全', '明显错误的内容'],
  },
  {
    key: 'ESCALATE',
    label: '上报平台',
    confirm: '确认上报',
    done: '已上报平台',
    effect: '拿不准就交给平台运营判断；这条会留在列表里，标为“已上报”。',
    reasons: ['拿不准，请平台判断', '可能违法或侵权', '涉及未成年人安全'],
  },
];

export const REASON_MAX = 500;

/** 理由必填：去掉首尾空白后不能为空，也不能太长 */
export function reasonOk(text: string): boolean {
  const t = text.trim();
  return t.length > 0 && t.length <= REASON_MAX;
}

/** 已上报平台：服务端记下上报时间（escalatedAt），状态仍是待审，等平台处理 */
export function isEscalated(c: Pick<ModCase, 'status' | 'escalatedAt'>): boolean {
  return c.status === 'OPEN' && Boolean(c.escalatedAt);
}

function span(ms: number): string {
  const min = Math.max(1, Math.floor(Math.abs(ms) / 60_000));
  if (min < 60) return `${min} 分钟`;
  const hours = Math.floor(min / 60);
  return hours < 48 ? `${hours} 小时` : `${Math.floor(hours / 24)} 天`;
}

/** 进入待审多久了（“已等 3 小时”）；时间不对就不说 */
export function waitedText(createdAt: string, now = Date.now()): string {
  const ms = now - Date.parse(createdAt);
  return Number.isFinite(ms) ? `已等 ${span(Math.max(0, ms))}` : '';
}

/** 多久前上报的（“2 小时前上报”） */
export function escalatedText(escalatedAt: string | null | undefined, now = Date.now()): string {
  const ms = escalatedAt ? now - Date.parse(escalatedAt) : NaN;
  if (!Number.isFinite(ms)) return '';
  return ms < 60_000 ? '刚上报' : `${span(ms)}前上报`;
}

/** 有效举报不止一两次时提醒版主多看一眼 */
export const REPORTS_HOT = 3;

/** 离处理时限还有多久；到点就算超时 */
export function dueInfo(slaDueAt: string, now = Date.now()): { overdue: boolean; text: string } {
  const left = Date.parse(slaDueAt) - now;
  if (!Number.isFinite(left)) return { overdue: false, text: '' };
  return left > 0
    ? { overdue: false, text: `还剩 ${span(left)}` }
    : { overdue: true, text: `已超时 ${span(left)}` };
}

/** 还没上报的在前，按时限先后（超时的自然在最前）；已上报的放最后。不改原数组。 */
export function sortCases<T extends Pick<ModCase, 'id' | 'status' | 'escalatedAt' | 'slaDueAt'>>(
  items: readonly T[],
): T[] {
  return [...items].sort(
    (a, b) =>
      Number(isEscalated(a)) - Number(isEscalated(b)) ||
      Date.parse(a.slaDueAt) - Date.parse(b.slaDueAt) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

const LEVEL_TEXT = { BAN: '封禁', MUTE: '禁言', LIMIT: '限制发言', WARN: '警告' } as const;

/** 发布人在本分区的处罚记录，一句话（服务端最多给最近 10 条） */
export function sanctionSummary(
  list: readonly Pick<ModCase['authorSanctions'][number], 'level' | 'active'>[],
): string | null {
  if (!list.length) return null;
  const count = new Map<string, number>();
  for (const s of list) count.set(s.level, (count.get(s.level) ?? 0) + 1);
  const parts = (Object.keys(LEVEL_TEXT) as (keyof typeof LEVEL_TEXT)[])
    .filter((level) => count.has(level))
    .map((level) => `${LEVEL_TEXT[level]} ${count.get(level)} 次`);
  return `发布人${list.length >= 10 ? '近 10 条记录里' : ''}在本分区被${parts.join('、')}${
    list.some((s) => s.active) ? '（仍有处罚在生效）' : ''
  }`;
}

/** 机器检测的结论（服务端存成“服务商:结论”，如 ALIYUN:BLOCK） */
export function machineText(verdict: string | undefined): string | null {
  if (!verdict) return null;
  const [provider, result] = verdict.includes(':') ? verdict.split(':', 2) : ['', verdict];
  if (provider === 'OFF') return '机器检测没开，需要人来看';
  const text: Record<string, string> = {
    PASS: '机器检测没发现问题',
    REVIEW: '机器检测拿不准，需要人来看',
    BLOCK: '机器检测判为疑似违规，内容已先隐藏',
  };
  return text[result] ?? null;
}

/**
 * 首页、分区页的“待审 N”：只查还没上报的（escalated=false），取最早的几条（列表按进入待审的先后排），
 * 总数来自服务端。这几条里有已超时的，就提示“有超时”。已上报、等平台处理的不算在内。
 */
export function moderationCount(
  page:
    | { total: number; items: readonly Pick<ModCase, 'status' | 'escalatedAt' | 'slaDueAt'>[] }
    | undefined,
  now = Date.now(),
): { total: number; overdue: boolean } | null {
  if (!page) return null;
  return {
    total: page.total,
    overdue: page.items.some((c) => !isEscalated(c) && dueInfo(c.slaDueAt, now).overdue),
  };
}

/** 处理完给一句回执用：内容开头一小段 */
export function excerpt(text: string, max = 24): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}
