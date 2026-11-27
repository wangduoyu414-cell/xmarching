type Copy = [string, string, string, string];
const copy: Record<string, Copy> = {
  MEMBERSHIP_SUBMITTED: [
    '会员登记已提交',
    'Membership application received',
    '我们已收到您的登记，将在审核后通知您。',
    'Your application is awaiting review. We will notify you when it has been reviewed.',
  ],
  MEMBERSHIP_APPROVED: [
    '会员登记已通过',
    'Membership approved',
    '您的会员编号是 {{memberNo}}。有效期：{{validityZh}}。',
    'Your member number is {{memberNo}}. Validity: {{validityEn}}.',
  ],
  MEMBERSHIP_REJECTED: [
    '会员登记未通过',
    'Membership application declined',
    '审核原因：{{reason}}。您可以在“我的会员登记”中核对资料并重新登记。',
    'Reason: {{reason}}. You can check your details and reapply from My membership.',
  ],
  MEMBERSHIP_EXPIRING: [
    '会员资格即将到期',
    'Membership expires soon',
    '您的会员资格将于 {{validTo}} 到期，会员编号 {{memberNo}}。',
    'Membership {{memberNo}} expires on {{validTo}}.',
  ],
  MEMBERSHIP_EXPIRED: [
    '会员资格已到期',
    'Membership expired',
    '您的会员资格已于 {{validTo}} 到期。',
    'Your membership expired on {{validTo}}.',
  ],
  MEMBERSHIP_REVOKED: [
    '会员资格已撤销',
    'Membership revoked',
    '您的会员资格已撤销，原因为 {{reason}}。',
    'Your membership was revoked. Reason: {{reason}}.',
  ],
  ADMIN_NEW_MEMBERSHIP: [
    '有新的会员登记待审核',
    'New membership application to review',
    '{{realName}} 已提交登记。<a href="{{reviewUrl}}">查看登记并审核</a>。',
    '{{realName}} submitted an application. <a href="{{reviewUrl}}">Review the application</a>.',
  ],
  PASSWORD_CHANGED: [
    '账号密码已更新',
    'Account password changed',
    '您的登录密码已更新。如非本人操作，请联系网站客服。',
    'Your sign-in password has changed. Contact support if you did not make this change.',
  ],
  CONTACT_CHANGED: [
    '账号联系方式已更新',
    'Account contact details changed',
    '账号绑定的联系方式已更新。如非本人操作，请联系网站客服。',
    'Your account contact details have changed. Contact support if you did not make this change.',
  ],
  CONTACT_REMOVED: [
    '未验证的联系方式已移除',
    'Unverified contact removed',
    '账号中未验证的联系方式已移除。请登录账号安全页核对当前联系方式。',
    'An unverified contact was removed. Check your contact details in Account security.',
  ],
  ACCOUNT_DELETION_SCHEDULED: [
    '已受理注销申请',
    'Account deletion scheduled',
    '您的账号预计于 {{scheduledAt}} 注销，冷静期内登录可撤销申请。',
    'Your account is scheduled for deletion at {{scheduledAt}}. Sign in during the cooling-off period to cancel.',
  ],
  ACCOUNT_DELETION_CANCELLED: [
    '账号注销申请已撤回',
    'Account deletion cancelled',
    '注销申请已撤回，您可以继续使用账号。',
    'Your deletion request has been cancelled. You can continue to use your account.',
  ],
  ACCOUNT_DELETION_COMPLETED: [
    '账号注销已完成',
    'Account deleted',
    '您的账号已完成注销。',
    'Your account has been deleted.',
  ],
  ADMIN_ALERT: ['网站服务告警', 'Site service alert', '{{message}}', '{{message}}'],
};
export function accountTemplate(key: string, locale: string) {
  const text = copy[key];
  if (!text) return null;
  const i = locale === 'en' ? 1 : 0;
  return { subject: text[i], body: text[i + 2] };
}
