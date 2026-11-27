export const SOCIAL_PLATFORMS = [
  'WECHAT_OFFICIAL',
  'WECHAT_CHANNELS',
  'XIAOHONGSHU',
  'DOUYIN',
  'BILIBILI',
  'WEIBO',
  'KUAISHOU',
  'ZHIHU',
  'TOUTIAO',
  'YOUTUBE',
  'INSTAGRAM',
  'FACEBOOK',
  'X',
  'TIKTOK',
  'THREADS',
  'LINKEDIN',
  'PINTEREST',
  'REDDIT',
  'TWITCH',
  'TELEGRAM',
  'WHATSAPP',
  'LINE',
  'DISCORD',
  'CUSTOM',
] as const;
export const SOCIAL_PLACEMENTS = ['QUICK', 'FOOTER', 'ABOUT', 'DETAIL'] as const;
export type SocialPlacement = (typeof SOCIAL_PLACEMENTS)[number];

// The first version of /site had only these platform codes and always rendered About and Footer together.
export const LEGACY_SOCIAL_PLATFORMS: ReadonlySet<string> = new Set([
  'WECHAT_OFFICIAL',
  'WECHAT_CHANNELS',
  'WEIBO',
  'DOUYIN',
  'XIAOHONGSHU',
  'BILIBILI',
  'FACEBOOK',
  'INSTAGRAM',
  'X',
  'YOUTUBE',
  'LINE',
  'TIKTOK',
]);
