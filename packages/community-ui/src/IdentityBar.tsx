import { clsx } from 'clsx';
import { BadgeCheck } from 'lucide-react';

export const PERSONA_KEYS = [
  'STUDENT',
  'PARENT',
  'TEACHER',
  'COACH',
  'CHOREOGRAPHER',
  'ARRANGER',
  'PERFORMER',
  'EXPERT',
  'JUDGE',
  'ORG_MEMBER',
  'ENTHUSIAST',
] as const;

export type PersonaKey = (typeof PERSONA_KEYS)[number];

export const PERSONA_LABELS: Record<PersonaKey, string> = {
  STUDENT: '学员',
  PARENT: '家长',
  TEACHER: '老师',
  COACH: '教练',
  CHOREOGRAPHER: '编导',
  ARRANGER: '编曲',
  PERFORMER: '表演者',
  EXPERT: '专家',
  JUDGE: '评委',
  ORG_MEMBER: '机构成员',
  ENTHUSIAST: '爱好者',
};

export function isPersonaKey(value: string | null | undefined): value is PersonaKey {
  return Boolean(value && (PERSONA_KEYS as readonly string[]).includes(value));
}

export interface IdentityBarProps {
  displayName: string;
  /** 主身份枚举值 */
  persona?: string | null;
  /** 预翻译好的身份文案（官网八语传入；缺省使用简体中文 PERSONA_LABELS） */
  personaLabel?: string | null;
  /** 是否已通过联盟认证 */
  verified?: boolean;
  /** 预翻译好的认证文案（默认“已认证”） */
  verifiedLabel?: string;
  /** 所属乐团或机构名（09 §8.1：机构成员自动带机构名） */
  affiliation?: string | null;
  /** 声部标签（可选） */
  sectionLabel?: string | null;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * 跨端共用身份条（09 §8.1）：显示名 + 主身份 + 所属乐团/机构 + 联盟认证标记。
 * 纯展示无状态组件，官网服务端组件与学堂客户端组件都可直接复用。
 */
export function IdentityBar({
  displayName,
  persona,
  personaLabel,
  verified = false,
  verifiedLabel = '已认证',
  affiliation,
  sectionLabel,
  size = 'md',
  className,
}: IdentityBarProps) {
  const resolvedPersona = personaLabel ?? (isPersonaKey(persona) ? PERSONA_LABELS[persona] : null);
  const compact = size === 'sm';

  return (
    <span
      className={clsx(
        'inline-flex flex-wrap items-center gap-x-2 gap-y-1',
        compact ? 'text-xs' : 'text-sm',
        className,
      )}
    >
      <span className="font-semibold text-ink">{displayName}</span>
      {resolvedPersona && (
        <span className="rounded-[3px] border border-navy/30 px-1.5 py-0.5 text-xs font-semibold leading-none text-navy">
          {resolvedPersona}
        </span>
      )}
      {sectionLabel && (
        <span className="rounded-[3px] bg-surface px-1.5 py-0.5 text-xs leading-none text-muted">
          {sectionLabel}
        </span>
      )}
      {affiliation && <span className="text-xs text-muted">{affiliation}</span>}
      {verified && (
        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-lv-deep">
          <BadgeCheck aria-hidden="true" className="size-3.5 shrink-0" />
          {verifiedLabel}
        </span>
      )}
    </span>
  );
}
