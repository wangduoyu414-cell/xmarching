import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { OpportunityMeta } from '@/components/community/OpportunityMeta';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getOpportunity } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const item = await getOpportunity(locale, id);
  if (!item) return {};
  return {
    title: item.title,
    ...shareCard(item.title, item.description.slice(0, 120)),
    alternates: { languages: alternateLanguages(`/community/opportunities/${id}`) },
  };
}

/** 机会详情（09 §3.12）：介绍、要求、报酬；在学堂用履历卡一键投递，未成年人需家长同意 */
export default async function OpportunityPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [t, item] = await Promise.all([getTranslations('opportunity'), getOpportunity(locale, id)]);
  if (!item) notFound();

  return (
    <div className="container-content py-10 md:py-14">
      <nav className="text-sm text-muted">
        <Link href="/community/opportunities" className="hover:text-navy hover:underline">
          {t('title')}
        </Link>
      </nav>
      <article className="mt-4 max-w-3xl">
        <h1 className="font-serif text-2xl font-black leading-snug text-navy md:text-3xl">
          {item.title}
        </h1>
        <div className="mt-3">
          <OpportunityMeta item={item} locale={locale} />
        </div>
        {item.poster && item.poster.type !== 'ALLIANCE' && (
          <p className="mt-3 text-sm">
            <Link
              href={`/${item.poster.type === 'TEAM' ? 'teams' : 'orgs'}/${item.poster.slug}`}
              className="font-semibold text-navy hover:underline"
            >
              {item.poster.name}
            </Link>
          </p>
        )}
        <section className="mt-8">
          <h2 className="font-serif text-lg font-bold text-navy">{t('description')}</h2>
          <p className="mt-2 whitespace-pre-line leading-relaxed text-ink">{item.description}</p>
        </section>
        {item.requirements && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold text-navy">{t('requirements')}</h2>
            <p className="mt-2 whitespace-pre-line leading-relaxed text-ink">{item.requirements}</p>
          </section>
        )}
        {item.compensation && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold text-navy">{t('compensation')}</h2>
            <p className="mt-2 text-ink">{item.compensation}</p>
          </section>
        )}
        {item.status === 'OPEN' && (
          <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-line pt-6">
            {/* 学堂是同一域名下的另一个应用，跨应用要整页跳转 */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 同上 */}
            <a href={`/learn/opportunities?apply=${item.id}`} className="btn btn-flag">
              {t('apply')}
            </a>
            <p className="text-sm text-muted">
              {t('applyHint')}
              {item.needsGuardianConsent && <span className="block">{t('guardian')}</span>}
            </p>
          </div>
        )}
      </article>
    </div>
  );
}
