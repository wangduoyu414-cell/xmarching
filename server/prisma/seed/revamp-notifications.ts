// Plain text: Notifications escapes template variables when wrapping EMAIL HTML.
const copy: Record<string, [string, string, string, string]> = {
  REGISTRATION_DOCUMENT_READY: [
    '赛后资料已上传',
    'Post-event documents available',
    '{{teamName}}（{{eventName}}）的赛后资料“{{title}}”已上传，可在“我的报名”{{no}} 中下载。',
    'The document "{{title}}" for {{teamName}} at {{eventName}} is ready. Download it from registration {{no}} in My registrations.',
  ],
  EVENT_REGISTRATION_OPEN: [
    '你关注的赛事已开放报名',
    'Registration is open for an event you follow',
    '{{eventName}} 已开放报名，截止时间：{{closesAt}}。报名方式：{{mode}}。',
    'Registration for {{eventName}} is now open until {{closesAt}}. How to register: {{mode}}.',
  ],
  EVENT_REGISTRATION_CLOSING: [
    '你关注的赛事报名即将截止',
    'Registration closes soon for an event you follow',
    '{{eventName}} 的报名将于 {{closesAt}} 截止。报名方式：{{mode}}。',
    'Registration for {{eventName}} closes on {{closesAt}}. How to register: {{mode}}.',
  ],
  EVENT_SCHEDULE_CHANGED: [
    '请确认赛事日程变更',
    'Please acknowledge a schedule change',
    '{{eventName}} · {{title}}。请用报名账号进入“我的报名”核对时间并确认。报名号 {{no}}。',
    '{{eventName}} · {{title}}. Sign in with the registering account to review and acknowledge the change in My registrations. Registration {{no}}.',
  ],
  EVENT_UPDATE: [
    '你关注的赛事有更新',
    'Update for an event you follow',
    '{{eventName}}：{{message}}',
    '{{eventName}}: {{message}}',
  ],
  ENROLLMENT_SUBMITTED: [
    '活动报名已提交',
    'Activity sign-up submitted',
    '活动：{{activityName}}；报名号：{{no}}；人数：{{count}}。我们会尽快审核。',
    'Your sign-up {{no}} for {{activityName}} ({{count}} participants) has been submitted for review.',
  ],
  ENROLLMENT_APPROVED: [
    '活动报名审核通过',
    'Activity sign-up approved',
    '报名 {{no}}（{{activityName}}）审核通过。应付：{{amount}}。{{paymentInstructions}} 客服：{{contacts}}。免费活动无需付款。',
    'Sign-up {{no}} for {{activityName}} is approved. Amount: {{amount}}. {{paymentInstructions}} Support: {{contacts}}. Free activities require no payment.',
  ],
  ENROLLMENT_REJECTED: [
    '活动报名未通过',
    'Activity sign-up not approved',
    '报名 {{no}}（{{activityName}}）未通过审核，原因：{{reason}}。',
    'Sign-up {{no}} for {{activityName}} was not approved: {{reason}}.',
  ],
  ENROLLMENT_CONFIRMED: [
    '活动报名已确认',
    'Activity sign-up confirmed',
    '报名 {{no}}（{{activityName}}）已确认，期待与你相见。',
    'Sign-up {{no}} for {{activityName}} is confirmed. See you there.',
  ],
  ENROLLMENT_CANCELLED: [
    '活动报名已取消',
    'Activity sign-up cancelled',
    '报名 {{no}}（{{activityName}}）已取消。原因：{{reason}}。',
    'Sign-up {{no}} for {{activityName}} has been cancelled. Reason: {{reason}}.',
  ],
  ADMIN_NEW_ENROLLMENT: [
    '有新的活动报名',
    'New activity sign-up',
    '活动：{{activityName}}；报名号：{{no}}；联系人：{{contactName}}；人数：{{count}}。请登录后台审核。',
    'New sign-up {{no}} for {{activityName}} from {{contactName}} ({{count}} participants). Sign in to administration to review.',
  ],
};
export function revampTemplate(key: string, locale: string) {
  const row = copy[key];
  if (!row) return null;
  const en = locale === 'en';
  return { subject: row[en ? 1 : 0], body: row[en ? 3 : 2] };
}
