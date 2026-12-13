import {
  CheckCircle2,
  MessagesSquare,
  Play,
  ShieldCheck,
  ThumbsUp,
  Trophy,
  Clapperboard,
  Flag,
  Drum,
  IdCard,
  Music,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { localPath } from '@/i18n/href';
import { Link } from '@/i18n/navigation';
import type { FeedItem } from '@/lib/types';
import { CommercialFrame } from './CommercialFrame';

const SOURCE_ICON = {
  QUESTION: MessagesSquare,
  SHOW: Music,
  RESULT: Trophy,
  OPPORTUNITY: Flag,
  GEAR: Drum,
  CARD: IdCard,
  CLINIC: Clapperboard,
};

/** 视频时长 m:ss */
function duration(sec: number | null): string | null {
  if (!sec) return null;
  return `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
}

/** 学堂是同域的另一个应用，链到学堂的要整页跳转；官网地址带语言前缀，交给 Link 前去掉 */
function ItemLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return href.startsWith('/learn') ? (
    <a href={href} className={className}>
      {children}
    </a>
  ) : (
    <Link href={localPath(href)} className={className}>
      {children}
    </Link>
  );
}

/**
 * 内容流的一张卡（09 §8.5“先摘要，后深入”）：三行以内，来源和身份写在旁边。
 * 问答带最佳回答摘要；节目、看片会带视频封面和时长；机会直接“去投递”；商业卡单独标注。
 */
export function FeedCard({ item }: { item: FeedItem }) {
  const t = useTranslations('community');
  const tq = useTranslations('qa');
  const video = item.cover?.kind === 'VIDEO';
  const SourceIcon = item.type !== 'COMMERCIAL' ? SOURCE_ICON[item.type] : null;
  const card = (
    <article data-type={item.type} className="forum-entry flex gap-4 py-4 [overflow-wrap:anywhere]">
      <div className="min-w-0 flex-1">
        {SourceIcon && item.type !== 'COMMERCIAL' && (
          <p className="forum-source mb-1 flex items-center gap-1.5 text-[13px] font-semibold">
            <SourceIcon aria-hidden="true" className="size-4 shrink-0" />
            {t(`type.${item.type}`)}
          </p>
        )}
        <ItemLink
          href={item.webHref}
          className="mt-0.5 block font-serif text-lg font-bold leading-snug text-ink underline-offset-4 hover:underline md:text-xl"
        >
          <span className="line-clamp-2">{item.title}</span>
        </ItemLink>
        {item.topAnswer ? (
          <div className="mt-2 border-l-2 border-brass pl-3 text-sm leading-relaxed text-muted">
            <p className="flex flex-wrap items-center gap-x-2 text-xs">
              <span className="font-semibold text-ink">{item.topAnswer.displayName}</span>
              {item.topAnswer.verified && (
                <span className="inline-flex items-center gap-0.5 text-navy">
                  <ShieldCheck aria-hidden="true" className="size-3.5" />
                  {tq('verified')}
                </span>
              )}
              {item.topAnswer.accepted && (
                <span className="inline-flex items-center gap-0.5 font-semibold text-lv-deep">
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                  {tq('accepted')}
                </span>
              )}
            </p>
            <p className="mt-0.5 line-clamp-2">{item.topAnswer.excerpt}</p>
          </div>
        ) : (
          item.excerpt && (
            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">{item.excerpt}</p>
          )
        )}
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint">
          {item.author && (
            <span>
              <span className="font-semibold text-muted">{item.author.displayName}</span>
              {item.author.verified && (
                <ShieldCheck
                  aria-label={tq('verified')}
                  className="ml-0.5 inline size-3.5 text-navy"
                />
              )}
            </span>
          )}
          {item.type === 'QUESTION' && (
            <span className="inline-flex items-center gap-1">
              <MessagesSquare aria-hidden="true" className="size-3.5" />
              {tq('answers', { count: item.stats.answers })}
            </span>
          )}
          {item.stats.useful > 0 && (
            <span className="inline-flex items-center gap-1">
              <ThumbsUp aria-hidden="true" className="size-3.5" />
              {item.stats.useful}
            </span>
          )}
          {item.stats.views != null && item.stats.views > 0 && (
            <span>{t('views', { count: item.stats.views })}</span>
          )}
          {item.type === 'OPPORTUNITY' && (
            <a
              href={item.learnHref}
              className="font-semibold text-navy underline underline-offset-4"
            >
              {t('apply')}
            </a>
          )}
        </p>
      </div>
      {item.cover && (
        <ItemLink
          href={item.webHref}
          className="relative block aspect-video w-[32%] max-w-48 shrink-0 self-center overflow-hidden bg-navy-deep"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN（签名地址） */}
          <img
            src={item.cover.url}
            alt={item.cover.alt || ''}
            loading="lazy"
            className="size-full object-contain"
          />
          {video && (
            <span className="absolute bottom-1 right-1 inline-flex items-center gap-0.5 rounded-[2px] bg-ink/75 px-1 font-num text-[0.6875rem] text-white">
              <Play aria-hidden="true" className="size-3" />
              {duration(item.cover.durationSeconds)}
            </span>
          )}
        </ItemLink>
      )}
    </article>
  );
  return item.commercial ? (
    <CommercialFrame
      deliveryId={item.commercial.deliveryId}
      kind={item.commercial.kind}
      orgName={item.commercial.orgName}
      orgSlug={item.commercial.orgSlug}
    >
      {card}
    </CommercialFrame>
  ) : (
    card
  );
}
