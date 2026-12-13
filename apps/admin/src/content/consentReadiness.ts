import type { Bilingual } from '../i18n';

const groups = [
  { name: ['账号注册', 'Registration'], keys: ['USER_AGREEMENT', 'PRIVACY_POLICY'] },
  { name: ['会员登记', 'Membership'], keys: ['MEMBERSHIP_NOTICE', 'ID_INFO_NOTICE'] },
  { name: ['监护人同意', 'Guardian consent'], keys: ['GUARDIAN_NOTICE'] },
] as const;
type ConsentKey = (typeof groups)[number]['keys'][number];
const names: Record<ConsentKey, Bilingual> = {
  USER_AGREEMENT: ['用户协议', 'User agreement'],
  PRIVACY_POLICY: ['隐私政策', 'Privacy policy'],
  MEMBERSHIP_NOTICE: ['会员登记须知', 'Membership notice'],
  ID_INFO_NOTICE: ['证件信息处理告知书', 'ID information notice'],
  GUARDIAN_NOTICE: ['监护人告知书', 'Guardian notice'],
};

export function consentReadiness(
  pages: {
    key: string;
    currentVersion: number;
    publishedAt: string | null;
    hasPublishedSnapshot?: boolean;
  }[],
) {
  return groups.map(({ name, keys }) => {
    const items = keys.map((key) => {
      const page = pages.find((row) => row.key === key);
      const problem: Bilingual | undefined = !page
        ? ['缺少页面', 'Page missing']
        : !page.publishedAt || page.currentVersion < 1
          ? ['未发布', 'Unpublished']
          : !page.hasPublishedSnapshot
            ? ['缺少当前发布快照', 'Current snapshot missing']
            : undefined;
      return { key, name: names[key], page, problem };
    });
    return { name, items, blocked: items.some((item) => item.problem) };
  });
}
