const copy: Record<string, [string, string, string, string]> = {
  ORDER_SUBMITTED: [
    '订单已提交',
    'Order submitted',
    '订单 {{no}} 已提交，请等待客服确认商品和运费。',
    'Order {{no}} has been submitted. Customer service will confirm the items and shipping.',
  ],
  ORDER_CONFIRMED: [
    '订单待付款',
    'Order awaiting payment',
    '订单 {{no}} 已确认，应付 {{amount}}，付款期限 {{paymentDeadlineAt}}。{{paymentInstructions}}',
    'Order {{no}} is confirmed. Amount due: {{amount}} by {{paymentDeadlineAt}}. {{paymentInstructions}}',
  ],
  ORDER_PAID: [
    '订单收款已确认',
    'Order payment confirmed',
    '订单 {{no}} 已确认收款，请等待发货。',
    'Payment for order {{no}} is confirmed. Please wait for shipment.',
  ],
  ORDER_SHIPPED: [
    '订单已发货',
    'Order shipped',
    '订单 {{no}} 已发货，承运商 {{carrier}}，运单号 {{trackingNo}}。',
    'Order {{no}} has shipped with {{carrier}}. Tracking number: {{trackingNo}}.',
  ],
  ORDER_CANCELLED: [
    '订单已取消',
    'Order cancelled',
    '订单 {{no}} 已取消，原因：{{reason}}。',
    'Order {{no}} was cancelled. Reason: {{reason}}.',
  ],
  ORDER_REFUNDED: [
    '订单退款已登记',
    'Order refund recorded',
    '订单 {{no}} 的退款已登记，请联系客服了解到账情况。',
    'A refund for order {{no}} has been recorded. Contact support for settlement details.',
  ],
  ORDER_PAYMENT_REMINDER: [
    '订单付款即将到期',
    'Order payment due soon',
    '订单 {{no}} 应付 {{amount}}，付款期限 {{paymentDeadlineAt}}。{{paymentInstructions}} 逾期将自动取消订单。',
    'Payment of {{amount}} for order {{no}} is due by {{paymentDeadlineAt}}. {{paymentInstructions}} Unpaid orders will be cancelled automatically.',
  ],
  ADMIN_NEW_ORDER: [
    '有新的订单',
    'New order',
    '订单 {{no}} 已提交，请登录后台确认商品和运费。',
    'Order {{no}} has been submitted. Sign in to administration to confirm the items and shipping.',
  ],
};
export function orderTemplate(key: string, locale: string) {
  const r = copy[key];
  return r ? { subject: r[locale === 'en' ? 1 : 0], body: r[locale === 'en' ? 3 : 2] } : null;
}
