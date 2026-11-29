import { BadgeCheck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { oneOf } from '@/lib/archive';
import type { Post } from '@/lib/types';

const PERSONAS = [
  'STUDENT',
  'PARENT',
  'TEACHER',
  'COACH',
  'CHOREOGRAPHER',
  'ARRANGER',
  'PERFORMER',
  'EXPERT',
  'JUDGE',
  'ORG_MEMBER',
  'ENTHUSIAST',
] as const;

/**
 * 身份条（09 §10“标志性的界面元素都承担功能”）：发帖时的显示名和身份，认证过的带认证标记。
 * 用的是发帖那一刻的身份快照，后来改了身份也不会改写旧帖。
 */
export async function IdentityLine({ snapshot }: { snapshot: Post['personaSnapshot'] }) {
  const t = await getTranslations('qa');
  const verified = snapshot.verificationStatus === 'VERIFIED';
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span className="font-semibold text-ink">{snapshot.displayName}</span>
      {oneOf(PERSONAS, snapshot.persona) && (
        <span className="rounded-btn border border-navy/30 px-1.5 text-xs font-semibold text-navy">
          {t(`persona.${snapshot.persona}`)}
        </span>
      )}
      {verified && (
        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-lv-deep">
          <BadgeCheck aria-hidden="true" className="size-3.5" />
          {t('verified')}
        </span>
      )}
    </span>
  );
}
