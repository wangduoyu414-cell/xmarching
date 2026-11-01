import { useFormatter, useTranslations } from 'next-intl';
import type { PagePreview, SiteView } from '@/lib/types';
import { RichContent } from '../RichContent';
import { PageHeader } from '../ui/PageHeader';

/** 协议、须知等单页正文（正式页面和后台预览共用） */
export function LegalView({
  page,
  site,
  english,
}: {
  page: PagePreview;
  site: SiteView;
  /** 标题条的英文小标题 */
  english?: string;
}) {
  const t = useTranslations('legal');
  const format = useFormatter();
  const localeName = (code: string) =>
    site.locales.find((item) => item.code === code)?.nativeName ?? code;
  const binding = site.legal.bindingLocales.map(localeName);

  return (
    <>
      <PageHeader title={page.title} en={page.locale === 'en' ? '' : (english ?? '')} />
      <div className="container-content py-10 md:py-14">
        <div className="mx-auto max-w-3xl">
          <p className="text-sm text-muted">
            {page.publishedAt
              ? t('version', {
                  version: page.version,
                  date: format.dateTime(new Date(page.publishedAt), { dateStyle: 'long' }),
                })
              : t('draftVersion')}
          </p>
          {page.isFallback && page.locale && (
            <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {t('fallback', { source: localeName(page.locale) })}
            </p>
          )}
          {!page.isBindingLocale && binding.length > 0 && (
            <p className="mt-4 rounded-md bg-surface px-4 py-3 text-sm text-muted">
              {t('bindingNotice', { languages: binding.join(' / ') })}
            </p>
          )}
          <RichContent html={page.content} className="mt-8" />
        </div>
      </div>
    </>
  );
}
