import { FileText, Shield } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { RichContent } from '@/components/RichContent';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import type { AppLocale } from '@/i18n/routing';
import { getPage } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'rules' });
  return {
    title: t('title'),
    description: t('sub'),
    alternates: { languages: alternateLanguages('/community/rules') },
  };
}

/**
 * 社区公约与季度治理报告（WP2.2 / FR-57）：
 * 直接读取单页接口 GET /api/v1/pages/COMMUNITY_RULES 与 /api/v1/pages/COMMUNITY_GOVERNANCE。
 */
export default async function CommunityRulesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, format, rulesPage, governancePage] = await Promise.all([
    getTranslations('rules'),
    getFormatter(),
    getPage(locale, 'COMMUNITY_RULES'),
    getPage(locale, 'COMMUNITY_GOVERNANCE'),
  ]);

  return (
    <>
      <PageHeader
        title={t('title')}
        captionSlot="community_rules.governance"
        en="Governance"
        subtitle={t('sub')}
      />
      <div className="container-content py-10 md:py-14">
        <nav className="flex flex-wrap gap-2">
          <a href="#community-rules" className="btn btn-navy btn-sm">
            <Shield className="size-4" aria-hidden="true" />
            {t('rulesTab')}
          </a>
          <a href="#quarterly-governance" className="btn btn-ghost btn-sm">
            <FileText className="size-4" aria-hidden="true" />
            {t('governanceTab')}
          </a>
        </nav>

        <section id="community-rules" className="mt-10 max-w-3xl scroll-mt-24">
          <SectionTitle
            title={rulesPage?.title || t('rulesTab')}
            captionSlot="community_rules.community_rules"
            en="Community Rules"
          />
          {rulesPage ? (
            <div className="card p-6">
              <p className="mb-4 text-xs text-muted">
                {t('version', { version: rulesPage.version })}
                {rulesPage.publishedAt &&
                  ` · ${format.dateTime(new Date(rulesPage.publishedAt), { dateStyle: 'medium' })}`}
              </p>
              <RichContent html={rulesPage.content} />
            </div>
          ) : (
            <p className="text-sm text-muted">{t('rulesEmpty')}</p>
          )}
        </section>

        <section id="quarterly-governance" className="mt-14 max-w-3xl scroll-mt-24">
          <SectionTitle
            title={governancePage?.title || t('governanceTab')}
            captionSlot="community_rules.governance_report"
            en="Governance Report"
          />
          {governancePage ? (
            <div className="card p-6">
              <p className="mb-4 text-xs text-muted">
                {t('version', { version: governancePage.version })}
                {governancePage.publishedAt &&
                  ` · ${format.dateTime(new Date(governancePage.publishedAt), { dateStyle: 'medium' })}`}
              </p>
              <RichContent html={governancePage.content} />
            </div>
          ) : (
            <p className="text-sm text-muted">{t('governanceEmpty')}</p>
          )}
        </section>
      </div>
    </>
  );
}
