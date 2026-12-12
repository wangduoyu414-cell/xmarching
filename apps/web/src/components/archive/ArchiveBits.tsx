import type { ReactNode } from 'react';
import type { Image } from '@/lib/types';

/** 档案页左栏的方图：有图用图，没有就用名称首字；手机上缩小，不占满一屏 */
export function ArchiveFace({ name, image }: { name: string; image: Image | null | undefined }) {
  return (
    <div className="card grid aspect-square w-40 place-items-center overflow-hidden sm:w-48 lg:w-full">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- 档案图片来自 CDN
        <img
          src={image.url}
          alt={image.alt || ''}
          decoding="async"
          className="size-3/4 object-contain"
        />
      ) : (
        <span aria-hidden="true" className="font-serif text-7xl font-bold text-navy/25">
          {[...name][0]}
        </span>
      )}
    </div>
  );
}

/** 左栏的一行事实：标签在左，值在右 */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-3 [overflow-wrap:anywhere]">
      <dt className="max-w-full text-muted">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

/** 状态标识：已认领、已入驻、创始合作伙伴、已确认 */
export function Badge({
  children,
  tone = 'navy',
}: {
  children: ReactNode;
  tone?: 'navy' | 'brass';
}) {
  return (
    <span
      className={
        tone === 'brass'
          ? 'inline-flex h-6 items-center rounded-btn bg-brass-light/40 px-2 text-xs font-semibold text-ink'
          : 'inline-flex h-6 items-center rounded-btn border border-navy/30 px-2 text-xs font-semibold text-navy'
      }
    >
      {children}
    </span>
  );
}

/**
 * 认领提示（09 §3.6、§5.1）：没认领的乐团、人物、机构页上的“这是你的……吗”，链到学堂认领。
 * 学堂是同域的另一个应用，用整页链接。
 */
export function ClaimNote({
  text,
  link,
  type,
  id,
  name,
}: {
  text: string;
  link: string;
  type: 'TEAM' | 'PERSON' | 'ORG';
  id: string;
  name: string;
}) {
  const href = `/learn/claim?type=${type}&id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}`;
  return (
    <p className="border-l-2 border-brass pl-4 text-sm leading-relaxed text-muted">
      {text}{' '}
      <a href={href} className="font-semibold text-navy underline underline-offset-4">
        {link}
      </a>
    </p>
  );
}
