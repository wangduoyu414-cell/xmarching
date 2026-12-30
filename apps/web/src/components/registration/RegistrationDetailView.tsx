'use client';
import { PaymentPanel } from '../payments/PaymentPanel';
import { AskLink } from '@/components/account/AskLink';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ArrowLeft, FileText, Loader2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { zonedTime } from '@/lib/format';
import { api, call } from '@/lib/client';
import { formatMoney } from '@/lib/currency';
import { fileSize } from '@/lib/file-size';
import type { EntryStatus } from '@/lib/types';
import { useErrorText } from '../account/errors';
import { MePanel, useCurrentUser } from '../account/MeShell';
import { EmptyState } from '../brand/EmptyState';
import { StatusStamp } from '../brand/StatusStamp';
import { StepBar } from '../brand/StepBar';
import { useCurrency } from '../CurrencyProvider';
import { ServiceContact } from '../ServiceContact';
import { Alert, Button, inputClass } from '../ui/form';
import { Modal } from '../ui/Modal';
import { canCancelEntry, canEditEntry, ENTRY_STAMP, ENTRY_STEPS } from './entry-status';
import { QuoteLines } from './QuoteLines';
import { ScheduleChanges } from './ScheduleChanges';

/** 进度记录里认识的动作；其他动作显示状态名 */
const ACTIONS = [
  'SUBMIT',
  'UPDATE',
  'RESUBMIT',
  'APPROVE',
  'REJECT',
  'CONFIRM_PAYMENT',
  'CANCEL',
  'REFUND',
] as const;
type Action = (typeof ACTIONS)[number];
const isAction = (value: string): value is Action => (ACTIONS as readonly string[]).includes(value);
/** 逾期未缴费时后端自动取消，取消原因写的是这个代码 */
const TIMEOUT = 'PAYMENT_TIMEOUT';

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="mt-0.5 break-words">{children}</dd>
    </div>
  );
}

/** 报名详情：进度步骤条、审核与缴费说明、报名信息、费用、进度记录；待审核或未通过可修改，待审核或待缴费可取消 */
export function RegistrationDetailView({ no }: { no: string }) {
  const t = useTranslations('registration');
  const pages = useTranslations('pages');
  const locale = useLocale();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const { currencies } = useCurrency();
  const key = ['registration', no, useCurrentUser().id, locale];
  const entry = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      call(() => api.GET('/api/v1/registrations/{no}', { params: { path: { no } }, signal })),
    gcTime: 0,
  });
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (entry.isLoading)
    return (
      <div role="status" className="flex justify-center py-16 text-navy/50">
        <span className="sr-only">{pages('loading')}</span>
        <Loader2 className="size-8 animate-spin" aria-hidden="true" />
      </div>
    );
  if (entry.isError || !entry.data)
    return (
      <div className="text-center">
        <EmptyState text={entry.error ? errorText(entry.error) : t('notFound')} />
        <Button loading={entry.isFetching} onClick={() => void entry.refetch()}>
          {pages('retry')}
        </Button>
      </div>
    );

  const data = entry.data;
  const partialRefund =
    data.status === 'REFUNDED' &&
    data.paidAmount &&
    data.refundAmount &&
    data.paidAmount.currency === data.refundAmount.currency &&
    data.refundAmount.amount < data.paidAmount.amount;
  const steps =
    data.quote.finalBase === 0
      ? ENTRY_STEPS.filter((step) => step !== 'AWAITING_PAYMENT')
      : ENTRY_STEPS;
  const date = (iso: string) => zonedTime(iso, locale);
  const money = (value: { amount: number; currency: string }) =>
    formatMoney(
      value.amount,
      value.currency,
      currencies.find((item) => item.code === value.currency)?.exponent ?? 2,
      locale,
    );
  const status = (value: string) =>
    value in ENTRY_STAMP ? t(`status.${value as EntryStatus}`) : value;

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await call(() =>
        api.POST('/api/v1/registrations/{no}/cancel', {
          params: { path: { no } },
          body: reason.trim() ? { reason: reason.trim() } : {},
        }),
      );
      queryClient.setQueryData(key, updated);
      void queryClient.invalidateQueries({ queryKey: ['my-registrations'] });
      setCancelling(false);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Link
          href="/me/registrations"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-navy hover:text-accent"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('backToList')}
        </Link>
        <AskLink type="REGISTRATION" id={data.no} name={data.no} />
      </div>
      <MePanel
        title={t('detailTitle', { no: data.no })}
        description={t('submittedAt', { time: date(data.submittedAt) })}
        actions={
          <StatusStamp tone={ENTRY_STAMP[data.status]}>
            {partialRefund ? t('partialRefund') : t(`status.${data.status}`)}
          </StatusStamp>
        }
      >
        {ENTRY_STEPS.includes(data.status) && (
          <StepBar
            steps={steps.map((step) => t(`status.${step}`))}
            current={steps.indexOf(data.status)}
          />
        )}
        <div className={clsx('text-sm', ENTRY_STEPS.includes(data.status) && 'mt-6')}>
          {data.status === 'SUBMITTED' && <p className="text-muted">{t('pendingNote')}</p>}
          {data.status === 'AWAITING_PAYMENT' && (
            <div className="border-l-4 border-brass bg-surface p-4">
              <p className="font-semibold text-navy">{t('paymentTitle')}</p>
              {data.paymentDeadlineAt && (
                <p className="mt-1 text-muted">
                  {t('deadline', { time: date(data.paymentDeadlineAt) })}
                </p>
              )}
              <PaymentPanel business="REGISTRATION" no={no} amountBase={data.quote.finalBase} />
              {data.paymentInstructions && (
                <p className="mt-2 whitespace-pre-line leading-relaxed">
                  {data.paymentInstructions}
                </p>
              )}
            </div>
          )}
          {data.status === 'CONFIRMED' && (
            <p className="text-navy">
              {t('confirmedNote')}
              {data.paidAmount && (
                <span className="ml-2 text-muted">
                  {t('paid', { amount: money(data.paidAmount) })}
                </span>
              )}
            </p>
          )}
          {data.status === 'REJECTED' && (
            <div className="border-l-4 border-accent bg-accent/5 p-4">
              <p className="font-semibold text-accent-dark">
                {t('rejectedNote', { reason: data.rejectReason || '—' })}
              </p>
              <p className="mt-1 text-muted">{t('rejectedHint')}</p>
            </div>
          )}
          {data.status === 'CANCELLED' && (
            <>
              <p className="text-muted">
                {data.cancelReason === TIMEOUT
                  ? t('timeoutNote')
                  : t('cancelledNote', { reason: data.cancelReason || '—' })}
              </p>
              <PaymentPanel
                business="REGISTRATION"
                no={no}
                amountBase={data.quote.finalBase}
                readOnly
              />
            </>
          )}
          {data.status === 'REFUNDED' && (
            <div className="space-y-2">
              <p className="font-semibold text-navy">{t('refundClosed')}</p>
              {data.paidAmount && <p>{t('paid', { amount: money(data.paidAmount) })}</p>}
              <p className="font-semibold">
                {data.refundAmount
                  ? t('refundedNote', { amount: money(data.refundAmount) })
                  : t('status.REFUNDED')}
              </p>
            </div>
          )}
        </div>
        {error && (
          <div className="mt-4">
            <Alert tone="error">{error}</Alert>
          </div>
        )}
        {(canEditEntry(data.status) || canCancelEntry(data.status)) && (
          <div className="mt-6 flex flex-wrap gap-3">
            {canEditEntry(data.status) && (
              <Link
                href={`/events/${data.event.slug}/register?edit=${data.no}`}
                className={data.status === 'REJECTED' ? 'btn btn-flag' : 'btn btn-ghost'}
              >
                {data.status === 'REJECTED' ? t('editResubmit') : t('edit')}
              </Link>
            )}
            {canCancelEntry(data.status) && (
              <Button variant="outline" onClick={() => setCancelling(true)}>
                {t('cancel')}
              </Button>
            )}
          </div>
        )}
      </MePanel>

      {['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED'].includes(data.status) && (
        <ScheduleChanges no={no} event={data.event} />
      )}
      <MePanel title={t('info')}>
        <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
          <Item label={t('event')}>
            <Link href={`/events/${data.event.slug}`} className="font-semibold hover:underline">
              {data.event.name}
            </Link>
          </Item>
          {data.division && <Item label={t('division')}>{data.division.name}</Item>}
          <Item label={t('teamName')}>{data.teamName}</Item>
          {data.organization && <Item label={t('organization')}>{data.organization}</Item>}
          <Item label={t('country')}>
            {data.country.name} · {data.city}
          </Item>
          <Item label={t('memberCount')}>{t('members', { count: data.memberCount })}</Item>
          <Item label={t('leaderName')}>
            {data.leaderName}
            <span className="block text-muted">
              {data.leaderPhone.countryCode} {data.leaderPhone.number}
            </span>
            <span className="block text-muted">{data.leaderEmail}</span>
          </Item>
          {data.memberNo && <Item label={t('memberNo')}>{data.memberNo}</Item>}
          {data.programTitle && <Item label={t('programTitle')}>{data.programTitle}</Item>}
          {data.needInvitationLetter && (
            <Item label={t('invitationLetter')}>{t('invitationLetterYes')}</Item>
          )}
          {data.remark && <Item label={t('remark')}>{data.remark}</Item>}
        </dl>
        {data.attachments.length > 0 && (
          <div className="mt-5 text-sm">
            <p className="text-muted">{t('attachments')}</p>
            <ul className="mt-1.5 divide-y divide-line border-y border-line">
              {data.attachments.map((file) => (
                <li key={file.id} className="flex items-center gap-3 py-2">
                  <FileText className="size-4 shrink-0 text-brass" aria-hidden="true" />
                  {file.url ? (
                    <a
                      href={file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 flex-1 truncate hover:underline"
                    >
                      {file.name}
                    </a>
                  ) : (
                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  )}
                  <span className="font-num text-xs text-muted">{fileSize(file.size)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </MePanel>

      <MePanel title={t('fee')}>
        <QuoteLines quote={data.quote} />
      </MePanel>

      {data.timeline.length > 0 && (
        <MePanel title={t('timeline')}>
          <ol className="ml-2 border-l-2 border-navy/40 pl-5">
            {data.timeline.map((step, index) => (
              <li key={`${step.at}-${index}`} className="relative pb-4 text-sm last:pb-0">
                <span
                  aria-hidden="true"
                  className="absolute -left-[27px] top-1 size-3 rounded-full border-2 border-accent bg-card"
                />
                <span className="font-num text-xs text-brass-dark">{date(step.at)}</span>
                <span className="ml-2 font-semibold">
                  {isAction(step.action) ? t(`action.${step.action}`) : status(step.status)}
                </span>
                {step.remark && (
                  <span className="mt-0.5 block text-muted">
                    {step.remark === TIMEOUT ? t('timeoutNote') : step.remark}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </MePanel>
      )}

      {data.customerServices.length > 0 && (
        <MePanel title={t('help')}>
          <div className="grid gap-6 sm:grid-cols-2">
            {data.customerServices.map((item) => (
              <div key={item.id}>
                <ServiceContact item={item} showAutoReply={false} />
              </div>
            ))}
          </div>
        </MePanel>
      )}

      <Modal open={cancelling} onOpenChange={setCancelling} title={t('cancelTitle')}>
        <p className="text-sm text-muted">{t('cancelConfirm')}</p>
        <label className="mt-4 block text-sm font-medium" htmlFor="cancel-reason">
          {t('cancelReason')}
        </label>
        <textarea
          id="cancel-reason"
          rows={3}
          maxLength={200}
          value={reason}
          onChange={(change) => setReason(change.target.value)}
          className={clsx(inputClass(), 'mt-1.5')}
        />
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setCancelling(false)}>
            {t('keep')}
          </Button>
          <Button variant="danger" loading={busy} onClick={cancel}>
            {t('cancel')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
