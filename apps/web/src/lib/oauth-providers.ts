export const providers = {
  WECHAT_OPEN: 'wechatLogin',
  WECHAT_MP: 'wechatLogin',
  QQ: 'qqLogin',
  GOOGLE: 'googleLogin',
  APPLE: 'appleLogin',
} as const;
export type Provider = keyof typeof providers;
