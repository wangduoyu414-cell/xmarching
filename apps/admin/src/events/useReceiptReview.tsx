import { App, Checkbox } from 'antd';
import type { Schemas } from '@xmarching/api-types';
import { settlementTime } from '../management/settlement-time';
import { useI18n } from '../i18n';
import { Money } from '../management/Resources';
import { isRow, type Row } from '../management/model';

export function useReceiptReview() {
  const { modal } = App.useApp();
  const { pick } = useI18n();

  return async (entry: Schemas['AdminRegistrationDto'], draft: Row) => {
    const refund = isRow(draft.refund);
    const record = refund ? draft.refund : draft.payment;
    if (!isRow(record)) throw new Error(pick(['请填写凭证。', 'Complete the receipt.']));
    if (!refund && !settlementTime(record.paidAt))
      throw new Error(pick(['请填写付款时间（北京时间）。', 'Enter the payment time (UTC+8).']));
    const reference = refund ? entry.paidAmount : entry.quote.display;
    const amount = record.amount;
    const currency = refund ? reference?.currency : record.currency;
    if (
      !reference ||
      typeof amount !== 'number' ||
      !Number.isSafeInteger(amount) ||
      amount < 0 ||
      record.amountBase === null ||
      typeof currency !== 'string' ||
      !/^[A-Z]{3}$/.test(currency)
    )
      throw new Error(pick(['请核对原币金额和币种。', 'Check the amount and currency.']));
    if (refund && amount === 0 && reference.amount > 0)
      throw new Error(pick(['请填写实际退回的金额。', 'Enter a positive refund amount.']));
    if (refund && amount > reference.amount)
      throw new Error(
        pick([
          '退款金额超过实收金额，请核对原币金额和单位。',
          'The refund exceeds the receipt. Check the amount and currency.',
        ]),
      );
    if (currency === 'CNY' && record.amountBase != null && record.amountBase !== amount)
      throw new Error(
        pick([
          '人民币无需折算。请清空折合人民币金额，或使其与原币金额一致。',
          'No conversion is needed for CNY. Clear the equivalent or match the original amount.',
        ]),
      );
    const submitted = settlementTime(entry.submittedAt);
    const early = !refund && submitted !== '' && settlementTime(record.paidAt) < submitted;
    const exact = amount === reference.amount && currency === reference.currency && amount > 0;
    if (!refund && exact && !early) return true;
    const partial = refund && amount < reference.amount;
    const zero =
      !refund && currency === reference.currency && amount === 0 && reference.amount === 0;
    const discrepancy = !refund && !exact;
    return new Promise<boolean>((resolve) => {
      let verified = !discrepancy;
      const dialog = modal.confirm({
        className: 'receipt-review',
        width: 540,
        centered: true,
        title: partial
          ? pick(['部分退款并结束报名？', 'Partial refund and close entry?'])
          : refund
            ? pick(['全额退款并结束报名？', 'Full refund and close entry?'])
            : zero
              ? pick(['零金额收款，请核对凭证', 'Verify the zero-amount receipt'])
              : exact
                ? pick(['付款早于报名，请核对日期', 'Payment predates the entry'])
                : pick(['实收与报价不同，请核对凭证', 'The receipt differs from the quote']),
        content: (
          <div className="receipt-details">
            <p>
              {entry.no} · {entry.teamName}
            </p>
            <p className="receipt-amounts">
              <span>
                {refund ? pick(['实收', 'Received']) : pick(['报价', 'Quote'])}
                {' · '}
                <Money {...reference} /> {reference.currency}
              </span>
              <strong>
                {refund ? pick(['本次退款', 'Refund']) : pick(['本次实收', 'Received'])}
                {' · '}
                <Money amount={amount} currency={currency} /> {currency}
              </strong>
            </p>
            {discrepancy && (
              <Checkbox
                className="receipt-difference"
                onChange={({ target }) => {
                  verified = target.checked;
                  dialog.update({ okButtonProps: { danger: true, disabled: !verified } });
                }}
              >
                {currency !== reference.currency ? (
                  pick(['已核对收款币种和金额', 'I verified the currency and amount'])
                ) : amount === reference.amount ? (
                  pick(['已核对零金额凭证', 'I verified the zero amount'])
                ) : (
                  <>
                    {amount < reference.amount
                      ? pick(['已核对少收金额', 'I verified the shortfall'])
                      : pick(['已核对多收金额', 'I verified the excess'])}
                    {' · '}
                    <Money amount={Math.abs(amount - reference.amount)} currency={currency} />{' '}
                    {currency}
                  </>
                )}
              </Checkbox>
            )}
            {!refund && typeof record.paidAt === 'string' && (
              <p>
                {pick(['付款时间（北京时间）', 'Paid at (UTC+8)'])} ·{' '}
                {settlementTime(record.paidAt)}
              </p>
            )}
            {early && (
              <p>
                {pick(['付款早于报名提交时间', 'Payment predates submission'])} · {submitted}{' '}
                (UTC+8)
              </p>
            )}
            {refund && (
              <p>
                {pick(['登记后留存', 'Retained after refund'])}
                {' · '}
                <Money amount={reference.amount - amount} currency={currency} /> {currency}
              </p>
            )}
            <div className="receipt-consequence">
              {refund ? (
                pick([
                  '只登记线下退款，网站不会转账。按登记时的北京时间入账，报名结束，无法再次退款。',
                  'Record an offline refund only. No funds are transferred. The refund is dated when recorded (UTC+8). The registration closes and no further refund can be recorded.',
                ])
              ) : (
                <>
                  {early
                    ? pick([
                        '请核对付款日期和凭证所属队伍。',
                        'Verify the payment date and the team on the receipt.',
                      ])
                    : pick(['请核对金额和币种。', 'Verify the amount and currency.'])}
                  <strong>
                    {pick([
                      '登记后报名确认，无法再次登记收款。',
                      ' Recording confirms the registration. No further receipt can be added.',
                    ])}
                  </strong>
                </>
              )}
            </div>
          </div>
        ),
        cancelText: pick(['返回核对', 'Review details']),
        okText: refund
          ? pick(['登记并释放名额', 'Record and release'])
          : zero
            ? pick(['确认零金额登记', 'Record zero amount'])
            : discrepancy
              ? pick(['按实收登记', 'Record receipt'])
              : pick(['日期无误，登记收款', 'Record payment']),
        okButtonProps: { danger: refund || discrepancy, disabled: !verified },
        autoFocusButton: 'cancel',
        onOk: () => resolve(verified),
        onCancel: () => resolve(false),
      });
    });
  };
}
