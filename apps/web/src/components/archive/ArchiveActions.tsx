'use client';

import {
  FollowButton,
  SharePosterButton,
  type FollowTargetType,
  type ShareCardTargetType,
} from '@xmarching/community-ui';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/navigation';
import { publicLoginHref } from '@/lib/public-return';
import { useMe } from '@/lib/session';

/**
 * 档案页统一操作栏（WP1.6 / FR-57）：关注 + 生成分享海报。
 * 用于官网乐团、节目、人物、机构、装备五类档案页。
 */
export function ArchiveActions({
  targetType,
  targetId,
  title,
}: {
  targetType: Extract<FollowTargetType, ShareCardTargetType>;
  targetId: string;
  title: string;
}) {
  const { me } = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations('archive');

  const requireLogin = () => {
    router.push(publicLoginHref(pathname, new URLSearchParams(), ''));
  };

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <FollowButton
        targetType={targetType}
        targetId={targetId}
        authenticated={Boolean(me)}
        onRequireLogin={requireLogin}
        labels={{
          follow: t('follow'),
          following: t('following'),
        }}
      />
      <SharePosterButton
        targetType={targetType}
        targetId={targetId}
        template="ARCHIVE"
        title={title}
        authenticated={Boolean(me)}
        onRequireLogin={requireLogin}
        labels={{
          button: t('sharePoster'),
          modalTitle: t('posterModalTitle'),
          downloadPoster: t('posterSave'),
          copyLink: t('posterCopyLink'),
          copied: t('posterCopied'),
          verifyCodeLabel: t('posterVerifyCode'),
          generating: t('posterGenerating'),
          retry: t('posterRetry'),
          close: t('posterClose'),
          errors: {
            posterBusy: () => t('posterBusy'),
          },
        }}
      />
    </div>
  );
}
