/** 管理后台地址：优先用环境变量，未配置时按当前域名推导 */
export function adminOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_ADMIN_ORIGIN;
  if (configured) return configured.replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    const { protocol, hostname } = window.location;
    if (hostname === 'xmarching.wangduoyu.online') return 'https://xmarching-admin.wangduoyu.online';
    if (hostname === 'localhost' || hostname === '127.0.0.1')
      return `${protocol}//${hostname}:3002`;
    return `${protocol}//${hostname.replace(/^www\./, '').replace(/^([^.]+)/, '$1-admin')}`;
  }
  return 'https://xmarching-admin.wangduoyu.online';
}
