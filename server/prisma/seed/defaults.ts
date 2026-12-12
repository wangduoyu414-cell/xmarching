import type { Prisma } from '../../src/generated/prisma/client';
const text = { 'zh-CN': '', en: '' };
const channels: Record<string, string[]> = {
  AUTH_CODE: ['SMS', 'EMAIL'],
  PASSWORD_CHANGED: ['EMAIL'],
  CONTACT_CHANGED: ['SMS', 'EMAIL'],
  CONTACT_REMOVED: ['SMS', 'EMAIL'],
  MESSAGE_REPLIED: ['EMAIL', 'INBOX'],
  NEWSLETTER_CONFIRM: ['EMAIL'],
};
for (const k of ['SCHEDULED', 'CANCELLED', 'COMPLETED'])
  channels['ACCOUNT_DELETION_' + k] = ['EMAIL'];
for (const k of ['SUBMITTED', 'APPROVED', 'REJECTED', 'EXPIRING', 'EXPIRED', 'REVOKED'])
  channels['MEMBERSHIP_' + k] = ['EMAIL', 'INBOX', ...(k === 'APPROVED' ? ['SMS'] : [])];
for (const k of [
  'SUBMITTED',
  'APPROVED',
  'REJECTED',
  'CONFIRMED',
  'CANCELLED',
  'REFUNDED',
  'PAYMENT_REMINDER',
])
  channels['REGISTRATION_' + k] = [
    'EMAIL',
    'INBOX',
    ...(['APPROVED', 'PAYMENT_REMINDER'].includes(k) ? ['SMS'] : []),
  ];
for (const k of [
  'SUBMITTED',
  'CONFIRMED',
  'PAID',
  'SHIPPED',
  'CANCELLED',
  'REFUNDED',
  'PAYMENT_REMINDER',
])
  channels['ORDER_' + k] = [
    'EMAIL',
    'INBOX',
    ...(['CONFIRMED', 'SHIPPED'].includes(k) ? ['SMS'] : []),
  ];
for (const k of ['NEW_MEMBERSHIP', 'NEW_REGISTRATION', 'NEW_ORDER', 'NEW_MESSAGE', 'ALERT'])
  channels['ADMIN_' + k] = ['EMAIL'];
for (const key of [
  'REGISTRATION_DOCUMENT_READY',
  'EVENT_REGISTRATION_OPEN',
  'EVENT_REGISTRATION_CLOSING',
  'EVENT_UPDATE',
  'ENROLLMENT_SUBMITTED',
  'ENROLLMENT_APPROVED',
  'ENROLLMENT_REJECTED',
  'ENROLLMENT_CONFIRMED',
  'ENROLLMENT_CANCELLED',
])
  channels[key] = ['EMAIL', 'INBOX'];
channels.EVENT_SCHEDULE_CHANGED = ['INBOX'];
channels.ADMIN_NEW_ENROLLMENT = ['EMAIL'];
const jpeg = ['image/jpeg', 'image/png', 'image/webp'];
const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const DEFAULT_SETTINGS: Record<string, Prisma.InputJsonValue> = {
  homeHero: {
    imageFileId: null,
    width: 1,
    height: 1,
    performers: [],
    caption: {},
    lenses: Object.fromEntries(
      ['all', 'drums', 'brass', 'guard'].map((key) => [
        key,
        {
          x: 0.5,
          y: 0.5,
          scale: 1,
          markX: 0.5,
          markY: 0.5,
        },
      ]),
    ),
  },
  'app.basic': { businessTimezone: 'Asia/Shanghai' },
  'site.basic': {
    name: {
      'zh-CN': 'xmarching 国际行进艺术联盟',
      en: 'xmarching International Marching Arts Alliance',
    },
    logoFileId: null,
    faviconFileId: null,
  },
  'site.contact': { email: 'xmarching@126.com', phone: '', address: text },
  'site.social': [],
  'site.icp': {
    icpNumber: '',
    icpUrl: 'https://beian.miit.gov.cn/',
    policeNumber: '',
    policeUrl: '',
  },
  'site.seo': { title: text, description: text, keywords: text },
  features: {
    eventOnlineRegistration: true,
    voting: true,
    likes: true,
    favorites: true,
    messages: true,
    newsletter: true,
    notificationsInbox: true,
    machineTranslation: true,
    wechatLogin: false,
    qqLogin: false,
    xhsLogin: false,
    googleLogin: false,
    appleLogin: false,
    onlinePayment: false,
  },
  'auth.policy': {
    minorAgeThreshold: 14,
    minorPolicy: 'GUARDIAN_DECLARATION',
    passwordMinLength: 8,
    smsLoginAutoRegister: true,
    allowedSmsCallingCodes: '*',
    deletionCoolingOffDays: 7,
  },
  'sms.limits': {
    perTargetIntervalSec: 60,
    perTargetHourly: 5,
    perTargetDaily: 10,
    perIpHourly: 20,
    perIpDaily: 50,
    perDeviceHourly: 10,
    globalDaily: 5000,
    alertRatio: 0.8,
  },
  'email.limits': {
    perTargetIntervalSec: 60,
    perTargetHourly: 10,
    perTargetDaily: 20,
    perIpHourly: 30,
    perIpDaily: 100,
  },
  'captcha.scenes': { sendCode: true, passwordLoginAfterFailures: 5, newsletter: true, vote: true },
  'i18n.config': {
    defaultLocale: 'zh-CN',
    legalBindingLocales: ['zh-CN', 'en'],
    autoTranslateOnPublish: false,
    dailyCharLimit: 2000000,
    maxCharsPerTask: 200000,
  },
  'fx.config': { refreshMinutes: 10, locked: false, staleAfterCycles: 3 },
  'order.config': {
    mode: 'OFFLINE_CONFIRM',
    maxItems: 20,
    maxQtyPerItem: 99,
    paymentDeadlineDays: 3,
    autoCompleteDays: 15,
    paymentInstructions: text,
    adminNotifyEmails: [],
  },
  'registration.config': {
    paymentDeadlineDays: 7,
    quotaCountsSubmitted: false,
    maxAttachments: 5,
    paymentInstructions: text,
    adminNotifyEmails: [],
  },
  'membership.config': {
    defaultLevelCode: 'REGULAR',
    expiryReminderDays: 30,
    adminNotifyEmails: [],
  },
  'message.config': { adminNotifyEmails: [] },
  'vote.config': {
    anomaly: { ipDailyVotes: 50, ipDistinctUsers: 10, deviceDistinctUsers: 5, newAccountHours: 24 },
  },
  'ranking.config': { officialSortBy: 'LATEST' },
  'upload.limits': Object.fromEntries(
    [
      [
        'CLOUD_BAND_MEDIA',
        [
          'video/mp4',
          'video/quicktime',
          'video/webm',
          'audio/mpeg',
          'audio/mp4',
          'audio/x-m4a',
          'audio/aac',
          'audio/webm',
          'audio/wav',
        ],
        30,
        'PRIVATE',
      ],
      ['MARKET_ASSET', ['application/pdf', 'model/gltf-binary', 'application/json'], 20, 'PRIVATE'],
      [
        'ASSESSMENT_AUDIO',
        ['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/webm', 'audio/wav'],
        20,
        'PRIVATE',
      ],
      [
        'HOMEWORK_MEDIA',
        [
          'video/mp4',
          'video/quicktime',
          'video/webm',
          'audio/mpeg',
          'audio/mp4',
          'audio/x-m4a',
          'audio/aac',
          'audio/webm',
          'audio/wav',
        ],
        200,
        'PRIVATE',
      ],
      [
        'HOMEWORK_FEEDBACK',
        ['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/webm', 'audio/wav'],
        20,
        'PRIVATE',
      ],
      [
        'IM_MEDIA',
        [
          'image/jpeg',
          'image/png',
          'image/webp',
          'audio/mpeg',
          'audio/mp4',
          'audio/x-m4a',
          'audio/aac',
          'audio/webm',
          'audio/wav',
          'video/mp4',
          'video/quicktime',
          'video/webm',
          'application/pdf',
        ],
        50,
        'PRIVATE',
      ],
      ['COMMUNITY_IMAGE', jpeg, 10, 'PRIVATE'],
      ['GEAR_MODEL_3D', ['model/gltf-binary'], 20, 'PUBLIC'],
      ['ORG_PRODUCT_IMAGE', ['image/jpeg', 'image/png', 'image/webp'], 5, 'PUBLIC'],
      [
        'MATCHING_ATTACHMENT',
        ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
        20,
        'PRIVATE',
      ],
      [
        'OPPORTUNITY_ATTACHMENT',
        ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
        20,
        'PRIVATE',
      ],
      ['ORG_INVOICE', ['application/pdf'], 10, 'PRIVATE'],
      ['AVATAR', jpeg, 5, 'PUBLIC'],
      ['VERIFICATION_EVIDENCE', ['application/pdf', ...jpeg.slice(0, 2)], 10, 'PRIVATE'],
      ['YEARBOOK_COVER', jpeg, 10, 'PUBLIC'],
      [
        'REGISTRATION_ATTACHMENT',
        ['application/pdf', ...jpeg.slice(0, 2), xlsx, docx],
        20,
        'PRIVATE',
      ],
      ['CONTENT_IMAGE', [...jpeg, 'image/gif'], 10, 'PUBLIC'],
      ['BANNER_IMAGE', jpeg, 10, 'PUBLIC'],
      ['QR_CODE', jpeg, 2, 'PUBLIC'],
      ['DOCUMENT', ['application/pdf'], 30, 'PUBLIC'],
      ['RESULT_IMPORT', [xlsx], 5, 'PRIVATE'],
      [
        'REGISTRATION_DOCUMENT',
        ['application/pdf', ...jpeg.slice(0, 2), 'audio/mpeg', 'audio/mp4'],
        50,
        'PRIVATE',
      ],
    ].map(([key, mime, mb, bucket]) => [key, { mime, maxBytes: Number(mb) * 1024 * 1024, bucket }]),
  ),
  'notification.config': { channels, smsLocaleByCallingCode: { '+86': 'zh-CN', '*': 'en' } },
  'retention.config': {
    verificationLogDays: 180,
    auditLogDays: 1095,
    pendingUploadHours: 24,
    notificationDays: 365,
    voteIpDaysAfterEnd: 180,
    transactionPiiYears: 3,
    fxSnapshotDays: 30,
  },
  'moderation.config': { sensitiveWords: [] },
};
export const LOCALES = [
  ['zh-CN', '简体中文', 'Simplified Chinese', 'CNY'],
  ['en', 'English', 'English', 'USD'],
  ['zh-TW', '繁體中文', 'Traditional Chinese', 'TWD'],
  ['ja', '日本語', 'Japanese', 'JPY'],
  ['ko', '한국어', 'Korean', 'KRW'],
  ['es', 'Español', 'Spanish', 'EUR'],
  ['fr', 'Français', 'French', 'EUR'],
  ['de', 'Deutsch', 'German', 'EUR'],
  ['ru', 'Русский', 'Russian', 'USD'],
  ['pt', 'Português', 'Portuguese', 'USD'],
  ['it', 'Italiano', 'Italian', 'EUR'],
  ['nl', 'Nederlands', 'Dutch', 'EUR'],
  ['th', 'ไทย', 'Thai', 'USD'],
  ['id', 'Bahasa Indonesia', 'Indonesian', 'USD'],
];
