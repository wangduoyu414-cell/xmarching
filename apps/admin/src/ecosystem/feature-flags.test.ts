import { describe, expect, it } from 'vitest';
import {
  appendProviderOpenNote,
  FEATURE_REASON_MAX_LENGTH,
  missingProviderLabels,
  missingProvidersText,
  needsProviderConfirm,
  PROVIDER_OPEN_NOTE,
} from './feature-flags';

const row = (patch: Partial<Parameters<typeof needsProviderConfirm>[0]>) => ({
  key: 'misc',
  enabled: false,
  ...patch,
});

describe('missingProvidersText', () => {
  it('按缺的项写人话，中英文各一份', () => {
    expect(missingProvidersText(['IM'], 'zh-CN')).toBe('聊天（IM）');
    expect(missingProvidersText(['COMPANION'], 'zh-CN')).toBe('AI 伴学');
    expect(missingProvidersText(['PAYMENT'], 'zh-CN')).toBe('在线支付');
    expect(missingProvidersText(['IM', 'PAYMENT'], 'zh-CN')).toBe('聊天（IM） / 在线支付');
    expect(missingProvidersText(['IM'], 'en')).toBe('Chat (IM)');
  });

  it('没有缺失项（或服务端没给这个字段）时返回 null，不显示标注', () => {
    expect(missingProvidersText(undefined, 'zh-CN')).toBeNull();
    expect(missingProvidersText([], 'zh-CN')).toBeNull();
    expect(missingProviderLabels(undefined, 'zh-CN')).toEqual([]);
  });
});

describe('needsProviderConfirm', () => {
  it('关着的 im / companion 且硬依赖没接通时要二次确认', () => {
    expect(needsProviderConfirm(row({ key: 'im', missingProviders: ['IM'] }))).toBe(true);
    expect(needsProviderConfirm(row({ key: 'companion', missingProviders: ['COMPANION'] }))).toBe(
      true,
    );
    expect(needsProviderConfirm(row({ key: 'im', missingProviders: ['IM', 'PAYMENT'] }))).toBe(
      true,
    );
  });

  it('market / commercial 只缺 PAYMENT 是软依赖：只标注，不弹确认', () => {
    expect(needsProviderConfirm(row({ key: 'market', missingProviders: ['PAYMENT'] }))).toBe(false);
    expect(needsProviderConfirm(row({ key: 'commercial', missingProviders: ['PAYMENT'] }))).toBe(
      false,
    );
  });

  it('已经开着的、没缺硬依赖的、或缺的项对不上硬依赖的，都不弹', () => {
    expect(needsProviderConfirm(row({ key: 'im', enabled: true, missingProviders: ['IM'] }))).toBe(
      false,
    );
    expect(needsProviderConfirm(row({ key: 'im' }))).toBe(false);
    expect(needsProviderConfirm(row({ key: 'im', missingProviders: ['COMPANION'] }))).toBe(false);
    expect(needsProviderConfirm(row({ key: 'live', missingProviders: ['IM'] }))).toBe(false);
  });
});

describe('appendProviderOpenNote', () => {
  it('需要补注时在理由末尾加一句，不需要时只去掉首尾空白', () => {
    expect(appendProviderOpenNote('先把入口放出来', true)).toBe(
      `先把入口放出来${PROVIDER_OPEN_NOTE}`,
    );
    expect(appendProviderOpenNote('  正常开启  ', false)).toBe('正常开启');
  });

  it('理由里已经有这句时不重复加', () => {
    const reason = `上线准备${PROVIDER_OPEN_NOTE}`;
    expect(appendProviderOpenNote(reason, true)).toBe(reason);
  });

  it('补注后超过 200 字上限时截断理由前半，补注本身保留', () => {
    const out = appendProviderOpenNote('a'.repeat(FEATURE_REASON_MAX_LENGTH), true);
    expect(out).toHaveLength(FEATURE_REASON_MAX_LENGTH);
    expect(out.endsWith(PROVIDER_OPEN_NOTE)).toBe(true);
  });
});
