import { parseTimelineV1, type TimelineV1 } from '@xmarching/timeline';

export type TimelinePreviewParse =
  { ok: true; timeline: TimelineV1 } | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
      error: error instanceof Error ? error.message : en ? 'JSON parse failed' : 'JSON 解析失败',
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
