import { registrationClosedReason } from '@/lib/event-registration';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { EmptyState } from '@/components/brand/EmptyState';
import { RegistrationWizard } from '@/components/registration/RegistrationWizard';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getEvent, getSite } from '@/lib/api';
import { longDateRange } from '@/lib/event-dates';

type Props = {
  params: Promise<{ locale: AppLocale; slug: string }>;
  searchParams: Promise<{ edit?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'registration' });
  return { title: t('title'), robots: { index: false } };
}

/**
 * 在线报名：只有整站开放在线报名、赛事设为在线报名且正在报名时才显示表单；
 * ?edit=报名号 是修改自己的报名（待审核或未通过时），能否修改由后端判断。
 */
export default async function EventRegisterPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  const { edit } = await searchParams;
  setRequestLocale(locale);
  const [t, event, site, eventText] = await Promise.all([
    getTranslations('registration'),
    getEvent(locale, slug),
    getSite(locale),
    getTranslations('event'),
  ]);
  if (!event) notFound();

  const closed = registrationClosedReason(event, site.features.eventOnlineRegistration);
  const editNo = typeof edit === 'string' && edit ? edit : undefined;

  return (
    <>
      <PageHeader
        title={editNo ? t('editTitle') : t('title')}
        captionSlot={editNo ? 'registration.edit' : 'registration.register'}
        en={editNo ? 'Edit registration' : 'Online registration'}
        kicker={longDateRange(event.startAt, event.endAt, event.timezone, locale)}
        subtitle={event.name}
      />
      <div className="container-content max-w-3xl py-10 md:py-14">
        {closed && !editNo ? (
          <EmptyState
            text={closed === 'external' ? eventText('modeExternal') : t(`closed.${closed}`)}
            action={
              <Link href={`/events/${event.slug}`} className="btn btn-navy">
                {t('backToEvent')}
              </Link>
            }
          />
        ) : (
          <RegistrationWizard
            event={{
              id: event.id,
              slug: event.slug,
              name: event.name,
              divisions: event.divisions,
              feeUnit: event.feeUnit,
              allowInvitationLetter: event.allowInvitationLetter,
              maxAttachments: event.maxAttachments,
            }}
            editNo={editNo}
          />
        )}
      </div>
    </>
  );
}
