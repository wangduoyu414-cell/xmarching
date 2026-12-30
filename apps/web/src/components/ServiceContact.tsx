import { Mail, MessageCircle, Phone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { CSItem } from '@/lib/types';

/** 一位客服的联系方式：自动回复语、电话、邮箱、微信和二维码。客服浮窗和文章详情页共用 */
export function ServiceContact({
  item,
  showAutoReply = true,
}: {
  item: CSItem;
  showAutoReply?: boolean;
}) {
  const t = useTranslations('cs');
  return (
    <>
      <h3 className="mb-2 text-sm font-medium text-ink">{item.name}</h3>
      {/* 客服自动回复语（项目规划 §4.6），后台按语言维护；做成对话气泡 */}
      {showAutoReply && item.autoReply && (
        <p className="relative mb-3 ml-2 rounded-lg rounded-tl-none bg-navy/[0.06] px-3 py-2 text-sm leading-relaxed text-ink before:absolute before:-left-2 before:top-0 before:size-2 before:bg-navy/[0.06] before:[clip-path:polygon(0_0,100%_0,100%_100%)]">
          {item.autoReply}
        </p>
      )}
      <ul className="space-y-2 text-sm">
        {item.phone && (
          <li className="flex items-center gap-3">
            <Phone className="size-4 shrink-0 text-accent" aria-label={t('phone')} />
            <a
              href={`tel:${item.phone.replace(/[^\d+]/g, '')}`}
              className="inline-flex min-h-11 items-center text-ink [overflow-wrap:anywhere] hover:text-navy"
            >
              {item.phone}
            </a>
          </li>
        )}
        {item.email && (
          <li className="flex items-center gap-3">
            <Mail className="size-4 shrink-0 text-accent" aria-label={t('email')} />
            <a
              href={`mailto:${item.email}`}
              className="inline-flex min-h-11 min-w-0 items-center text-ink [overflow-wrap:anywhere] hover:text-navy"
            >
              {item.email}
            </a>
          </li>
        )}
        {item.wechatId && (
          <li className="flex items-center gap-3">
            <MessageCircle className="size-4 shrink-0 text-accent" aria-label={t('wechat')} />
            <span className="text-ink [overflow-wrap:anywhere]">{item.wechatId}</span>
          </li>
        )}
      </ul>
      {item.wechatQr && (
        <a href={item.wechatQr.url} target="_blank" rel="noreferrer" className="mt-3 block w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element -- 保持原二维码比例，点击可查看原图 */}
          <img
            src={item.wechatQr.url}
            alt={item.wechatQr.alt || t('wechatQr')}
            className="size-36 rounded border border-line bg-white object-contain p-1"
            loading="lazy"
          />
        </a>
      )}
      <p className="mt-2 text-xs text-muted">{item.workingHours}</p>
    </>
  );
}
