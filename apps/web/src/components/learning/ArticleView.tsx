import { ArticleCover } from '@/components/learning/ArticleCover';
import { ContentSocial } from '@/components/social/SocialHub';
import { clsx } from 'clsx';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  MapPin,
  Ticket,
  Users,
} from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { businessDate } from '@/lib/format';
import type { ArticlePreview, SiteView } from '@/lib/types';
import { Price } from '../Price';
import { RichContent } from '../RichContent';
import { ServiceContact } from '../ServiceContact';
import { categoryTone } from '../brand/category-tone';
import { FlagTag } from '../brand/FlagTag';
import { SectionTitle } from '../ui/SectionTitle';
import { activityListHref } from '@/lib/learning-navigation';
import { ArticleTile } from './ArticleTile';
import { EnrollmentForm } from './EnrollmentForm';

function InfoRow({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 text-navy">{icon}</span>
      <div className="min-w-0">
        <dt className="text-xs text-muted">{label}</dt>
        <dd className="mt-0.5 text-sm text-ink">{children}</dd>
      </div>
    </div>
  );
}

/**
 * 文章详情（正式页面和后台预览共用）：正文、活动信息、客服、上一篇/下一篇、相关文章。
 * 开启在线报名的培训、研学，正文后面是报名表（后台预览不显示）。
 */
export function ArticleView({
  article,
  site,
  enroll = true,
  listQuery = {},
}: {
  article: ArticlePreview;
  site: SiteView;
  enroll?: boolean;
  listQuery?: Record<string, string>;
}) {
  const t = useTranslations('learning');
  const home = useTranslations('home');
  const tEnroll = useTranslations('enroll');
  const footer = useTranslations('footer');
  const format = useFormatter();
  const locale = useLocale();
  const { activity } = article;
  const localeName = (code: string | null) =>
    site.locales.find((item) => item.code === code)?.nativeName ?? code ?? '';
  const online = activity?.registrationMode === 'ONLINE';
  const hasActivity =
    !!activity && !!(activity.startAt || activity.location || activity.price || online);
  const contacts = article.customerServices;
  const hasAside = hasActivity || contacts.length > 0;

  const activityTime = () => {
    if (!activity?.startAt) return null;
    const options = {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: activity.timezone ?? 'Asia/Shanghai',
    } as const;
    const start = new Date(activity.startAt);
    return activity.endAt
      ? format.dateTimeRange(start, new Date(activity.endAt), options)
      : format.dateTime(start, options);
  };

  return (
    <article>
      <header className="bg-drill-paper border-b border-line">
        <div className="container-content py-10 md:py-14">
          {/* 有右侧栏时标题和正文左对齐，没有时整体居中 */}
          <div className={clsx('max-w-4xl', !hasAside && 'mx-auto')}>
            <Link
              href={activityListHref(listQuery)}
              className="inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-navy"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              {t('back', {
                section: listQuery.channel === 'NEWS' ? home('newsAll') : t('activitiesTitle'),
              })}
            </Link>
            <p className="mt-5 flex flex-wrap items-center gap-3 text-sm">
              <FlagTag tone={categoryTone(article.category.code)}>{article.category.name}</FlagTag>
              {article.publishedAt && (
                <time
                  dateTime={article.publishedAt}
                  className="font-num text-base tracking-wide text-faint"
                >
                  {businessDate(article.publishedAt)}
                </time>
              )}
            </p>
            <h1 className="mt-4 font-serif text-2xl font-bold leading-tight text-navy md:text-4xl">
              {article.title}
            </h1>
            <p className="mt-4 text-sm text-muted">
              {article.author && <span>{t('author', { name: article.author })} · </span>}
              {t('views', { count: article.viewCount })}
            </p>
          </div>
        </div>
      </header>

      <div
        className={clsx(
          'container-content grid gap-10 py-10 md:py-14',
          hasAside ? 'lg:grid-cols-[minmax(0,1fr)_18rem]' : 'max-w-4xl',
        )}
      >
        <div className="min-w-0">
          {article.isFallback && article.locale && (
            <p className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {t('fallback', { current: localeName(locale), source: localeName(article.locale) })}
            </p>
          )}
          <ArticleCover cover={article.cover} placement="detail" />
          {article.summary && (
            <p className="mb-8 border-l-4 border-navy pl-4 font-serif text-lg font-bold leading-relaxed text-navy">
              {article.summary}
            </p>
          )}
          <RichContent html={article.content} />
          {enroll && activity && online && (
            <div className="mt-12">
              <EnrollmentForm articleId={article.id} activity={activity} listQuery={listQuery} />
            </div>
          )}
          {article.tags.length > 0 && (
            <ul className="mt-10 flex flex-wrap gap-2" aria-label={t('tags')}>
              {article.tags.map((tag) => (
                <li
                  key={tag}
                  className="rounded-full border border-line bg-card px-2.5 py-1 text-xs text-muted"
                >
                  <span className="text-faint">#</span> {tag}
                </li>
              ))}
            </ul>
          )}
          {(article.prev || article.next) && (
            <nav
              aria-label={t('neighbors')}
              className="mt-12 grid gap-4 border-t border-line pt-8 sm:grid-cols-2"
            >
              {article.prev ? (
                <Link
                  href={{ pathname: `/learning/${article.prev.slug}`, query: listQuery }}
                  className="group block"
                >
                  <span className="flex items-center gap-1 text-xs text-muted">
                    <ArrowLeft className="size-3.5" aria-hidden="true" />
                    {t('prevArticle')}
                  </span>
                  <span className="mt-1 line-clamp-2 font-serif font-bold text-ink group-hover:text-navy">
                    {article.prev.title}
                  </span>
                </Link>
              ) : (
                <span />
              )}
              {article.next && (
                <Link
                  href={{ pathname: `/learning/${article.next.slug}`, query: listQuery }}
                  className="group block sm:text-right"
                >
                  <span className="flex items-center gap-1 text-xs text-muted sm:justify-end">
                    {t('nextArticle')}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </span>
                  <span className="mt-1 line-clamp-2 font-serif font-bold text-ink group-hover:text-navy">
                    {article.next.title}
                  </span>
                </Link>
              )}
            </nav>
          )}
        </div>

        {hasAside && (
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            {hasActivity && activity && (
              // 活动信息像一张课程票：标题下有撕口
              <section className="relative overflow-hidden card">
                <h2 className="p-5 pb-4 font-serif text-lg font-bold text-navy">{t('activity')}</h2>
                <div aria-hidden="true" className="relative border-t-2 border-dashed border-line">
                  <span className="absolute -left-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper" />
                  <span className="absolute -right-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper" />
                </div>
                <dl className="space-y-4 p-5">
                  {activity.startAt && (
                    <InfoRow
                      icon={<CalendarDays className="size-4" aria-hidden="true" />}
                      label={t('activityTime')}
                    >
                      {activityTime()}
                      {activity.timezone && (
                        <span className="block text-xs text-muted">
                          {t('localTime', { zone: activity.timezone })}
                        </span>
                      )}
                    </InfoRow>
                  )}
                  {activity.location && (
                    <InfoRow
                      icon={<MapPin className="size-4" aria-hidden="true" />}
                      label={t('activityPlace')}
                    >
                      {activity.location}
                    </InfoRow>
                  )}
                  <InfoRow
                    icon={<Ticket className="size-4" aria-hidden="true" />}
                    label={t('activityFee')}
                  >
                    {!activity.price ? (
                      t('feeOnRequest')
                    ) : activity.price.base.amount === 0 ? (
                      t('free')
                    ) : (
                      <>
                        <Price price={activity.price} className="font-num text-xl text-navy" />
                        {site.features.exchangeRates && (
                          <span className="block text-xs text-muted">{t('refPrice')}</span>
                        )}
                      </>
                    )}
                  </InfoRow>
                  {activity.quota != null && (
                    <InfoRow
                      icon={<Users className="size-4" aria-hidden="true" />}
                      label={t('activityQuota')}
                    >
                      {t('quotaValue', { count: activity.quota })}
                      {online && activity.remainingQuota != null && (
                        <span className="block text-xs text-muted">
                          {tEnroll('remaining', { count: activity.remainingQuota })}
                        </span>
                      )}
                    </InfoRow>
                  )}
                  {online && activity.registrationClosesAt && (
                    <InfoRow
                      icon={<CalendarClock className="size-4" aria-hidden="true" />}
                      label={tEnroll('closesAt')}
                    >
                      {format.dateTime(new Date(activity.registrationClosesAt), {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                        timeZone: activity.timezone ?? 'Asia/Shanghai',
                      })}
                    </InfoRow>
                  )}
                </dl>
                {online && (
                  <div className="border-t border-line p-5">
                    {activity.registrationStatus === 'OPEN' ? (
                      <a href="#enroll" className="btn btn-flag w-full">
                        {tEnroll('cta')}
                      </a>
                    ) : (
                      <p className="text-sm text-muted">
                        {tEnroll(`state.${activity.registrationStatus}`)}
                      </p>
                    )}
                  </div>
                )}
              </section>
            )}
            {contacts.length > 0 && (
              <section className="card p-5">
                <h2 className="mb-4 font-serif text-lg font-bold text-navy">
                  {activity ? t('contact') : footer('contact')}
                </h2>
                <div className="space-y-5">
                  {contacts.map((item) => (
                    <div key={item.id}>
                      <ServiceContact item={item} showAutoReply={article.showAutoReply} />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </aside>
        )}
      </div>

      <ContentSocial accounts={site.social} />
      {article.related.length > 0 && (
        <section className="bg-surface py-14">
          <div className="container-content">
            <SectionTitle title={t('related')} captionSlot="learning.related" en="Related" />
            <ul className="grid gap-6 md:grid-cols-3">
              {article.related.slice(0, 3).map((item) => (
                <li key={item.id}>
                  <ArticleTile article={item} listQuery={listQuery} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </article>
  );
}
