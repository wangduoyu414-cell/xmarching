import { BizException } from '../../common/errors/biz.exception';
import type { Principal } from '../auth/sessions';
import type { CatalogQuery, CatalogRow, CatalogType } from './catalog';

const rules = {
  BANNER: { permission: 'banner', fields: ['title', 'subtitle', 'imagePc', 'imageMobile', 'sort'] },
  PARTNER: { permission: 'partner', fields: ['name', 'logoFileId', 'sort'] },
  ABOUT_STAT: { permission: 'about', fields: ['label', 'value'] },
  BASE: {
    permission: 'about',
    fields: ['name', 'summary', 'content', 'address', 'coverFileId', 'gallery'],
  },
  LEADER: { permission: 'about', fields: ['bio', 'avatarFileId'] },
  EXPERT: { permission: 'expert', fields: ['title', 'bio', 'photoFileId'] },
} satisfies Partial<Record<CatalogType, { permission: string; fields: string[] }>>;

type DisplayType = keyof typeof rules;
const display = (type: CatalogType): type is DisplayType => Object.hasOwn(rules, type);
function restricted(type: DisplayType, p: Principal, action: 'read' | 'write') {
  if (p.permissions.includes(rules[type].permission + ':' + action)) return false;
  if (!p.permissions.includes('catalog:content')) throw new BizException('FORBIDDEN');
  return true;
}

// The daily desk may adjust existing display records only. Deleted and unpublished
// material, publication switches, identity, external links and scheduling stay with operators.
export function displayQuery(type: DisplayType, q: CatalogQuery, p: Principal): CatalogQuery {
  if (!restricted(type, p, 'read')) return q;
  if (q.deleted) throw new BizException('FORBIDDEN');
  if (type === 'BANNER') return { ...q, enabled: true, active: true };
  return type === 'EXPERT' || type === 'BASE'
    ? { ...q, status: 'PUBLISHED' }
    : { ...q, enabled: true };
}

export function assertDisplayPatch(
  type: CatalogType,
  input: object,
  p: Principal,
  old: CatalogRow | null,
) {
  if (!display(type) || !restricted(type, p, 'write')) return false;
  const now = new Date();
  if (
    type === 'BANNER' &&
    ((old?.startAt instanceof Date && old.startAt > now) ||
      (old?.endAt instanceof Date && old.endAt <= now))
  )
    throw new BizException('FORBIDDEN');
  const fields = Object.keys(input).filter(
    (key) => key !== 'version' && Reflect.get(input, key) !== undefined,
  );
  if (
    !old ||
    old.deletedAt ||
    (type === 'EXPERT' || type === 'BASE' ? old.status !== 'PUBLISHED' : old.enabled !== true) ||
    !fields.length ||
    fields.some((key) => !rules[type].fields.includes(key)) ||
    (type === 'BANNER' &&
      old.linkType === 'EVENT' &&
      fields.some((key) => key === 'title' || key === 'subtitle'))
  ) {
    throw new BizException('FORBIDDEN');
  }
  if (
    fields.some(
      (key) => key.endsWith('FileId') || ['imagePc', 'imageMobile', 'gallery'].includes(key),
    ) &&
    !p.permissions.some((key) => key === 'file:content' || key === 'file:write')
  )
    throw new BizException('FORBIDDEN');
  return true;
}

// Only IDs already attached to this locked record survive a handoff between editors.
export function displayImages(type: CatalogType, old: CatalogRow | null): string[] {
  if (!old || !display(type)) return [];
  if (type === 'BANNER')
    return ['imagePc', 'imageMobile'].flatMap((key) =>
      Object.values((old[key] ?? {}) as Record<string, string>),
    );
  return [
    old.photoFileId,
    old.avatarFileId,
    old.coverFileId,
    old.logoFileId,
    ...(Array.isArray(old.gallery) ? old.gallery : []),
  ].filter((v): v is string => typeof v === 'string');
}
