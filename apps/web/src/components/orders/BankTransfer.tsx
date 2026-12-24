'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { OrderView } from '@/lib/types';
import { Button } from '../ui/form';

export function BankTransfer({
  account,
  orderNo,
  amount,
}: {
  account: NonNullable<OrderView['bankTransfer']>;
  orderNo: string;
  amount: string;
}) {
  const t = useTranslations('shopPayment');
  const orders = useTranslations('orders');
  const [feedback, setFeedback] = useState('');
  const rows = [
    ['holder', account.bankAccountName],
    ['branch', account.bankName],
    ['account', account.bankAccountNumber],
    ['memo', orderNo],
  ] as const;
  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(label + ' · ' + t('copied'));
    } catch {
      setFeedback(t('copyManually'));
    }
  }
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold text-navy">{orders('total')}</span>
        <strong className="font-num text-2xl text-brass-dark">{amount}</strong>
      </div>
      <dl className="mt-2 divide-y divide-line border-y border-line">
        {rows.map(([key, value]) => (
          <div key={key} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
            <dt className="text-muted">{t(key)}</dt>
            <dd className="flex min-w-0 flex-1 basis-48 items-center justify-between gap-2">
              <span className="select-all break-all font-semibold text-navy">{value}</span>
              <Button
                variant="ghost"
                className="shrink-0 px-2"
                aria-label={t('copy') + ' · ' + t(key)}
                onClick={() => void copy(t(key), value)}
              >
                {t('copy')}
              </Button>
            </dd>
          </div>
        ))}
      </dl>
      <p role="status" className="text-sm font-medium text-navy">
        {feedback}
      </p>
      <p className="mt-3 leading-relaxed">{t('bankNote')}</p>
    </div>
  );
}
