import type { components } from './schema';
type SocialInput = components['schemas']['SocialSettingItemDto'];
export type Platform = SocialInput['platform'];
export type Placement = NonNullable<SocialInput['placements']>[number];
// Stable platform identities; editable account names and labels come from the CMS.
export const platforms = {
  WECHAT_OFFICIAL: ['微信公众号', 'WeChat Official Account'],
  WECHAT_CHANNELS: ['微信视频号', 'WeChat Channels'],
  XIAOHONGSHU: ['小红书', 'Xiaohongshu'],
  DOUYIN: ['抖音', 'Douyin'],
  BILIBILI: ['哔哩哔哩', 'bilibili'],
  WEIBO: ['微博', 'Weibo'],
  KUAISHOU: ['快手', 'Kuaishou'],
  ZHIHU: ['知乎', 'Zhihu'],
  TOUTIAO: ['今日头条', 'Toutiao'],
  YOUTUBE: ['YouTube', 'YouTube'],
  INSTAGRAM: ['Instagram', 'Instagram'],
  FACEBOOK: ['Facebook', 'Facebook'],
  X: ['X', 'X'],
  TIKTOK: ['TikTok', 'TikTok'],
  THREADS: ['Threads', 'Threads'],
  LINKEDIN: ['LinkedIn', 'LinkedIn'],
  PINTEREST: ['Pinterest', 'Pinterest'],
  REDDIT: ['Reddit', 'Reddit'],
  TWITCH: ['Twitch', 'Twitch'],
  TELEGRAM: ['Telegram', 'Telegram'],
  WHATSAPP: ['WhatsApp', 'WhatsApp'],
  LINE: ['LINE', 'LINE'],
  DISCORD: ['Discord', 'Discord'],
  CUSTOM: ['自定义平台', 'Custom platform'],
} as const satisfies Record<Platform, readonly [string, string]>;
export const placements = [
  'QUICK',
  'FOOTER',
  'ABOUT',
  'DETAIL',
] as const satisfies readonly Placement[];
export function platformLabel(code: string, locale: string, label?: string | null) {
  if (label?.trim()) return label.trim();
  return Object.hasOwn(platforms, code)
    ? platforms[code as Platform][locale.startsWith('zh') ? 0 : 1]
    : code;
}
export function markPath(code: string) {
  return (
    '/brand/social/' + (Object.hasOwn(platforms, code) ? code : 'CUSTOM').toLowerCase() + '.svg'
  );
}
export type SocialAccount = components['schemas']['SiteSocialDto'];
export function accountsAt(accounts: readonly SocialAccount[], placement: Placement) {
  return accounts.filter(
    (a) =>
      (a.placements ?? placements).includes(placement) && (a.url || a.qr || a.accountName?.trim()),
  );
}
