'use client';

import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { BadgeCheck, CircleSlash, ShieldQuestion } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { publicResultPath } from '@/lib/archive';
import { api, call } from '@/lib/client';
import { SystemIllustration } from '../brand/SystemIllustration';

const TYPES = [
  'TEAM',
  'SHOW',
  'PERSON',
  'ORG',
  'EVENT',
  'GEAR',
  'POST',
  'ANNUAL_REVIEW',
  'CERTIFICATE',
  'CREDIT',
  'PARTICIPATION_CARD',
] as const;
/** 有页面的档案才给链接 */
const LINKABLE = /^\/(teams|events|shows|people|orgs)\//;

/**
 * 核验结果卡：有效、已撤销、暂时无法核验三种状态，写明来源和时间（09 §3.19）。
 * 未成年人的记录由后端只给“某中学乐团成员”这类说法；下方回到档案或进入学堂。
 */
export function VerifyCard({ code }: { code: string }) {
  const t = useTranslations('verify');
  const tn = useTranslations('nav');
  const format = useFormatter();
  const [checkedAt] = useState(() => new Date());
  const result = useQuery({
    queryKey: ['verify', code],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/verify/{code}', { params: { path: { code } }, signal, cache: 'no-store' }),
      ),
    retry: false,
    gcTime: 0,
  });
  const date = (iso: string | Date) => format.dateTime(new Date(iso), { dateStyle: 'long' });

  if (result.isPending)
    return (
      <div aria-busy="true" className="card w-full max-w-lg px-8 py-12 text-center text-muted">
        {t('checking')}
      </div>
    );

  if (result.isError) {
    const missing = result.error instanceof ApiError && result.error.status === 404;
    return (
      <div className="card flex w-full max-w-lg flex-col items-center px-8 py-12 text-center">
        <SystemIllustration name={missing ? 'lost' : 'paused'} />
        <h1 className="mt-5 font-serif text-xl font-bold text-navy">
          {missing ? t('notFound') : t('UNAVAILABLE')}
        </h1>
        <p className="mt-2 text-sm text-muted">{missing ? t('notFoundBody') : t('failed')}</p>
      </div>
    );
  }

  const data = result.data;
  const type = TYPES.find((item) => item === data.targetType);
  const Icon =
    data.status === 'ACTIVE'
      ? BadgeCheck
      : data.status === 'REVOKED'
        ? CircleSlash
        : ShieldQuestion;
  return (
    <article className="card w-full max-w-lg overflow-hidden [overflow-wrap:anywhere]">
      <header
        className={clsx(
          'flex items-center gap-3 px-8 py-5',
          data.status === 'ACTIVE'
            ? 'bg-lv-soft text-lv-deep'
            : data.status === 'REVOKED'
              ? 'bg-zhu-soft text-accent-dark'
              : 'bg-surface text-muted',
        )}
      >
        <Icon aria-hidden="true" className="size-7 shrink-0" />
        <h1 className="font-serif text-xl font-bold">{t(data.status)}</h1>
      </header>
      <div className="px-8 py-7">
        {data.valid && data.displayName ? (
          <>
            {type && <p className="text-sm text-muted">{t(`types.${type}`)}</p>}
            <p className="mt-1 font-serif text-2xl font-bold leading-snug text-navy">
              {data.displayName}
            </p>
            {data.source && (
              <p className="mt-6 text-sm">
                <span className="text-muted">{t('source')}：</span>
                {data.source}
              </p>
            )}
            <p className="mt-2 text-sm text-muted">
              {[
                data.issuedAt && t('issued', { date: date(data.issuedAt) }),
                t('checked', { date: date(checkedAt) }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </>
        ) : (
          <p className="text-sm leading-relaxed text-muted">
            {data.status === 'REVOKED' ? t('revokedBody') : t('unavailableBody')}
            {data.revokedAt && (
              <span className="mt-2 block">{t('revokedAt', { date: date(data.revokedAt) })}</span>
            )}
          </p>
        )}
        <div className="mt-8 flex flex-wrap items-center gap-4">
          {data.valid && data.sourcePath && LINKABLE.test(data.sourcePath) && (
            <Link
              href={publicResultPath(data.sourcePath) ?? data.sourcePath}
              className="btn btn-flag"
            >
              {t('viewRecord')}
            </Link>
          )}
          {/* 学堂是同一域名下的另一个应用（多区部署），跨应用要整页跳转 */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 同上 */}
          <a href="/learn" className="link-yard">
            {tn('enterAcademy')}
          </a>
        </div>
      </div>
    </article>
  );
}
