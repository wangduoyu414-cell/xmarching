/**
 * 学堂付款（WP2.12）：按环境选付款方式——微信里用微信支付（JSAPI），手机浏览器用支付宝网页，
 * 电脑用微信扫码。后端返回下一步：跳转（含本机模拟支付）、二维码、微信内调起、无需操作。
 * 付款结果以后端查询为准，不把跳转回来当作付款成功。
 */
import type { ResponseData } from '@xmarching/api-types';

export type PlanPayment = ResponseData<'/api/v1/learn-orders/{id}/pay', 'post'>;
export type PayMethod = 'WECHAT_JSAPI' | 'WECHAT_NATIVE' | 'ALIPAY_PAGE';

type Bridge = {
  invoke(
    name: string,
    params: Record<string, string>,
    done: (r: { err_msg: string }) => void,
  ): void;
};

export function payMethod(): PayMethod {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/MicroMessenger/i.test(ua)) return 'WECHAT_JSAPI';
  return /Android|iPhone|iPad|Mobile/i.test(ua) ? 'ALIPAY_PAGE' : 'WECHAT_NATIVE';
}

/** 执行后端给的下一步；返回要显示的二维码图片（扫码付款时） */
export async function runPayment(
  payment: PlanPayment,
  onWechatDone: () => void,
): Promise<string | null> {
  if (!payment) return null;
  if (payment.action === 'REDIRECT' && payment.url) {
    window.location.assign(payment.url);
    return null;
  }
  if (payment.action === 'QR' && payment.url) {
    const encoder = await import('qrcode');
    return encoder.toDataURL(payment.url, { width: 240, margin: 3 });
  }
  if (payment.action === 'JSAPI' && payment.parameters) {
    const bridge = (window as Window & { WeixinJSBridge?: Bridge }).WeixinJSBridge;
    if (!bridge) throw new Error('WECHAT_BRIDGE_MISSING');
    bridge.invoke(
      'getBrandWCPayRequest',
      payment.parameters as Record<string, string>,
      onWechatDone,
    );
  }
  return null;
}

/** 金额是最小单位（分） */
export function yuan(amount: number, currency = 'CNY'): string {
  return new Intl.NumberFormat('zh-CN', { style: 'currency', currency }).format(amount / 100);
}
