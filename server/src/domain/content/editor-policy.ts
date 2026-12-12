import { BizException } from '../../common/errors/biz.exception';
import { Principal } from '../auth/sessions';

// These grants are deliberately separate from the existing operational roles.
export const EDITOR_PAGE_KEYS = ['ABOUT_INTRO'] as const;
export const EDITOR_SETTING_KEYS = ['homeHero', 'site.social', 'site.contact'] as const;
export const EDITOR_FIELDS = {
  article: ['version', 'title', 'summary', 'content', 'coverFileId', 'author', 'tags', 'seo'],
  event: ['version', 'name', 'summary', 'description', 'coverFileId'],
  product: ['version', 'name', 'subtitle', 'description', 'images', 'seo'],
} as const;

export function assertEditorFields(
  principal: Principal,
  kind: keyof typeof EDITOR_FIELDS,
  input: object,
  creating = false,
) {
  if (principal.permissions.includes(kind + ':write')) return;
  if (!principal.permissions.includes(kind + ':content')) throw new BizException('FORBIDDEN');
  const allowed: readonly string[] =
    creating && kind === 'article'
      ? [...EDITOR_FIELDS.article, 'slug', 'categoryCode', 'pinned']
      : EDITOR_FIELDS[kind];
  if (creating && (kind !== 'article' || (input as { pinned?: boolean }).pinned !== false))
    throw new BizException('FORBIDDEN');
  const fields = Object.entries(input)
    .filter(([key, value]) => value !== undefined && !allowed.includes(key))
    .map(([key]) => key);
  if (fields.length) throw new BizException('FORBIDDEN', 403, { fields });
}

export function assertPageScope(principal: Principal, key: string, action: 'write' | 'publish') {
  if (principal.permissions.includes('page:' + action)) return;
  if (
    !(EDITOR_PAGE_KEYS as readonly string[]).includes(key) ||
    !principal.permissions.includes(`page:${key}:${action}`)
  )
    throw new BizException('FORBIDDEN');
}

export function assertSettingScope(principal: Principal, key: string, action: 'read' | 'write') {
  if (principal.permissions.includes('setting:' + action)) return;
  if (
    !(EDITOR_SETTING_KEYS as readonly string[]).includes(key) ||
    !principal.permissions.includes('setting:content')
  )
    throw new BizException('FORBIDDEN');
}

export function assertArticleEditable(status: string, permissions: readonly string[]) {
  if (['PUBLISHED', 'SCHEDULED'].includes(status) && !permissions.includes('article:publish'))
    throw new BizException('FORBIDDEN', 403, { reason: 'WITHDRAW_BEFORE_EDITING' });
}

export function assertContentPublishVersion(
  principal: Principal,
  kind: 'article' | 'page',
  actualVersion: number,
  expectedVersion: number | undefined,
) {
  if (expectedVersion === undefined && !principal.permissions.includes(kind + ':write'))
    throw new BizException('VALIDATION_FAILED', 400, [
      { field: 'expectedVersion', message: 'Review the current saved version before publishing' },
    ]);
  if (expectedVersion !== undefined && expectedVersion !== actualVersion)
    throw new BizException('VERSION_CONFLICT', 409, { version: actualVersion });
}
