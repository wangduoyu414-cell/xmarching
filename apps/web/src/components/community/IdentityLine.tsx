import { IdentityBar, isPersonaKey } from '@xmarching/community-ui';
import { getTranslations } from 'next-intl/server';
import type { Post } from '@/lib/types';

/**
 * 身份条（09 §10“标志性的界面元素都承担功能”）：发帖时的显示名和身份，认证过的带认证标记。
 * 用的是发帖那一刻的身份快照，后来改了身份也不会改写旧帖。
 */
export async function IdentityLine({ snapshot }: { snapshot: Post['personaSnapshot'] }) {
  const t = await getTranslations('qa');
  const personaLabel = isPersonaKey(snapshot.persona) ? t(`persona.${snapshot.persona}`) : null;
  return (
    <IdentityBar
      displayName={snapshot.displayName}
      persona={snapshot.persona}
      personaLabel={personaLabel}
      verified={snapshot.verificationStatus === 'VERIFIED'}
      verifiedLabel={t('verified')}
    />
  );
}
