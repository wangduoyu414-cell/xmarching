import { App } from 'antd';
import type { Schemas } from '@xmarching/api-types';
import { useI18n } from '../i18n';
import { Money } from '../management/Resources';
import { isRow, type Row } from '../management/model';

export function useReceiptReview() {
  const { modal } = App.useApp();
  const { pick } = useI18n();

  return async (entry: Schemas['AdminRegistrationDto'], draft: Row) => {
    const refund = isRow(draft.refund);
    const record = refund ? draft.refund : draft.payment;
    if (!isRow(record)) return true;
    const reference = refund ? entry.paidAmount : entry.quote.display;
    const amount = record.amount;
    const currency = refund ? reference?.currency : record.currency;
    if (
      !reference ||
      typeof amount !== 'number' ||
      typeof currency !== 'string' ||
      !/^[A-Z]{3}$/.test(currency)
    )
      throw new Error(pick(['请核对原币金额和币种。', 'Check the amount and currency.']));
    if (refund && amount > reference.amount)
      throw new Error(
        pick([
          '退款金额超过实收金额，请核对原币金额和单位。',
          'The refund exceeds the receipt. Check the original currency and minor units.',
        ]),
      );
    if (currency === 'CNY' && record.amountBase != null && record.amountBase !== amount)
      throw new Error(
        pick([
          '人民币无需折算。请清空折合人民币金额，或使其与原币金额一致。',
          'No conversion is needed for CNY. Clear the equivalent or match the original amount.',
        ]),
      );
    if (amount === reference.amount && currency === reference.currency && amount > 0) return true;
    return new Promise<boolean>((resolve) => {
      modal.confirm({
        title: refund
          ? pick(['登记退款并释放名额？', 'Record the refund and release the place?'])
          : pick(['实收与报价不同，请核对凭证', 'The receipt differs from the quote']),
        content: (
          <>
            <p>
              {entry.no} · {entry.teamName}
            </p>
            <p>
              {refund ? pick(['实收', 'Received']) : pick(['报价', 'Quote'])}
              {' · '}
              <Money {...reference} /> {reference.currency}
            </p>
            <p>
              <strong>
                {refund ? pick(['本次退款', 'Refund']) : pick(['本次实收', 'Received'])}
                {' · '}
                <Money amount={amount} currency={currency} /> {currency}
              </strong>
            </p>
            {refund
              ? pick([
                  '登记后报名结束，无法再次退款。',
                  'This closes the registration. No further refund can be recorded.',
                ])
              : pick([
                  '请核对金额单位。登记后报名将变为已确认。',
                  'Check the units. Recording this receipt confirms the registration.',
                ])}
          </>
        ),
        cancelText: pick(['返回核对', 'Review details']),
        okText: refund
          ? pick(['登记并释放名额', 'Record and release'])
          : pick(['按实收登记', 'Record receipt']),
        okButtonProps: { danger: true },
        autoFocusButton: 'cancel',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  };
}
