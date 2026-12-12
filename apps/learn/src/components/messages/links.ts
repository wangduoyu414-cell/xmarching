/** 学堂通知包含官网路径和学堂路径，均按同源根路径打开。 */
export function notificationHref(link: string | null | undefined, locale: string) {
  if (
    !link?.startsWith('/') ||
    link.startsWith('//') ||
    link.includes('\\') ||
    Array.from(link).some((c) => c.charCodeAt(0) < 32)
  )
    return null;
  if (/^\/(?:learn|zh-cn|zh-tw|en|ja|ko|es|fr|de)(?:[/?#]|$)/i.test(link)) return link;
  return '/' + locale + link;
}

/** 这些旧地址曾写入用户通知，无法通过更新发信端修复。返回学堂内路径，由 Next 添加 /learn。 */
export function legacyDestination(segments: string[]): string | null {
  if (!segments.every((s) => /^[a-zA-Z0-9_-]+$/.test(s))) return null;
  const [scope, id, action] = segments;
  const path = segments.join('/');
  switch (path) {
    case 'alumni':
      return '/me/alumni';
    case 'me/inquiries':
      return '/events';
    case 'market/licenses':
      return '/market#licenses';
    case 'market/consents':
      return '/children';
  }
  if (segments.length === 2 && scope === 'applications') return '/opportunities?tab=applied';
  if (
    segments.length === 3 &&
    scope === 'deals' &&
    ['delivery', 'completed', 'cancel'].includes(action!)
  )
    return '/deals/' + id;
  if (segments.length === 3 && scope === 'community') {
    if (id === 'clinics') return '/clinics/' + action;
    if (id === 'questions') return '/community/q/' + action;
    if (id === 'moderation') return '/me/moderation#' + action;
  }
  if (segments.length === 4 && scope === 'teams' && action === 'checklists')
    return '/events?teamId=' + id;
  return null;
}
