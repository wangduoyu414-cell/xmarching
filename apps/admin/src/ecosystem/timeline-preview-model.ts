import { parseTimelineV1, type TimelineV1 } from '@xmarching/timeline';

export type TimelinePreviewParse =
  { ok: true; timeline: TimelineV1 } | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 从浏览器 JSON.parse 的报错信息里取出错的行列。
 * Chrome/V8 是 `... at position 76 (line 6 column 5)`，Firefox 是
 * `... at line 6 column 5 of the JSON data`，都直接读行列；
 * Safari/JSC 只给 `position` 时按原文在该位置之前数换行换算；
 * 两者都没有时返回 null，由调用方只报“格式有误”。
 */
export function jsonErrorLocation(
  message: string,
  text: string,
): { line: number; column: number } | null {
  const lineColumn = /line\s*:?\s*(\d+)\s*,?\s*column\s*:?\s*(\d+)/i.exec(message);
  if (lineColumn) {
    const line = Number(lineColumn[1]);
    const column = Number(lineColumn[2]);
    if (line >= 1 && column >= 1) return { line, column };
  }
  const position = /\bposition\s*:?\s*(\d+)/i.exec(message);
  if (!position) return null;
  const index = Math.min(Number(position[1]), text.length);
  const before = text.slice(0, index);
  return {
    line: before.split('\n').length,
    column: index - before.lastIndexOf('\n'),
  };
}

/** 把浏览器英文 JSON 报错改成界面语言的提示；能定位时指出第几行第几列附近。 */
export function describeJsonParseError(message: string, text: string, locale = 'zh-CN'): string {
  const en = locale === 'en';
  const location = message ? jsonErrorLocation(message, text) : null;
  if (!location) return en ? 'Invalid JSON' : 'JSON 格式有误';
  return en
    ? `Invalid JSON near line ${location.line}, column ${location.column}`
    : `JSON 格式有误，第 ${location.line} 行第 ${location.column} 列附近`;
}

/**
 * 把课程工坊文本框里的 JSON 解析成可预览的时间轴。
 * 文本框里存的是包装结构 `{ format, cues, data }`，`data` 才是时间轴本体；
 * 直接粘贴的 XM_TIMELINE_V1 文件则没有 `data` 一层，整份对象就是时间轴。
 */
export function parseTimelinePreview(text: string, locale = 'zh-CN'): TimelinePreviewParse {
  const en = locale === 'en';
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      error: describeJsonParseError(error instanceof Error ? error.message : '', text, locale),
    };
  }
  if (!isRecord(value))
    return { ok: false, error: en ? 'Timeline JSON is not an object' : '时间轴 JSON 不是对象' };
  const inner = isRecord(value.data) ? value.data : value;
  try {
    return { ok: true, timeline: parseTimelineV1(inner, value.cues, locale) };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : en ? 'Invalid timeline format' : '时间轴格式不对',
    };
  }
}

/** 有队员点位时用多人队形场地，没有时用单人示范员舞台（与学堂播放器同一取舍）。 */
export function stageModeOf(timeline: TimelineV1): 'drill' | 'avatar' {
  return timeline.performers.length > 0 ? 'drill' : 'avatar';
}
