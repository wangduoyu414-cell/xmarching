import { shareCard } from '@/lib/seo';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { zonedTime } from '@/lib/format';
import { notFound } from 'next/navigation';
import { FlagTag } from '@/components/brand/FlagTag';
import { RichContent } from '@/components/RichContent';
import { VoteBoard } from '@/components/review/VoteBoard';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getVoteCampaign } from '@/lib/api';

type Props = { params: Promise<{ locale: AppLocale; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const campaign = await getVoteCampaign(locale, id);
  return campaign
    ? {
        title: campaign.title,
        ...(await shareCard(locale, campaign.title, undefined, campaign.cover?.url)),
      }
    : {};
}

const PHASE_TONE = { NOT_STARTED: 'soon', ONGOING: 'open', ENDED: 'closed' } as const;

/** 投票活动页：规则、今天剩余票数、候选节目与票数（思维导图 #25 投票） */
export default async function VotePage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [t, campaign] = await Promise.all([getTranslations('review'), getVoteCampaign(locale, id)]);
  if (!campaign) notFound();

  return (
    <div className="bg-card">
      <div className="container-content py-8 md:py-12">
        <Link
          href="/review"
          className="inline-flex items-center gap-1.5 text-sm text-navy underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('back')}
        </Link>
        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div>
            <p className="flex flex-wrap items-center gap-3">
              <FlagTag tone={PHASE_TONE[campaign.phase]}>{t(`phase.${campaign.phase}`)}</FlagTag>
              <span className="font-num text-sm tracking-wider text-faint">
                {zonedTime(campaign.startAt, locale)} – {zonedTime(campaign.endAt, locale)}
              </span>
            </p>
            <h1 className="mt-4 font-serif text-3xl font-bold leading-tight text-navy md:text-4xl">
              {campaign.title}
            </h1>
          </div>
          {campaign.description && (
            <div className="card bg-surface p-5 text-ink">
              <RichContent html={campaign.description} className="text-sm" />
            </div>
          )}
        </div>
        <div className="mt-8">
          <VoteBoard campaign={campaign} />
        </div>
      </div>
    </div>
  );
}
