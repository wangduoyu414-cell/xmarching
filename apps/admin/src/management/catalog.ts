import type { Action, Resource } from './Resources';
import type { Bilingual } from '../i18n';
import { isRow, type Row } from './model';

const change = (
  list: string,
  permission: string,
  action: string,
  title: Bilingual,
  states?: string[],
): Action => ({
  title,
  method: 'post',
  route: list + '/{id}/' + action,
  permission,
  allowed: (row) =>
    (!states || states.includes(String(row.status))) &&
    (list !== 'works' ||
      action !== 'publish' ||
      (isRow(row.video) && row.video.status === 'READY')),
});
function catalog(
  list: string,
  write: string,
  columns: string[],
  publishing = false,
  byCode = false,
): Resource {
  return {
    list,
    detail: list + '/{' + (byCode ? 'code' : 'id') + '}',
    write,
    columns,
    actions: publishing
      ? [
          change(list, write, 'publish', ['发布', 'Publish'], ['DRAFT', 'OFFLINE']),
          change(list, write, 'offline', ['下线', 'Take offline'], ['PUBLISHED']),
        ]
      : [],
  };
}
const paymentMethods = new Set(['WECHAT_PAY', 'ALIPAY', 'PAYPAL']);
function enrollmentAction(
  action: string,
  title: Bilingual,
  states: string[],
  fields: string[],
): Action {
  return {
    title,
    route: 'enrollments/{id}/transition',
    method: 'post',
    permission: 'registration:process',
    fields,
    prepare: () => ({ action }),
    allowed: (r) => states.includes(String(r.status)),
  };
}
function orderAction(action: string, title: Bilingual, states: string[], fields: string[]): Action {
  return {
    title,
    route: 'orders/{id}/transition',
    danger: action === 'CANCEL',
    method: 'post',
    permission: 'order:process',
    idempotent: true,
    fields,
    prepare: () => ({ action }),
    allowed: (r) =>
      states.includes(String(r.status)) &&
      (!(action === 'REFUND' || action === 'MARK_PAID') ||
        !paymentMethods.has(String(r.paymentMethod))),
  };
}
export const resources: Record<string, Resource> = {
  '/display/banners': catalog('banners', 'banner:write', [
    'title',
    'position',
    'linkType',
    'enabled',
    'sort',
    'startAt',
    'endAt',
  ]),
  '/display/partners': catalog('partners', 'partner:write', ['name', 'url', 'enabled', 'sort']),
  '/about/stats': catalog('about-stats', 'about:write', ['label', 'value', 'enabled', 'sort']),
  '/about/bases': catalog(
    'bases',
    'about:write',
    ['name', 'region', 'status', 'sort', 'updatedAt'],
    true,
  ),
  '/about/leaders': catalog('leaders', 'about:write', [
    'name',
    'positionLabel',
    'region',
    'regionCode',
    'enabled',
    'sort',
  ]),
  '/about/experts': catalog(
    'experts',
    'expert:write',
    ['name', 'title', 'country', 'featured', 'status', 'sort'],
    true,
  ),
  '/about/specialties': catalog(
    'expert-specialties',
    'expert:write',
    ['name', 'code', 'track', 'enabled', 'sort'],
    false,
    true,
  ),
  '/learning/courses': {
    ...catalog(
      'courses',
      'course:write',
      ['title', 'track', 'level', 'access', 'status', 'sort'],
      true,
    ),
    filters: ['q', 'track', 'level', 'status', 'deleted'],
    labels: { access: ['开通方式', 'Access'] },
    presentation: (r) =>
      isRow(r.learning)
        ? { ...r, access: r.learning.access === 'PAID' ? 'COURSE_PAID' : r.learning.access }
        : r,
    omitEdit: (r) => (isRow(r.learning) ? ['access'] : []),
  },
  '/learning/enrollments': {
    list: 'enrollments',
    detail: 'enrollments/{id}',
    write: 'registration:process',
    columns: [
      'no',
      'contactName',
      'participantCount',
      'status',
      'refundStatus',
      'refundAmountBase',
      'submittedAt',
    ],
    labels: {
      refundAmountBase: ['退款金额', 'Refund amount'],
      refundReference: ['线下退款流水号', 'Offline receipt number'],
    },
    filters: ['q', 'status', 'refundStatus', 'articleId'],
    actions: [
      enrollmentAction('APPROVE', ['审核通过', 'Approve'], ['SUBMITTED'], []),
      enrollmentAction('REJECT', ['驳回', 'Reject'], ['SUBMITTED', 'AWAITING_PAYMENT'], ['reason']),
      enrollmentAction(
        'CONFIRM_PAYMENT',
        ['登记收款', 'Record payment'],
        ['AWAITING_PAYMENT'],
        ['paymentMethod', 'paymentRemark'],
      ),
      enrollmentAction(
        'CANCEL',
        ['取消报名', 'Cancel'],
        ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED'],
        ['reason'],
      ),
      {
        title: ['核销线下退款', 'Record offline refund'],
        method: 'post',
        route: 'enrollments/{id}/refund',
        permission: 'registration:process',
        allowed: (row) =>
          row.status === 'CANCELLED' &&
          row.refundStatus === 'REFUND_PENDING' &&
          Number(row.refundAmountBase) > 0,
      },
    ],
  },
  '/settings/customer-services': catalog('customer-services', 'cs:write', [
    'name',
    'serviceUrl',
    'scenes',
    'languages',
    'email',
    'enabled',
    'sort',
  ]),
  '/settings/locales': catalog(
    'locales',
    'setting:write',
    ['nativeName', 'code', 'defaultCurrency', 'fallbackChain', 'enabled', 'sort'],
    false,
    true,
  ),
  '/settings/currencies': catalog(
    'currencies',
    'setting:write',
    ['code', 'name', 'symbol', 'exponent', 'roundingUnit', 'enabled'],
    false,
    true,
  ),
  '/settings/countries': catalog(
    'countries',
    'setting:write',
    ['name', 'code', 'callingCode', 'lat', 'lng', 'enabled'],
    false,
    true,
  ),
  '/settings/glossary': catalog('glossary-terms', 'setting:write', [
    'term',
    'sourceLocale',
    'translations',
    'enabled',
  ]),
  '/settings/notification-templates': {
    ...catalog('notification-templates', 'notification_template:write', [
      'key',
      'channel',
      'locale',
      'subject',
      'enabled',
    ]),
    filters: ['key', 'channel', 'locale'],
    actions: [
      {
        title: ['发送测试', 'Send test'],
        route: 'notification-templates/{id}/test',
        method: 'post',
        permission: 'notification_template:write',
      },
    ],
  },
  '/shop/categories': catalog('product-categories', 'product:write', [
    'name',
    'slug',
    'enabled',
    'sort',
  ]),
  '/shop/products': {
    ...catalog('products', 'product:write', ['name', 'slug', 'categoryId', 'status', 'updatedAt']),
    filters: ['q', 'status', 'categoryId', 'deleted'],
    actions: [
      change(
        'products',
        'product:write',
        'on-sale',
        ['上架', 'Put on sale'],
        ['DRAFT', 'OFF_SALE'],
      ),
      change('products', 'product:write', 'off-sale', ['下架', 'Take off sale'], ['ON_SALE']),
    ],
  },
  '/orders': {
    list: 'orders',
    detail: 'orders/{id}',
    labels: {
      shippingFeeBase: ['运费', 'Shipping fee'],
      subtotalBase: ['商品金额', 'Subtotal'],
      contact: ['联系人', 'Contact'],
      shipping: ['收货信息', 'Delivery address'],
      display: ['显示金额', 'Display amount'],
      timeline: ['订单进度', 'Timeline'],
      customerServices: ['客服', 'Support'],
      restocked: ['已回补库存', 'Restocked'],
    },
    write: 'order:process',
    exports: 'order:export',
    columns: ['orderNo', 'user', 'status', 'paymentRoute', 'totalBase', 'paidAt', 'createdAt'],
    filters: ['q', 'status', 'from', 'to', 'paymentMethod'],
    actions: [
      orderAction(
        'CONFIRM',
        ['确认及核运费', 'Confirm shipping fee'],
        ['PENDING_CONFIRM'],
        ['shippingFeeBase', 'adminRemark'],
      ),
      orderAction('SHIP', ['登记发货', 'Ship order'], ['PAID'], ['shipping']),
      orderAction('COMPLETE', ['确认收货', 'Complete'], ['SHIPPED'], []),
      orderAction(
        'CANCEL',
        ['取消订单', 'Cancel order'],
        ['PENDING_CONFIRM', 'AWAITING_PAYMENT'],
        ['reason'],
      ),
    ],
  },
  '/members/users': {
    list: 'users',
    detail: 'users/{id}',
    exports: 'user:export',
    columns: ['nickname', 'realName', 'status', 'phoneMasked', 'emailMasked', 'isMember'],
    filters: ['q', 'status', 'country', 'isMinor', 'isMember', 'from', 'to'],
    actions: [
      {
        title: ['停用账号', 'Disable account'],
        route: 'users/{id}/status',
        method: 'patch',
        permission: 'user:manage',
        fields: ['reason'],
        prepare: () => ({ status: 'DISABLED' }),
        allowed: (r) => r.status === 'ACTIVE',
      },
      {
        title: ['启用账号', 'Enable account'],
        route: 'users/{id}/status',
        method: 'patch',
        permission: 'user:manage',
        fields: ['reason'],
        prepare: () => ({ status: 'ACTIVE' }),
        allowed: (r) => r.status === 'DISABLED',
      },
      {
        title: ['修改联系方式', 'Change contact'],
        route: 'users/{id}/contact',
        method: 'put',
        permission: 'user:manage',
        allowed: (r) => r.status === 'ACTIVE' || r.status === 'DISABLED',
      },
      {
        title: ['注销所有会话', 'Revoke sessions'],
        route: 'users/{id}/sessions/revoke',
        method: 'post',
        permission: 'user:manage',
      },
    ],
  },
  '/review/teams': catalog(
    'teams',
    'team:write',
    ['name', 'country', 'type', 'status', 'sort'],
    true,
  ),
  '/review/works': catalog(
    'works',
    'work:write',
    ['title', 'seasonId', 'video', 'status', 'featured', 'updatedAt'],
    true,
  ),
  '/review/votes': {
    ...catalog('vote-campaigns', 'vote:write', ['title', 'status', 'startAt', 'endAt', 'sort']),
    actions: [
      change('vote-campaigns', 'vote:write', 'publish', ['发布投票', 'Publish voting'], ['DRAFT']),
      change(
        'vote-campaigns',
        'vote:write',
        'cancel',
        ['取消投票', 'Cancel voting'],
        ['DRAFT', 'PUBLISHED'],
      ),
    ],
  },
  '/newsletter': {
    list: 'newsletter-subscribers',
    exports: 'newsletter:export',
    columns: ['email', 'locale', 'status', 'source', 'confirmedAt', 'unsubscribedAt'],
    filters: ['q', 'status', 'locale'],
  },
  '/settings/files': {
    list: 'files',
    detail: 'files/{id}',
    write: 'file:write',
    columns: ['name', 'purpose', 'mime', 'size', 'visibility', 'status'],
    filters: ['purpose', 'status', 'q'],
    actions: [
      {
        title: ['获取限时链接', 'Get temporary link'],
        route: 'files/{id}/url',
        method: 'get',
        permission: 'file:read',
        result: true,
        allowed: (r) => r.visibility === 'PRIVATE' && r.purpose !== 'RESULT_IMPORT',
      },
      {
        title: ['获取导入文件链接', 'Get import link'],
        route: 'files/{id}/url',
        method: 'get',
        permission: 'result:write',
        result: true,
        allowed: (r) => r.visibility === 'PRIVATE' && r.purpose === 'RESULT_IMPORT',
      },
    ],
  },
  '/settings/translations': {
    list: 'translations/overview',
    columns: ['title', 'entityType', 'status', 'updatedAt'],
    filters: ['locale', 'entityType', 'status'],
  },
};
export const skuResource: Resource = {
  list: 'products/{productId}/skus',
  detail: 'products/{productId}/skus/{id}',
  write: 'product:write',
  columns: ['skuCode', 'specValues', 'priceBase', 'stock', 'enabled'],
  actions: [
    {
      title: ['调整库存', 'Adjust stock'],
      route: 'product-skus/{id}/stock-adjust',
      method: 'post',
      permission: 'inventory:adjust',
      idempotent: true,
    },
  ],
};
export const voteItems: Resource = {
  list: 'vote-campaigns/{id}/items',
  detail: 'vote-campaigns/{id}/items/{itemId}',
  write: 'vote:write',
  columns: ['teamId', 'workId', 'sort', 'voteCount', 'flaggedCount'],
};
export const lessonResource: Resource = {
  list: 'lessons',
  detail: 'lessons/{id}',
  write: 'course:write',
  columns: ['title', 'video', 'freePreview', 'sort', 'updatedAt'],
  filters: ['videoStatus', 'deleted'],
  createPreset: (filters) => ({ courseId: filters.courseId }),
};
export const seasonDocuments: Resource = {
  list: 'seasons/{seasonId}/documents',
  detail: 'seasons/{seasonId}/documents/{id}',
  write: 'event:write',
  columns: ['title', 'fileId', 'sort', 'updatedAt'],
};
function moderation(kind: string, title: Bilingual, allowed: (row: Row) => boolean): Action {
  return {
    title,
    method: 'post',
    route: 'vote-records/' + kind,
    permission: 'vote:moderate',
    prepare: (r) => ({ ids: [r.id] }),
    fields: kind === 'flag' ? ['reason'] : [],
    allowed,
  };
}
export const voteRecords: Resource = {
  list: 'vote-campaigns/{id}/records',
  columns: ['voteDate', 'userId', 'status', 'flagReason', 'reviewedAt'],
  filters: ['status', 'userId', 'date'],
  actions: [
    moderation('flag', ['标记可疑', 'Flag vote'], (r) => r.status === 'VALID'),
    moderation('invalidate', ['作废选票', 'Invalidate vote'], (r) => r.status === 'FLAGGED'),
    moderation(
      'restore',
      ['恢复有效', 'Restore vote'],
      (r) => r.status === 'FLAGGED' || r.status === 'INVALIDATED',
    ),
  ],
};
