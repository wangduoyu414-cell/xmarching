import type { Bilingual } from '../i18n';
import type { Row } from '../management/model';
export const displayCatalog = {
  banners: {
    name: ['焦点轮播', 'Banners'],
    page: '/',
    impact: [
      '首页轮播，赛事标题自动同步',
      'Homepage carousel, linked event titles sync automatically',
    ],
    fields: ['title', 'subtitle', 'imagePc', 'imageMobile', 'sort'],
  },
  partners: {
    name: ['合作方标志', 'Partners'],
    page: '/',
    impact: ['首页合作与交流，外链由运营人员核对', 'Homepage partners, URL managed by operators'],
    fields: ['name', 'logoFileId', 'sort'],
  },
  experts: {
    name: ['名人堂', 'Hall of fame'],
    page: '/experts',
    impact: [
      '名人堂及推荐人物，任职与报道独立保留',
      'Public profiles and features, roles and articles remain separate',
    ],
    fields: ['title', 'photoFileId', 'bio'],
  },
  leaders: {
    name: ['中国区人物', 'Regional leaders'],
    page: '/about',
    impact: ['关于我们的中国区人物，任职由运营人员核对', 'About page, roles managed by operators'],
    fields: ['avatarFileId', 'bio'],
  },
  bases: {
    name: ['基地档案', 'Training bases'],
    page: '/about',
    impact: [
      '基地名录和详情，首页及教育页图片单独维护',
      'Base details, homepage and education photos are separate',
    ],
    fields: ['name', 'summary', 'coverFileId', 'content', 'address', 'gallery'],
  },
  'about-stats': {
    name: ['联盟数字', 'Alliance statistics'],
    page: '/about',
    impact: ['关于我们数据展示，请核对数字来源', 'Public statistics, verify the source'],
    fields: ['label', 'value'],
  },
} satisfies Record<string, { name: Bilingual; page: string; impact: Bilingual; fields: string[] }>;
export type DisplayKey = keyof typeof displayCatalog;
export function displayFields(resource: DisplayKey, row: Row, upload: boolean) {
  return displayCatalog[resource].fields.filter(
    (field) =>
      !(
        resource === 'banners' &&
        row.linkType === 'EVENT' &&
        ['title', 'subtitle'].includes(field)
      ) &&
      (upload ||
        !(field.endsWith('FileId') || ['imagePc', 'imageMobile', 'gallery'].includes(field))),
  );
}
