/** 单页与协议的 key（后端 pages 表）↔ 官网地址 /legal/{slug} */
export const LEGAL_PAGES = {
  USER_AGREEMENT: 'user-agreement',
  PRIVACY_POLICY: 'privacy-policy',
  LEGAL_NOTICE: 'legal-notice',
  COOKIE_POLICY: 'cookie-policy',
  MEMBERSHIP_NOTICE: 'membership-notice',
  ID_INFO_NOTICE: 'id-info-notice',
  GUARDIAN_NOTICE: 'guardian-notice',
} as const;

export type LegalKey = keyof typeof LEGAL_PAGES;

/** 标题条里的英文小标题 */
export const LEGAL_ENGLISH: Record<LegalKey, string> = {
  USER_AGREEMENT: 'User Agreement',
  PRIVACY_POLICY: 'Privacy Policy',
  LEGAL_NOTICE: 'Legal Notice',
  COOKIE_POLICY: 'Cookie Policy',
  MEMBERSHIP_NOTICE: 'Membership Notice',
  ID_INFO_NOTICE: 'ID Information Notice',
  GUARDIAN_NOTICE: 'Guardian Notice',
};
export type LegalSlug = (typeof LEGAL_PAGES)[LegalKey];

export function legalHref(key: string): string {
  const slug = (LEGAL_PAGES as Record<string, string>)[key];
  return slug ? `/legal/${slug}` : '/legal/user-agreement';
}

/** 单页 key 对应的官网地址：协议类在 /legal 下，联盟介绍是“关于我们”页；没有单独页面的返回 null */
export function pagePath(key: string): string | null {
  if (key === 'ABOUT_INTRO') return '/about';
  const slug = (LEGAL_PAGES as Record<string, string>)[key];
  return slug ? `/legal/${slug}` : null;
}

export function legalKeyOf(slug: string): LegalKey | null {
  const entry = Object.entries(LEGAL_PAGES).find(([, value]) => value === slug);
  return entry ? (entry[0] as LegalKey) : null;
}
