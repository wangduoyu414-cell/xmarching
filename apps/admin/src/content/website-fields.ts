import type { Schemas } from '@xmarching/api-types';
import type { CropOptions } from '@xmarching/image-editor';

export type Value = Schemas['WebsiteValueDto'];
export type Field = Schemas['WebsiteFieldDto'] & {
  fallback?: Value;
  events?: Schemas['WebsiteEventDto'][];
  legacy?: boolean;
  overridden?: boolean;
};
export type Draft = {
  text: string;
  image: { id: string; url: string | null } | null;
  alt: string;
  nodes?: Value['nodes'];
  eventId?: string;
};
export const storyLimitBytes = 96 * 1024;
export function storyBytes(nodes: NonNullable<Value['nodes']>) {
  return new TextEncoder().encode(JSON.stringify(nodes)).byteLength;
}
export function sameStory(left: Value['nodes'], right: Value['nodes']) {
  if (!left || !right) return left === right;
  return (
    left.length === right.length &&
    left.every(({ year, title, text }, index) => {
      const node = right[index];
      return node.year === year && node.title === title && node.text === text;
    })
  );
}

export function publicationMatches(previous: Field, saved: Field) {
  const { draft } = previous;
  if (
    !draft ||
    saved.slot !== previous.slot ||
    saved.version !== previous.version + 1 ||
    saved.draft
  )
    return false;
  if (draft.reset) return !saved.live;
  const live = saved.live;
  if (!live) return false;
  if (draft.fileId) return live.fileId === draft.fileId && live.alt === draft.alt && !!live.url;
  if (draft.nodes) return sameStory(live.nodes, draft.nodes);
  if (draft.eventId) return live.eventId === draft.eventId;
  return !!draft.text && live.text === draft.text;
}
export type WebsiteDeskProps = {
  startAgent?: boolean;
  focus?: 'story' | 'partners' | 'drafts';
  initialGroup?: string;
  initialQuery?: string;
};
export function websiteScope(fields: Field[], focus: WebsiteDeskProps['focus']) {
  if (focus === 'story')
    return fields.filter(({ slot }) =>
      /^(home|about)\.story(Nodes|Title)$|^captions\.(home|about)\.our_story$/.test(slot),
    );
  if (focus === 'partners')
    return fields.filter(({ slot }) =>
      [
        'home.partnerEvent',
        'home.partnersTitle',
        'captions.home.collaborations',
        'home.jinbaoRole',
      ].includes(slot),
    );
  return fields.filter((f) => !f.legacy || f.version > 0);
}

export function websiteDefaults(
  fields: Field[],
  site?: Pick<Schemas['SiteConfigDto'], 'logo' | 'favicon' | 'seo'>,
  events?: Field['events'],
): Field[] {
  const bySlot = new Map(fields.map((f) => [f.slot, f]));
  return fields.map((field) => {
    const { slot, group } = field;
    if (slot === 'home.partnerEvent') return { ...field, events, fallback: { reset: true } };
    if (slot.endsWith('.storyNodes')) {
      const nodes = ['origin', 'y2008', 'y2015', 'y2024', 'y2025'].map((key) => {
        const read = (part: string) => {
          const entry = bySlot.get(group + '.story.' + key + '.' + part);
          return entry?.live?.text ?? entry?.original ?? '';
        };
        return { year: read('year'), title: read('title'), text: read('text') };
      });
      return { ...field, fallback: { nodes } };
    }
    if (/^(home|about)\.story\./.test(slot))
      return { ...field, legacy: true, overridden: !!bySlot.get(group + '.storyNodes')?.live };
    if (!site) return field;
    const asset =
      slot === 'image.meta.favicon' ? site.favicon : slot.endsWith('.logo') ? site.logo : null;
    if (asset?.url) return { ...field, fallback: { url: asset.url, alt: asset.alt } };
    const text =
      slot === 'meta.title'
        ? site.seo.title.trim()
        : slot === 'meta.description'
          ? site.seo.description.trim()
          : '';
    return text ? { ...field, fallback: { text } } : field;
  });
}

export const sections: Record<string, string> = {
  home: '首页',
  design: '网站设计',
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
    /^(image\.home|home\.tile(?:En)?)\.(events|academy|community|experts|about)$/.test(f.slot)
      ? '栏目入口'
      : '',
    fieldLabel(f),
    f.original,
    f.draft?.text,
    f.live?.text,
    f.draft?.alt,
    f.live?.alt,
    f.draft?.fileId,
    f.live?.fileId,
    f.fallback?.text,
    ...[f.draft, f.live, f.fallback].map(
      (value) =>
        value?.nodes?.map((n) => [n.year, n.title, n.text].join(' ')).join(' ') ||
        (value?.eventId && f.events?.find((e) => e.id === value.eventId)?.name),
    ),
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
  const current = field.draft?.reset
    ? field.fallback
    : (field.draft ?? field.live ?? field.fallback);
  return {
    nodes: current?.nodes,
    eventId: current?.eventId,
    text: current?.text ?? field.original,
    image: current?.fileId ? { id: current.fileId, url: current.url ?? null } : null,
    alt: current?.alt ?? '',
  };
}

export function changedField(field: Field, draft: Draft) {
  const baseline = websiteDraft(field);
  if (draft.nodes) return !sameStory(draft.nodes, baseline.nodes);
  if (draft.eventId) return draft.eventId !== baseline.eventId;
  return field.aspect
    ? draft.image?.id !== baseline.image?.id || draft.alt !== baseline.alt
    : draft.text !== baseline.text;
}

export function websitePayload(field: Field, draft: Draft): Schemas['WebsiteWriteDto'] {
  return {
    action: 'save',
    version: field.version,
    ...(draft.nodes
      ? { nodes: draft.nodes }
      : draft.eventId
        ? { eventId: draft.eventId }
        : field.aspect
          ? { fileId: draft.image?.id, alt: draft.alt }
          : { text: draft.text }),
  };
}
