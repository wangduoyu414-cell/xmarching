import { CheckCircle2, MessageSquare, Play, ShieldCheck, ThumbsUp } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { FEED_TYPE_LABEL, type FeedItem, when } from '@/lib/community';
import { appPath, PERSONA_LABEL } from '@/lib/learn';
import { CommercialFrame } from './CommercialFrame';

/** 视频时长 m:ss */
function duration(sec: number | null): string | null {
  if (!sec) return null;
  return `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
}

const persona = (p: string | null) =>
  p ? (PERSONA_LABEL[p as keyof typeof PERSONA_LABEL] ?? '') : '';

/** 学堂里有的页面（问答、机会）站内跳转；节目、成绩、装备、知识卡在官网，整页跳转 */
export function ItemLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return /^\/learn(\/|$)/.test(href) ? (
    <Link href={appPath(href)} className={className}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

/**
 * 内容流的一张卡（09 §8.5“先摘要，后深入”）：问答直接带最佳回答的要点，
 * 节目、看片会带封面和时长，机会直接“去投递”；商业卡另外标注。
 */
export function FeedCard({ item }: { item: FeedItem }) {
  const card = (
    <article className="card-flat flex gap-3 px-4 py-3.5">
      <div className="min-w-0 flex-1">
        {item.type !== 'COMMERCIAL' && (
          <p className="text-xs font-semibold text-muted">{FEED_TYPE_LABEL[item.type]}</p>
        )}
        <ItemLink href={item.learnHref} className="mt-0.5 block font-semibold leading-snug">
          <span className="line-clamp-2">{item.title}</span>
        </ItemLink>
        {item.topAnswer ? (
          <div className="mt-2 border-l-2 border-teng pl-2.5 text-sm leading-relaxed text-muted">
            <p className="flex flex-wrap items-center gap-x-1.5 text-xs">
              <span className="font-semibold text-ink">{item.topAnswer.displayName}</span>
              {persona(item.topAnswer.persona) && <span>{persona(item.topAnswer.persona)}</span>}
              {item.topAnswer.verified && (
                <ShieldCheck aria-label="已认证" className="size-3.5 text-navy" />
              )}
              {item.topAnswer.accepted && (
                <span className="inline-flex items-center gap-0.5 font-semibold text-lv-deep">
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                  已采纳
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
        <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-faint">
          {item.author && (
            <span className="inline-flex items-center gap-0.5">
              <span className="font-semibold text-muted">{item.author.displayName}</span>
              {item.author.verified && (
                <ShieldCheck aria-label="已认证" className="size-3.5 text-navy" />
              )}
            </span>
          )}
          <span>{when(item.createdAt)}</span>
          {item.type === 'QUESTION' && (
            <span className="inline-flex items-center gap-0.5">
              <MessageSquare aria-hidden="true" className="size-3.5" />
              {item.stats.answers}
            </span>
          )}
          {item.stats.useful > 0 && (
            <span className="inline-flex items-center gap-0.5">
              <ThumbsUp aria-hidden="true" className="size-3.5" />
              {item.stats.useful}
            </span>
          )}
          {item.type === 'OPPORTUNITY' && (
            <ItemLink
              href={item.learnHref}
              className="font-semibold text-navy underline underline-offset-4"
            >
              去投递
            </ItemLink>
          )}
        </p>
      </div>
      {item.cover && (
        <ItemLink
          href={item.learnHref}
          className="relative block h-[4.5rem] w-24 shrink-0 self-center overflow-hidden rounded-[3px] bg-surface"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN（签名地址） */}
          <img
            src={item.cover.url}
            alt={item.cover.alt || ''}
            loading="lazy"
            className="size-full object-cover"
          />
          {item.cover.kind === 'VIDEO' && (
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
