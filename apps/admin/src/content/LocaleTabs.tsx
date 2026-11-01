import { Badge, Tabs, Tooltip, type BadgeProps } from 'antd';
import { useI18n } from '../i18n';
import type { ContentLocale, TranslationStatus } from './content';

const STATUS_BADGE: Record<TranslationStatus, BadgeProps['status']> = {
  MISSING: 'default',
  MACHINE: 'warning',
  REVIEWED: 'success',
  OUTDATED: 'error',
};

/** 内容编辑页顶部的语言切换；非默认语言旁边标出译文状态 */
export function LocaleTabs({
  locales,
  value,
  onChange,
  status,
}: {
  locales: ContentLocale[];
  value: string;
  onChange: (code: string) => void;
  status?: Record<string, TranslationStatus>;
}) {
  const { t } = useI18n();
  return (
    <Tabs
      activeKey={value}
      onChange={onChange}
      items={locales.map((locale) => {
        const state = status?.[locale.code];
        return {
          key: locale.code,
          label: locale.isDefault ? (
            <span>
              {locale.name}
              <span style={{ marginLeft: 6, color: '#8c8c8c', fontSize: 12 }}>
                {t('content.defaultLocale')}
              </span>
            </span>
          ) : (
            <Tooltip title={state ? t(`content.translation.${state}`) : undefined}>
              <span>
                {state && <Badge status={STATUS_BADGE[state]} style={{ marginRight: 6 }} />}
                {locale.name}
              </span>
            </Tooltip>
          ),
        };
      })}
    />
  );
}
