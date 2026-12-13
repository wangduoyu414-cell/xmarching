import type { Schemas } from '@xmarching/api-types';
import type { CropOptions } from '@xmarching/image-editor';

export type Field = Schemas['WebsiteFieldDto'];
export type Value = Schemas['WebsiteValueDto'];
export type Draft = { text: string; image: { id: string; url: string | null } | null; alt: string };

export const sections: Record<string, string> = {
  home: '首页',
  about: '关于我们',
  captions: '英文副标',
  learning: '了解学堂',
  education: '教育与基地',
  event: '赛事与赛季',
  experts: '名人堂',
  community: '社区',
  review: '赛季回顾',
  shop: '文创',
  nav: '导航',
  footer: '页脚',
  meta: '分享与搜索摘要',
  status: '提示与插图',
  pages: '页面标题',
  search: '搜索',
  membership: '会员',
  account: '账号',
  accountMobile: '移动端账号',
  socialHub: '官方社媒',
  qa: '问答',
  cs: '客服',
  archive: '档案',
  gear: '装备',
  editorial: '关联内容',
  opportunity: '机会',
  knowledge: '知识库',
  sponsor: '合作',
  clinics: '看片会',
  yearbook: '年鉴',
  eventExtras: '赛事补充',
  registration: '报名',
  tasks: '待办',
  intake: '入团',
  onlinePay: '支付',
  form: '表单',
  errors: '错误提示',
  me: '个人中心',
  legal: '协议提示',
  orders: '订单',
  userMessages: '消息',
  accountTools: '账号工具',
  enroll: '活动报名',
  verify: '证书',
  rules: '规则',
  inquirySummary: '咨询',
  confirm: '确认提示',
};

const order = Object.keys(sections);

export function groupCounts(fields: Field[]) {
  const counts = new Map<string, number>();
  for (const { group } of fields) counts.set(group, 1 + (counts.get(group) ?? 0));
  const index = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return [...counts].sort(([a], [b]) => index(a) - index(b));
}

export function fieldLabel(field: Field) {
  if (field.aspect || field.label.includes(' · ')) return field.label;
  const key = field.slot;
  const prefix = key.includes('.story.')
    ? '联盟故事 · '
    : key.includes('.door.')
      ? '栏目卡片 · '
      : key.startsWith('home.hero')
        ? '看台首屏 · '
        : key.startsWith('home.base')
          ? '基地 · '
          : '';
  return prefix + field.label;
}

export function matchesContent(f: Field, query: string, kind: string) {
  if (
    (kind === 'image' && !f.aspect) ||
    (kind === 'text' && f.aspect) ||
    (kind === 'draft' && !f.draft) ||
    (kind === 'live' && !f.live) ||
    (kind === 'original' && (f.draft || f.live))
  )
    return false;
  if (!query.trim()) return true;
  const content = [
    sections[f.group],
    f.slot,
    fieldLabel(f),
    f.original,
    f.draft?.text,
    f.live?.text,
    f.draft?.alt,
    f.live?.alt,
    f.draft?.fileId,
    f.live?.fileId,
  ]
    .join(' ')
    .toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => content.includes(word));
}

export function pictureLayout(field: Field) {
  const photo = /^image\.education\.photo(?!Plaque)/.test(field.slot);
  const cover =
    photo ||
    /^image\.(home\.(events|academy|community|experts|about)|event\.\w+|review\.poster|learning\.[A-Z_]+)$/.test(
      field.slot,
    );
  const aspect = photo ? '4 / 5' : field.aspect;
  const ratios: Record<string, CropOptions['ratio']> = {
    '1 / 1': '1:1',
    '4 / 5': '4:5',
    '16 / 10': '16:10',
    '16 / 9': '16:9',
    '4 / 3': '4:3',
    '3 / 1': '3:1',
  };
  return {
    fit: cover ? ('cover' as const) : ('contain' as const),
    aspect,
    ratio: cover && aspect ? ratios[aspect] : ('source' as const),
  };
}

export function websiteDraft(field: Field): Draft {
  const current = field.draft ?? field.live;
  return {
    text: current?.text ?? field.original,
    image: current?.fileId ? { id: current.fileId, url: current.url ?? null } : null,
    alt: current?.alt ?? '',
  };
}

export function changedField(field: Field, draft: Draft) {
  const baseline = websiteDraft(field);
  return field.aspect
    ? draft.image?.id !== baseline.image?.id || draft.alt !== baseline.alt
    : draft.text !== baseline.text;
}

export function websitePayload(field: Field, draft: Draft): Schemas['WebsiteWriteDto'] {
  return {
    action: 'save',
    version: field.version,
    ...(field.aspect ? { fileId: draft.image?.id, alt: draft.alt } : { text: draft.text }),
  };
}
