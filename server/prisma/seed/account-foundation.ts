import { ulid } from 'ulid';
import { PrismaClient, NotificationTemplateChannel } from '../../src/generated/prisma/client';
import { DEFAULT_SETTINGS } from './defaults';
import { registrationTemplate } from './registration-notifications';
import { orderTemplate } from './order-notifications';
import { accountTemplate } from './account-notifications';
import { messageTemplate } from './message-notifications';
import { revampTemplate } from './revamp-notifications';
const titles: Record<string, [string, string]> = {
  COMMUNITY_RULES: ['社区公约', 'Community rules'],
  COMMUNITY_GOVERNANCE: ['社区季度治理报告', 'Quarterly community governance reports'],
  ABOUT_INTRO: ['联盟简介', 'About the alliance'],
  MEMBERSHIP_NOTICE: ['会员登记须知', 'Membership notice'],
  USER_AGREEMENT: ['用户协议', 'User agreement'],
  PRIVACY_POLICY: ['隐私政策', 'Privacy policy'],
  LEGAL_NOTICE: ['法律声明', 'Legal notice'],
  ID_INFO_NOTICE: ['证件信息处理告知书', 'Identity information notice'],
  GUARDIAN_NOTICE: ['监护人告知书', 'Guardian notice'],
  COOKIE_POLICY: ['Cookie 政策', 'Cookie policy'],
};
const consentKeys = [
  'MEMBERSHIP_NOTICE',
  'USER_AGREEMENT',
  'PRIVACY_POLICY',
  'ID_INFO_NOTICE',
  'GUARDIAN_NOTICE',
];
export async function seedAccountFoundation(db: PrismaClient, adminId: string) {
  for (const [key, [zh, en]] of Object.entries(titles)) {
    const title = { 'zh-CN': zh, en },
      content = {
        'zh-CN': '<p>待法务审核：此内容为开发占位文本，正式上线前必须替换并发布。</p>',
        en: '<p>Pending legal review. Development placeholder; replace and publish before launch.</p>',
      };
    const required = consentKeys.includes(key);
    const publishFixture =
      required &&
      (process.env.NODE_ENV === 'test' ||
        (process.env.NODE_ENV === 'development' && process.env.SEED_DEMO === 'true')) &&
      process.env.SEED_PUBLIC_CONTENT !== 'true';
    await db.$transaction(async (tx) => {
      const existing = await tx.page.findUnique({ where: { key } });
      if (existing && (!publishFixture || existing.currentVersion || existing.version)) return;
      if (existing) {
        await tx.page.update({
          where: { key },
          data: { currentVersion: 1, publishedAt: new Date(), content },
        });
      } else
        await tx.page.create({
          data: {
            key,
            title,
            content: publishFixture ? content : {},
            requiresConsent: required,
            currentVersion: publishFixture ? 1 : 0,
            publishedAt: publishFixture ? new Date() : null,
          },
        });
      if (publishFixture)
        await tx.pageVersion.create({
          data: {
            id: ulid(),
            pageKey: key,
            versionNo: 1,
            title,
            content,
            changeNote: '待法务审核 / Pending legal review',
            requireReconsent: false,
            publishedAt: new Date(),
            publishedBy: adminId,
          },
        });
    });
  }
  const channels = (
    DEFAULT_SETTINGS['notification.config'] as { channels: Record<string, string[]> }
  ).channels;
  const subjects: Record<string, [string, string]> = {
    AUTH_CODE: ['验证码', 'Verification code'],
    PASSWORD_CHANGED: ['密码已更新', 'Password changed'],
    CONTACT_CHANGED: ['联系方式已更新', 'Contact changed'],
    CONTACT_REMOVED: ['未验证的联系方式已移除', 'Unverified contact removed'],
    ACCOUNT_DELETION_SCHEDULED: ['账号注销已安排', 'Account deletion scheduled'],
    ACCOUNT_DELETION_CANCELLED: ['账号注销已取消', 'Account deletion cancelled'],
    ACCOUNT_DELETION_COMPLETED: ['账号注销已完成', 'Account deletion completed'],
  };
  for (const [key, values] of Object.entries(channels))
    for (const channel of values)
      for (const locale of ['zh-CN', 'en']) {
        const subject = subjects[key]?.[locale === 'zh-CN' ? 0 : 1] ?? key.replaceAll('_', ' ');
        const body =
          key === 'ADMIN_ALERT'
            ? '{{message}}'
            : key === 'AUTH_CODE'
              ? locale === 'zh-CN'
                ? '您的验证码是 {{code}}，{{minutes}} 分钟内有效。请勿向他人透露。'
                : 'Your verification code is {{code}}. It expires in {{minutes}} minutes. Do not share it.'
              : locale === 'zh-CN'
                ? `${subject}。请登录账号查看详情。如非本人操作，请联系网站客服。`
                : `${subject}. Sign in to view details. Contact support if you did not request this change.`;
        const specific =
          registrationTemplate(key, locale) ??
          orderTemplate(key, locale) ??
          messageTemplate(key, locale) ??
          revampTemplate(key, locale) ??
          accountTemplate(key, locale);
        // Upgrade only the untouched generated placeholder; preserve operator edits.
        if (specific)
          await db.notificationTemplate.updateMany({
            where: {
              key,
              channel: channel as NotificationTemplateChannel,
              locale,
              OR: [
                { body, subject: channel === 'SMS' ? null : subject },
                ...(key === 'ADMIN_NEW_ORDER'
                  ? [
                      {
                        subject: specific.subject,
                        body:
                          locale === 'en'
                            ? 'Order {{no}} has been submitted. Sign in to administration to confirm the items and shipping.'
                            : '订单 {{no}} 已提交，请登录后台确认商品和运费。',
                      },
                    ]
                  : []),
                ...(key === 'MEMBERSHIP_APPROVED'
                  ? [
                      {
                        subject: channel === 'SMS' ? null : specific.subject,
                        body:
                          locale === 'zh-CN'
                            ? '您的会员编号是 {{memberNo}}，有效期至 {{validTo}}。'
                            : 'Your member number is {{memberNo}}. Your membership is valid until {{validTo}}.',
                      },
                    ]
                  : []),
              ],
            },
            data: { subject: channel === 'SMS' ? null : specific.subject, body: specific.body },
          });
        await db.notificationTemplate.upsert({
          where: {
            key_channel_locale: { key, channel: channel as NotificationTemplateChannel, locale },
          },
          update: {},
          create: {
            id: ulid(),
            key,
            channel: channel as NotificationTemplateChannel,
            locale,
            subject: channel === 'SMS' ? null : (specific?.subject ?? subject),
            body: specific?.body ?? body,
            enabled: true,
          },
        });
      }
}
