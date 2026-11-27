import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { AppLocale } from '@/i18n/routing';
import { MyMessages } from '@/components/account/MyMessages';
type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ type?: string; ref?: string; name?: string }>;
};
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'me' });
  return { title: t('messages') };
}
export default async function MessagesPage({ params, searchParams }: Props) {
  setRequestLocale((await params).locale);
  const { type, ref, name } = await searchParams;
  const types = ['ARTICLE', 'EVENT', 'PRODUCT', 'REGISTRATION', 'ORDER'] as const;
  const kind = types.find((t) => t === type),
    context =
      kind && ref && ref.length <= 26
        ? { type: kind, id: ref, name: (name ?? '').slice(0, 200) }
        : undefined;
  return <MyMessages context={context} />;
}
