import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import type { RegistrationStatus } from '@/lib/types';

/** 分类用旗面四色；状态用浅底深字，并且永远带文字（docs/04 §3.1） */
export type FlagTone =
  | 'red'
  | 'yellow'
  | 'blue'
  | 'green'
  | 'navy'
  | 'open'
  | 'soon'
  | 'closed'
  | 'live'
  | 'pending'
  | 'rejected';

const TONE: Record<FlagTone, string> = {
  red: '[--flag-bg:var(--color-flag-red)]',
  yellow: '[--flag-bg:var(--color-flag-yellow)] [--flag-fg:#4a3200]',
  blue: '[--flag-bg:var(--color-flag-blue)]',
  green: '[--flag-bg:var(--color-flag-green)]',
  navy: '[--flag-bg:var(--color-navy)]',
  open: '[--flag-bg:#ddefe3] [--flag-fg:#1f6b43] [--flag-pole:#2e8b5a]',
  soon: '[--flag-bg:#dfe8f5] [--flag-fg:#1f4a85] [--flag-pole:#2457a6]',
  closed: '[--flag-bg:#e7e4dd] [--flag-fg:#555049] [--flag-pole:#8d877c]',
  live: '[--flag-bg:#fbe9c7] [--flag-fg:#6b4a06] [--flag-pole:#c98a12]',
  pending: '[--flag-bg:#fbebcb] [--flag-fg:#6e4c07] [--flag-pole:#d49a1c]',
  rejected: '[--flag-bg:#f6ddda] [--flag-fg:#8c231f] [--flag-pole:#b8322e]',
};

export const REGISTRATION_TONE: Record<RegistrationStatus, FlagTone> = {
  OPEN: 'open',
  COMING_SOON: 'soon',
  NOT_OPEN: 'closed',
  FULL: 'closed',
  CLOSED: 'closed',
};

/** 文章分类按顺序轮流用旗面四色 */
export const CATEGORY_TONES: FlagTone[] = ['red', 'blue', 'green', 'yellow'];

/**
 * 当筛选条件用的三角旗：选中时升起旗色，没选中只留旗杆和描边，移入时旗杆变成旗色。
 * 和 `flag-tag` 类一起用在链接上。
 */
export function flagTone(active: boolean, tone: FlagTone = 'navy'): string {
  return active
    ? TONE[tone]
    : '[--flag-bg:var(--color-card)] [--flag-fg:var(--color-ink)] [--flag-pole:var(--color-line)] hover:[--flag-pole:var(--color-navy)]';
}

export function FlagTag({
  tone = 'navy',
  className,
  children,
}: {
  tone?: FlagTone;
  className?: string;
  children: ReactNode;
}) {
  return <span className={clsx('flag-tag', TONE[tone], className)}>{children}</span>;
}
