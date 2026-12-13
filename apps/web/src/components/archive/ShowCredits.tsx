import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { ShowPublic } from '@/lib/types';

/** 只有节目下已确认、附公开档案的署名可以展示。不能用录入时的姓名代替公开主体。 */
export function publicCredits(show: Pick<ShowPublic, 'id' | 'credits'>) {
  return show.credits.filter(
    (credit) =>
      credit.status === 'CONFIRMED' &&
      credit.showId === show.id &&
      (credit.subjectType === 'PERSON' || credit.subjectType === 'ORG') &&
      credit.subject?.type === credit.subjectType &&
      credit.subject.id === credit.subjectId &&
      credit.subject.name &&
      credit.subject.slug,
  );
}

export function ShowCredits({
  show,
  preview = false,
}: {
  show: Pick<ShowPublic, 'id' | 'credits'>;
  preview?: boolean;
}) {
  const t = useTranslations('archive');
  const credits = publicCredits(show);
  if (!credits.length) return preview ? null : <p className="text-muted">{t('creditsEmpty')}</p>;
  const visible = preview ? credits.slice(0, 3) : credits;
  return (
    <>
      <ul aria-label={t('credits')} className="divide-y divide-line border-y border-line">
        {visible.map(({ id, role, subject, roleNote, sectionCode }) => (
          <li
            key={id}
            className="flex flex-wrap items-center gap-x-4 py-1 [overflow-wrap:anywhere]"
          >
            <span className="w-28 max-w-full text-sm text-muted">{t(`role.${role}`)}</span>
            <span className="min-w-0 flex-[1_1_10rem]">
              <Link
                href={`/${subject.type === 'PERSON' ? 'people' : 'orgs'}/${subject.slug}`}
                className="inline-flex min-h-11 items-center font-semibold text-navy underline decoration-current/35 underline-offset-4 hover:decoration-current"
              >
                {subject.name}
              </Link>
              {(roleNote || sectionCode) && (
                <span className="ml-2 text-sm text-muted">
                  {[roleNote, sectionCode].filter(Boolean).join(' · ')}
                </span>
              )}
            </span>
            {!preview && <span className="text-xs text-muted">{t('confirmed')}</span>}
          </li>
        ))}
      </ul>
      {visible.length < credits.length && (
        <Link href={`/shows/${show.id}#credits`} className="link-yard min-h-11">
          {t('credits')} ({credits.length})
        </Link>
      )}
    </>
  );
}
