const beijing = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function settlementTime(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return '';
  const { year, month, day, hour, minute } = Object.fromEntries(
    beijing.formatToParts(ms).map((part) => [part.type, part.value]),
  );
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

export function receiptInstant(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const instant = value + ':00+08:00';
  if (settlementTime(instant) !== value.replace('T', ' ')) return null;
  return new Date(instant).toISOString();
}
