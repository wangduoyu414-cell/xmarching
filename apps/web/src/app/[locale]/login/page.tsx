import { safeRedirect } from '@/lib/account-rules';
import { loginSection } from '@/lib/public-return';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthCard } from '@/components/account/AuthCard';
import { LoginForm } from '@/components/account/LoginForm';
import type { AppLocale } from '@/i18n/routing';
import { alternateLanguages } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ from?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'account' });
  return {
    title: t('login'),
    alternates: { languages: alternateLanguages('/login') },
    robots: { index: false },
  };
}

export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('account');
  const nav = await getTranslations('nav');
  const from = safeRedirect((await searchParams).from);
  const section = loginSection(from);
  const subtitle = section ? t('loginReturn', { section: nav(section) }) : t('loginSubtitle');
  return (
    <AuthCard formation title={t('loginTitle')} subtitle={subtitle}>
      <LoginForm from={from} />
    </AuthCard>
  );
}
