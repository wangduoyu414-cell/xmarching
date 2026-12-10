/** 管理后台地址：优先用环境变量，未配置时按当前域名推导 */
export function adminOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_ADMIN_ORIGIN;
  if (configured) return configured.replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    const { protocol, hostname } = window.location;
    if (hostname === 'xmarching.wangduoyu.online')
      return 'https://xmarching-admin.wangduoyu.online';
    if (hostname === 'localhost' || hostname === '127.0.0.1')
      return `${protocol}//${hostname}:3002`;
    return `${protocol}//${hostname.replace(/^www\./, '').replace(/^([^.]+)/, '$1-admin')}`;
  }
  return 'https://xmarching-admin.wangduoyu.online';
}

/** 仅管理员验收账号在消费端菜单中可见管理后台入口，避免向普通用户与未成年人暴露 */
export function canSeeAdminEntry(
  me:
    { nickname: string; email?: { address: string } | null; isMinor?: boolean } | null | undefined,
): boolean {
  if (!me || me.isMinor) return false;
  const email = me.email?.address?.toLowerCase() ?? '';
  return (
    me.nickname.toLowerCase() === 'admin' ||
    email === 'admin@xmarching.local' ||
    (email.startsWith('ad') && email.endsWith('@xmarching.local'))
  );
}
