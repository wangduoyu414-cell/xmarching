import pino from 'pino';
export const logger = pino({ level: process.env.LOG_LEVEL || 'info' });
export function redact(value: unknown, key = ''): unknown {
  if (/password|secret|token|ticket|cipher|idnumber|authorization|cookie|(^|_)code$/i.test(key))
    return '***';
  if (typeof value === 'string' && /email/i.test(key))
    return value.replace(/^(.).*(@.*)$/, '$1***$2');
  if (typeof value === 'string' && /phone/i.test(key))
    return value.length > 5
      ? value.slice(0, 3) + '*'.repeat(value.length - 5) + value.slice(-2)
      : '***';
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((v) => redact(v, key));
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k)]));
  return value;
}
