import { PlacementLink } from './PlacementLink';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getEditorialLinks } from '@/lib/api';
import type { AppLocale } from '@/i18n/routing';
export async function EditorialLinks({
  type,
  id,
  locale,
}: {
  type: string;
  id: string;
  locale: AppLocale;
}) {
  const links = await getEditorialLinks(type, id, locale).catch((error: unknown) => {
    console.error(
      'Unable to load editorial links',
      type,
      id,
      error instanceof Error ? error.message : 'Request failed',
    );
    return [];
  });
  if (!links.length) return null;
  const t = await getTranslations({ locale, namespace: 'editorial' });
  return (
    <section className="mx-auto my-8 w-full max-w-6xl border-t border-line px-6 pt-5">
      <h2 className="font-serif text-xl text-navy">{t('related')}</h2>
      <ul className="mt-3 space-y-2">
        {links.map((l) => (
          <li key={l.type + l.id}>
            {l.sourceCode ? (
              <PlacementLink code={l.sourceCode} locale={locale}>
                {l.title}
              </PlacementLink>
            ) : (
              <Link
                href={l.path}
                className="text-navy underline decoration-brass underline-offset-4"
              >
                {l.title}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
