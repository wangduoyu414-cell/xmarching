import { ExternalLink, Radio, Sparkles } from 'lucide-react';
import { getFormatter, getTranslations } from 'next-intl/server';
import { SectionRetry } from '@/components/ui/SectionRetry';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import { oneOf, publicResultPath } from '@/lib/archive';
import type { EventDetail } from '@/lib/types';
import {
  getContentPack,
  getEventBroadcast,
  getInquirySummary,
  getResultsDiscussion,
} from '@/lib/api';

const ITEM_TYPES = ['NEWS', 'WORK', 'RESULT', 'PARTICIPATION_CARD', 'GALLERY', 'CREDIT'] as const;
const RULES = ['OFF', 'VERIFIED_TRUST_1', 'ADULTS'] as const;

/**
 * 赛事直播入口（WP4.1）：学堂实时直播要登录后在学堂看；外部推流给主备两条线路；关闭时不显示。
 * 模拟的直播必须写明“模拟”，不能当真实开播。
 */
export async function EventLive({ eventId, locale }: { eventId: string; locale: string }) {
  const t = await getTranslations('eventExtras');
  const live = await getEventBroadcast(locale, eventId).catch(() => undefined);
  if (live === undefined)
    return (
      <div className="container-content">
        <SectionRetry label={t('live')} />
      </div>
    );
  if (!live || live.mode === 'OFF') return null;
  return (
    <section className="container-content mt-10">
      <div className="card flex flex-wrap items-center gap-4 px-5 py-4">
        <Radio aria-hidden="true" className="size-6 text-zhu" />
        <div className="min-w-0 flex-[1_1_14rem] [overflow-wrap:anywhere]">
          <p className="font-serif text-lg font-bold text-navy">
            {t('live')} · {t(`phase.${live.phase}`)}
            {live.provider === 'MOCK' && (
              <span className="ml-2 text-sm font-normal text-muted">{t('mock')}</span>
            )}
          </p>
          {live.notice && <p className="mt-1 text-sm text-muted">{live.notice}</p>}
        </div>
        {live.mode === 'RTC' && live.liveSessionId ? (
          // 学堂是同一域名下的另一个应用，跨应用要整页跳转
          <a href={`/learn/live/${live.liveSessionId}`} className="btn btn-flag">
            {t('watchInAcademy')}
          </a>
        ) : live.mode === 'CDN' && live.url ? (
          <span className="flex flex-wrap items-center gap-3">
            <a href={live.url} target="_blank" rel="noreferrer" className="btn btn-flag">
              {t('watch')}
              <ExternalLink aria-hidden="true" className="size-4" />
            </a>
            {live.fallbackUrl && (
              <a
                href={live.fallbackUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-navy underline underline-offset-4"
              >
                {t('fallback')}
              </a>
            )}
          </span>
        ) : null}
      </div>
    </section>
  );
}

/** 赛后 48 小时内容包（WP3.7）：新闻、作品、成绩、参演卡、图集、署名；AI 起草的新闻写明人工审定 */
export async function EventContentPack({
  event,
  locale,
}: {
  event: Pick<EventDetail, 'id' | 'name' | 'season'>;
  locale: string;
}) {
  const [t, archive, pack] = await Promise.all([
    getTranslations('eventExtras'),
    getTranslations('archive'),
    getContentPack(locale, event.id).catch(() => undefined),
  ]);
  if (pack === undefined)
    return (
      <div className="container-content">
        <SectionRetry label={t('pack')} />
      </div>
    );
  if (!pack || pack.eventId !== event.id) return null;
  const items = [...pack.items].sort((a, b) => a.sort - b.sort);
  return (
    <section className="container-content mt-12 [overflow-wrap:anywhere]">
      <SectionTitle title={t('pack')} captionSlot="season.post_event_pack" en="Post-event pack" />
      {pack.news && (
        <div className="max-w-3xl">
          <p className="whitespace-pre-line leading-relaxed text-ink">{pack.news}</p>
          {pack.aiGenerated && (
            <p className="mt-2 inline-flex items-center gap-1 text-xs text-muted">
              <Sparkles aria-hidden="true" className="size-3.5" />
              {t('aiNews')}
            </p>
          )}
        </div>
      )}
      {items.length > 0 && (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li key={`${item.type}-${item.targetId}`}>
              <Link
                href={publicResultPath(item.href) ?? item.href}
                className="card block h-full min-h-11 overflow-hidden transition-shadow hover:shadow-lift"
              >
                {item.image && (
                  // eslint-disable-next-line @next/next/no-img-element -- 内容包图片来自 CDN
                  <img
                    src={item.image.url}
                    alt={item.image.alt || ''}
                    className="aspect-video w-full bg-surface object-contain"
                    loading="lazy"
                  />
                )}
                <span className="block px-4 py-3">
                  {oneOf(ITEM_TYPES, item.type) && (
                    <span className="text-xs font-semibold text-muted">
                      {t(`itemType.${item.type}`)}
                    </span>
                  )}
                  <span className="mt-0.5 block font-serif font-bold leading-snug text-ink">
                    {item.title}
                  </span>
                  {item.type === 'PARTICIPATION_CARD' && (
                    <span className="mt-3 block border-l-2 border-teng pl-2 text-sm text-muted">
                      {archive('seasonYear', { year: event.season.year })} · {event.name}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * 成绩讨论与问询（WP3.6）：成绩公布时间、冷静期和期间的发帖规则、问询截止和答复时限、评委、评分说明；
 * 问询答复摘要只在公开后显示，绝不显示原问询正文。
 */
export async function ResultsDiscussionPanel({
  eventId,
  locale,
}: {
  eventId: string;
  locale: string;
}) {
  const [discussion, summary] = await Promise.all([
    getResultsDiscussion(locale, eventId),
    getInquirySummary(locale, eventId),
  ]);
  if (!discussion) return null;
  const [t, format] = await Promise.all([getTranslations('eventExtras'), getFormatter()]);
  const date = (v: string) =>
    format.dateTime(new Date(v), { dateStyle: 'medium', timeStyle: 'short' });
  const cjk = locale.startsWith('zh') || locale === 'ja';
  return (
    <section className="mt-12">
      <SectionTitle title={t('discussion')} captionSlot="season.discussion" en="Discussion" />
      <div className="card max-w-3xl space-y-3 px-5 py-4 text-sm leading-relaxed">
        {discussion.resultsPublishedAt && (
          <p>{t('published', { date: date(discussion.resultsPublishedAt) })}</p>
        )}
        {discussion.cooldownActive && discussion.cooldownUntil && (
          <p>
            <b className="text-navy">{t('cooldown', { date: date(discussion.cooldownUntil) })}</b>
            {oneOf(RULES, discussion.postingRule) && (
              <span className="ml-1">{t(`rule.${discussion.postingRule}`)}</span>
            )}
          </p>
        )}
        {discussion.inquiryEnabled && discussion.submitUntil && (
          <p>{t('inquiry', { date: date(discussion.submitUntil), days: discussion.answerDays })}</p>
        )}
        {discussion.judgeNames.length > 0 && (
          <p>
            <span className="text-muted">
              {t('judges')}
              {cjk ? '：' : ': '}
            </span>
            {discussion.judgeNames.join(cjk ? '、' : ', ')}
          </p>
        )}
        {discussion.scoringExplanation && (
          <div>
            <p className="font-semibold text-navy">{t('scoring')}</p>
            <p className="mt-1 whitespace-pre-line">{discussion.scoringExplanation}</p>
          </div>
        )}
      </div>
      {summary?.published && (
        <div className="mt-6 max-w-3xl">
          <p className="font-serif text-lg font-bold text-navy">{t('summary')}</p>
          <p className="mt-1 text-sm text-muted">
            {t('summaryCount', { total: summary.total, answered: summary.answered })}
          </p>
          {summary.items.length > 0 && (
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
              {summary.items.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
