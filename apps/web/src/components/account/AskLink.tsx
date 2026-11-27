'use client';
import { useTranslations } from 'next-intl';
import { useSite } from '../providers/AppProviders';
import { Link } from '@/i18n/navigation';
export function AskLink({
  type,
  id,
  name,
}: {
  type: 'EVENT' | 'ARTICLE' | 'PRODUCT' | 'ORDER' | 'REGISTRATION';
  id: string;
  name: string;
}) {
  const t = useTranslations('accountTools'),
    site = useSite();
  if (!site.features.messages) return null;
  const q = new URLSearchParams({ type, ref: id, name });
  return (
    <Link
      className="my-3 inline-block font-medium text-navy underline decoration-brass"
      href={'/me/messages?' + q}
    >
      {t('ask')}
    </Link>
  );
}
