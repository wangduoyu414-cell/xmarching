import { unzipSync } from 'fflate';
import { BillEntry, cents, channelError } from './gateway-types';

const maxBytes = 32 * 1024 * 1024;
export async function downloadStatement(
  url: string,
  hosts: string[],
  headers?: Record<string, string>,
) {
  const target = new URL(url);
  if (
    target.protocol !== 'https:' ||
    target.port ||
    target.username ||
    target.password ||
    !hosts.some((host) => target.hostname === host || target.hostname.endsWith('.' + host))
  )
    throw channelError('INVALID_STATEMENT_URL');
  const response = await fetch(target, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxBytes)
    throw channelError('BILL_UNAVAILABLE');
  const reader = response.body.getReader(),
    parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > maxBytes) throw channelError('BILL_TOO_LARGE');
      parts.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(parts);
}
function rows(text: string): string[][] {
  const result: string[][] = [];
  let row: string[] = [],
    value = '',
    quoted = false;
  function field() {
    row.push(value.trim().replace(/^`/, ''));
    value = '';
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === ',' && !quoted) field();
    else if (c === '\n' && !quoted) {
      field();
      result.push(row);
      row = [];
    } else value += c;
  }
  if (quoted) throw channelError('MALFORMED_STATEMENT');
  if (value || row.length) {
    field();
    result.push(row);
  }
  return result;
}
export function parseStatement(text: string, wx: boolean): BillEntry[] {
  let headers: string[] = [];
  const out: BillEntry[] = [];
  for (const row of rows(text)) {
    if (!headers.length) {
      const canonical = row.map((value) => {
        const h = value.replace(/^#\s*/, '').replace(/[（(].*$/, '');
        return (
          {
            商家订单号: '商户订单号',
            '退款批次号/请求号': '商户退款单号',
            退款请求号: '商户退款单号',
          }[h] ?? h
        );
      });
      if (canonical.includes('商户订单号')) {
        headers = canonical;
        const required = wx
          ? [
              '商户订单号',
              '货币种类',
              '交易状态',
              '微信订单号',
              '微信退款单号',
              '商户退款单号',
              '订单金额',
              '申请退款金额',
            ]
          : ['商户订单号', '支付宝交易号', '业务类型', '商户退款单号', '订单金额'];
        if (!required.every((k) => headers.includes(k)))
          throw channelError('INCOMPLETE_BILL_HEADER');
      }
      continue;
    }
    if (row[0].startsWith('总交易单数') || row[0].startsWith('#') || !row.some(Boolean)) continue;
    const get = (k: string) => row[headers.indexOf(k)] ?? '';
    const paymentId = get('商户订单号');
    if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(paymentId)) continue;
    const refund = wx
      ? !!get('微信退款单号') && !/^0+$/.test(get('微信退款单号'))
      : get('业务类型').includes('退款');
    const transactionId = wx
      ? get(refund ? '微信退款单号' : '微信订单号')
      : get(refund ? '商户退款单号' : '支付宝交易号');
    const currency = wx ? get('货币种类') : 'CNY',
      money = wx ? get(refund ? '申请退款金额' : '订单金额') : get('订单金额');
    if (!transactionId || !currency || !money || (refund && wx && !get('商户退款单号')))
      throw channelError('INCOMPLETE_BILL_ENTRY');
    const value = cents(money);
    const type = wx ? get('交易状态') : get('业务类型');
    const forward = wx ? ['SUCCESS', '支付成功'] : ['交易', '收单', '交易付款'];
    const backward = wx ? ['REFUND', '退款'] : ['退款', '交易退款'];
    if (
      !(refund ? backward : forward).includes(type) ||
      (!refund && value < 0) ||
      (wx && value < 0)
    )
      throw channelError('INVALID_BILL_DIRECTION');
    out.push({
      paymentId,
      refund,
      amount: refund ? Math.abs(value) : value,
      currency,
      transactionId,
      ...(get(wx ? '手续费' : '服务费') ? { feeAmount: cents(get(wx ? '手续费' : '服务费')) } : {}),
      ...(wx && get('特约商户号') ? { sellerMerchantId: get('特约商户号') } : {}),
    });
  }
  if (!headers.length) throw channelError('UNRECOGNIZED_BILL_FORMAT');
  return out;
}
export function alipayStatement(bytes: Buffer): BillEntry[] {
  const decoder = new TextDecoder('gb18030');
  let expanded = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (!/\.csv$/i.test(f.name)) return false;
      expanded += f.originalSize;
      if (expanded > maxBytes) throw channelError('BILL_TOO_LARGE');
      return true;
    },
  });
  const details = Object.values(files)
    .map((file) => {
      const utf8 = new TextDecoder('utf-8').decode(file);
      return /商[户家]订单号/.test(utf8) ? utf8 : decoder.decode(file);
    })
    .filter((text) => /商[户家]订单号/.test(text));
  if (!details.length) throw channelError('UNRECOGNIZED_BILL_FORMAT');
  return details.flatMap((text) => parseStatement(text, false));
}
