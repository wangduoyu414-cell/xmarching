import type { components } from '@xmarching/api-types';

export type FeatureFlag = components['schemas']['FeatureFlagDto'];
export type MissingProvider = NonNullable<FeatureFlag['missingProviders']>[number];

/** 服务端对变更理由的长度上限（FeatureFlagInputDto.reason） */
export const FEATURE_REASON_MAX_LENGTH = 200;
/** 硬依赖没接通时打开开关，保存理由末尾自动补的说明 */
export const PROVIDER_OPEN_NOTE = '（外部服务未接通时打开）';

const PROVIDER_LABELS: Record<MissingProvider, readonly [string, string]> = {
  IM: ['聊天（IM）', 'Chat (IM)'],
  COMPANION: ['AI 伴学', 'AI companion'],
  PAYMENT: ['在线支付', 'Online payment'],
};

/**
 * 哪些开关对哪个外部服务是硬依赖。服务端的 FeatureFlagDto 只给 missingProviders，
 * 不区分硬软，所以前端按开关维护这份映射（与 server feature-availability.ts 的 hard 一侧对应）：
 * im/companion 没接通时功能不可用；market/commercial 缺 PAYMENT 只是不能付款，仍可正常打开。
 */
const HARD_PROVIDERS_BY_FEATURE: Partial<Record<string, readonly MissingProvider[]>> = {
  im: ['IM'],
  companion: ['COMPANION'],
};

/** missingProviders 对应的可读名称（按服务端给的顺序） */
export function missingProviderLabels(
  missing: MissingProvider[] | undefined,
  locale: 'zh-CN' | 'en',
): string[] {
  if (!missing?.length) return [];
  const index = locale === 'zh-CN' ? 0 : 1;
  return missing.map((provider) => PROVIDER_LABELS[provider][index]);
}

/** “聊天（IM） / AI 伴学”一串；没有缺失项时返回 null */
export function missingProvidersText(
  missing: MissingProvider[] | undefined,
  locale: 'zh-CN' | 'en',
): string | null {
  const labels = missingProviderLabels(missing, locale);
  return labels.length > 0 ? labels.join(' / ') : null;
}

/**
 * 当前是关的、且硬依赖没接通时点“开启”要先二次确认。
 * 已经开着的（这次是去关闭）不弹；market/commercial 缺 PAYMENT 是软依赖，只标提示不弹。
 */
export function needsProviderConfirm(
  row: Pick<FeatureFlag, 'key' | 'enabled' | 'missingProviders'>,
): boolean {
  if (row.enabled || !row.missingProviders?.length) return false;
  const hard = HARD_PROVIDERS_BY_FEATURE[row.key] ?? [];
  return row.missingProviders.some((provider) => hard.includes(provider));
}

/**
 * 打开硬依赖还没接通的开关时，理由末尾补上 PROVIDER_OPEN_NOTE（写进审计记录）。
 * 补注已在理由里时不重复加；补上后超过服务端 200 字上限时截断理由前半，保住补注本身。
 */
export function appendProviderOpenNote(reason: string, shouldAppend: boolean): string {
  const trimmed = reason.trim();
  if (!shouldAppend || trimmed.includes(PROVIDER_OPEN_NOTE)) return trimmed;
  const combined = `${trimmed}${PROVIDER_OPEN_NOTE}`;
  if (combined.length <= FEATURE_REASON_MAX_LENGTH) return combined;
  return `${trimmed.slice(0, FEATURE_REASON_MAX_LENGTH - PROVIDER_OPEN_NOTE.length)}${PROVIDER_OPEN_NOTE}`;
}
