export function minorAmount(text: string, exponent: number): number | null {
  if (!Number.isInteger(exponent) || exponent < 0 || exponent > 8) return null;
  const value = text.trim();
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null;
  const [units, fraction = ''] = value.split('.');
  if (fraction.length > exponent) return null;
  const result = Number(units + fraction.padEnd(exponent, '0'));
  return Number.isSafeInteger(result) && result <= 2147483647 ? result : null;
}
