import { clsx } from 'clsx';
import { ArrowUpRight } from 'lucide-react';

export interface SponsorInfo {
  orgId: string | null;
  orgName: string;
  orgSlug: string | null;
  label: string;
}

export interface SponsorBadgeProps {
  sponsor: SponsorInfo | null | undefined;
  /** 防御性未成年人保护：为 true 时即使后端给了 slug 也不渲染外链，仅显示署名（FR-55） */
  isMinor?: boolean;
  /** 为 false 时仅渲染署名文字（避免在整卡可点击的 Link 内嵌套 a 标签） */
  interactive?: boolean;
  /** 机构主页前缀（官网传 `/${locale}/orgs` 或 `/orgs`，学堂默认 `/zh-cn/orgs`） */
  orgBaseHref?: string;
  /** 覆盖“赞助”徽标文字（用于官网八语本地化） */
  labelText?: string;
  /** 详页横条上的中立声明（如“赞助方不干预内容与评选”） */
  noteText?: string;
  /** compact：卡片内嵌小行；bar：详情页顶部或底部横条 */
  variant?: 'compact' | 'bar';
  className?: string;
}

/** 计算赞助机构链接：未成年人或 slug 为空时返回 null（FR-55） */
export function resolveSponsorHref(
  sponsor: SponsorInfo | null | undefined,
  options: { isMinor?: boolean; orgBaseHref?: string } = {},
): string | null {
  if (!sponsor || options.isMinor || !sponsor.orgSlug) return null;
  const base = (options.orgBaseHref ?? '/zh-cn/orgs').replace(/\/$/, '');
  return `${base}/${encodeURIComponent(sponsor.orgSlug)}`;
}

/**
 * 赞助署名组件（FR-55）：覆盖课程、挑战、看片会、赛事、年鉴五类公开内容。
 * 成年登录用户可点进机构主页；未成年人及匿名访客只显示署名文字，不渲染链接。
 */
export function SponsorBadge({
  sponsor,
  isMinor = false,
  interactive = true,
  orgBaseHref = '/zh-cn/orgs',
  labelText,
  noteText,
  variant = 'compact',
  className,
}: SponsorBadgeProps) {
  if (!sponsor?.orgName) return null;
  const href = interactive ? resolveSponsorHref(sponsor, { isMinor, orgBaseHref }) : null;
  const badgeLabel = labelText || sponsor.label || '赞助';

  if (variant === 'bar') {
    return (
      <div
        className={clsx(
          'flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-line bg-card px-3.5 py-2.5 text-sm',
          className,
        )}
      >
        <span className="inline-flex min-w-0 flex-wrap items-center gap-2">
          <span className="rounded-[2px] border border-teng-deep/40 bg-teng-soft px-1.5 py-0.5 text-xs font-semibold leading-none text-teng-deep">
            {badgeLabel}
          </span>
          {href ? (
            <a
              href={href}
              className="inline-flex items-center gap-0.5 font-semibold text-navy underline-offset-4 hover:underline"
            >
              {sponsor.orgName}
              <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
            </a>
          ) : (
            <span className="font-semibold text-ink">{sponsor.orgName}</span>
          )}
        </span>
        {noteText && <span className="text-xs text-muted">{noteText}</span>}
      </div>
    );
  }

  return (
    <span
      className={clsx('inline-flex flex-wrap items-center gap-1.5 text-xs text-muted', className)}
    >
      <span className="rounded-[2px] border border-teng-deep/40 bg-teng-soft px-1.5 py-0.5 text-[0.6875rem] font-semibold leading-none text-teng-deep">
        {badgeLabel}
      </span>
      {href ? (
        <a
          href={href}
          className="inline-flex items-center gap-0.5 font-semibold text-navy underline-offset-2 hover:underline"
        >
          {sponsor.orgName}
          <ArrowUpRight aria-hidden="true" className="size-3 shrink-0" />
        </a>
      ) : (
        <span className="font-medium text-ink">{sponsor.orgName}</span>
      )}
    </span>
  );
}
