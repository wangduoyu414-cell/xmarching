import { BizException } from '../../common/errors/biz.exception';
/** Only approved static copy and the notification date leave the platform, never private bodies. */
export function wechatFields(body: string, at = new Date()) {
  const invalid = () =>
    new BizException('VALIDATION_FAILED', 400, {
      field: 'body',
      reason: 'Use JSON with 2–5 thing/phrase/date/time fields; only {{date}} is supported',
    });
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(body);
  } catch {
    throw invalid();
  }
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    Object.keys(data).length < 2 ||
    Object.keys(data).length > 5
  )
    throw invalid();
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
  return Object.fromEntries(
    Object.entries(data).map(([key, raw]) => {
      if (
        !/^(thing|phrase|date|time)\d{1,2}$/.test(key) ||
        typeof raw !== 'string' ||
        !raw.trim() ||
        /[\x00-\x1f]/.test(raw) ||
        /[{}]/.test(raw.replaceAll('{{date}}', ''))
      )
        throw invalid();
      const value = raw.replaceAll('{{date}}', date);
      if (key.startsWith('thing') && [...value].length > 20) throw invalid();
      if (key.startsWith('phrase') && !/^[\p{Script=Han}]{1,5}$/u.test(value)) throw invalid();
      if (/^(date|time)/.test(key) && !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(value))
        throw invalid();
      return [key, { value }];
    }),
  );
}
