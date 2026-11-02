// Plain text: Notifications escapes template variables when wrapping EMAIL HTML.
const copy: Record<string, [string, string, string, string]> = {
  REGISTRATION_SUBMITTED: [
    '报名已提交',
    'Registration submitted',
    '赛事：{{eventName}}；乐团：{{teamName}}；报名号：{{no}}。我们会尽快审核。',
    'Your registration {{no}} for {{teamName}} at {{eventName}} has been submitted for review.',
  ],
  REGISTRATION_APPROVED: [
    '报名审核通过',
    'Registration approved',
    '报名 {{no}}（{{eventName}}）审核通过。应付：{{amount}}；付款期限：{{paymentDeadlineAt}}。{{paymentInstructions}} 客服：{{contacts}}。免费报名无需付款。',
    'Registration {{no}} for {{eventName}} is approved. Amount: {{amount}}. Payment deadline: {{paymentDeadlineAt}}. {{paymentInstructions}} Support: {{contacts}}. Free registrations require no payment.',
  ],
  REGISTRATION_REJECTED: [
    '报名需修改',
    'Registration needs changes',
    '报名 {{no}} 未通过审核，原因：{{reason}}。请修改后重新提交。',
    'Registration {{no}} was rejected: {{reason}}. Please edit and resubmit.',
  ],
  REGISTRATION_CONFIRMED: [
    '报名缴费已确认',
    'Registration payment confirmed',
    '报名 {{no}}（{{eventName}}）已确认收款，参赛名额已确认。',
    'Payment for registration {{no}} at {{eventName}} is confirmed. Your place is confirmed.',
  ],
  REGISTRATION_CANCELLED: [
    '报名已取消',
    'Registration cancelled',
    '报名 {{no}}（{{eventName}}）已取消。原因：{{reason}}。',
    'Registration {{no}} for {{eventName}} has been cancelled. Reason: {{reason}}.',
  ],
  REGISTRATION_REFUNDED: [
    '报名退款已登记',
    'Registration refund recorded',
    '报名 {{no}} 的退款已登记。请联系赛事客服了解退款到账情况。',
    'A refund for registration {{no}} has been recorded. Contact event support for settlement details.',
  ],
  REGISTRATION_PAYMENT_REMINDER: [
    '报名付款即将到期',
    'Registration payment due soon',
    '报名 {{no}} 的付款期限为 {{paymentDeadlineAt}}；应付 {{amount}}。{{paymentInstructions}} 客服：{{contacts}}。逾期报名会自动取消。',
    'Payment of {{amount}} for registration {{no}} is due by {{paymentDeadlineAt}}. {{paymentInstructions}} Support: {{contacts}}. Unpaid registrations will be cancelled automatically.',
  ],
  ADMIN_NEW_REGISTRATION: [
    '有新的赛事报名',
    'New event registration',
    '赛事：{{eventName}}；乐团：{{teamName}}；报名号：{{no}}。请登录后台审核。',
    'New registration {{no}} from {{teamName}} for {{eventName}}. Sign in to administration to review.',
  ],
};
export function registrationTemplate(key: string, locale: string) {
  const row = copy[key];
  if (!row) return null;
  const en = locale === 'en';
  return { subject: row[en ? 1 : 0], body: row[en ? 3 : 2] };
}
