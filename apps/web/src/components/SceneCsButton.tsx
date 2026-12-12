'use client';

import { ExternalLink, Headset } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMe } from '@/lib/session';
import type { CSItem } from '@/lib/types';

/**
 * 场景化企业微信客服按钮（WP1.11 / FR-57）：
 * 按 SHOP / TRAINING / COURSE / EVENT / ORG 场景及 targetId 展示带编号的顾问咨询入口。
 * softPrompt 仅对非未成年人且后端允许（softPromptAllowed=true）时轻提示；不承诺客服端一定自动发欢迎语。
 */
export function SceneCsButton({
  items,
  label,
  className = '',
}: {
  items: CSItem[];
  label?: string;
  className?: string;
}) {
  const { me } = useMe();
  const t = useTranslations('cs');
  const item = items.find((c) => Boolean(c.contactUrl));
  if (!item || !item.contactUrl) return null;

  const showSoftPrompt = Boolean(item.softPromptAllowed && !(me?.policyMinor ?? me?.isMinor));

  return (
    <div className={`space-y-1.5 ${className}`.trim()}>
      <a
        href={item.contactUrl}
        target="_blank"
        rel="noreferrer"
        className="btn btn-ghost btn-sm inline-flex items-center gap-1.5"
      >
        <Headset className="size-4 text-navy" aria-hidden="true" />
        <span>{label || `${t('sceneConsult')} · ${item.name}`}</span>
        <ExternalLink className="size-3.5 text-muted" aria-hidden="true" />
      </a>
      {showSoftPrompt && (
        <p className="text-xs leading-relaxed text-muted">{item.autoReply || t('sceneHint')}</p>
      )}
    </div>
  );
}
