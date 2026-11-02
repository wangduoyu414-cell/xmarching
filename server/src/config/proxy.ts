import { isIP } from 'node:net';
export function trustedProxies(raw: string): string[] | false {
  if (!raw.trim()) return false;
  const entries = raw.split(',').map((v) => v.trim());
  for (const entry of entries) {
    if (entry === 'loopback') continue;
    const [address, prefix, extra] = entry.split('/'),
      family = isIP(address);
    if (
      !family ||
      extra !== undefined ||
      (prefix !== undefined &&
        (!/^\d+$/.test(prefix) || +prefix < 1 || +prefix > (family === 4 ? 32 : 128)))
    )
      throw new Error(
        'TRUST_PROXY: use explicit IP/CIDR entries or loopback; never true or hop counts',
      );
  }
  return entries;
}
