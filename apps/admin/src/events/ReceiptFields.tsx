import { Form, Input } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { siteQuery } from '../content/content';
import { useI18n } from '../i18n';
import { RecordFields } from '../management/Fields';
import { isRow, type Row } from '../management/model';
import type { FieldSchema } from '../management/contract';
import { minorAmount } from './receipt-amount';

interface Props {
  schema: FieldSchema;
  refundCurrency?: string;
  draft: Row;
  update: (draft: Row) => void;
}
export function ReceiptFields({ schema, refundCurrency, draft, update }: Props) {
  const { pick } = useI18n();
  const site = useQuery(siteQuery);
  const field = refundCurrency ? 'refund' : 'payment';
  const value = draft[field];
  const record = isRow(value) ? value : {};
  const code = refundCurrency ?? String(record.currency ?? '');
  const configured =
    code === 'CNY' ? 2 : site.data?.currencies.find((c) => c.code === code)?.exponent;
  const digits =
    draft.precision === null
      ? undefined
      : typeof draft.precision === 'number'
        ? draft.precision
        : configured;
  const loading = digits == null && site.isPending && draft.precision !== null;
  const change = (next: Row, key: string) => {
    if (key === 'currency' && next.currency !== record.currency) {
      update({ [field]: { ...next, amount: undefined, amountBase: undefined } });
      return;
    }
    update({ ...draft, [field]: next });
  };
  const input = (key: 'amount' | 'amountBase', label: string, unit: string, precision: number) => {
    const raw = String(draft[key] ?? '');
    const error = raw !== '' && record[key] === null;
    const id = 'registration-' + key;
    return (
      <Form.Item
        label={label}
        htmlFor={id}
        required={key === 'amount'}
        validateStatus={error ? 'error' : undefined}
        help={
          error
            ? pick([
                `请输入有效金额，最多 ${precision} 位小数。`,
                `Enter a valid amount with up to ${precision} decimal places.`,
              ])
            : undefined
        }
      >
        <Input
          id={id}
          aria-invalid={error}
          inputMode="decimal"
          autoComplete="off"
          prefix={unit}
          maxLength={24}
          value={raw}
          disabled={loading || !code}
          onChange={(e) => {
            const text = e.target.value;
            const amount = text === '' ? undefined : minorAmount(text, precision);
            update({
              ...draft,
              precision: digits ?? null,
              [key]: text,
              [field]: { ...record, [key]: amount },
            });
          }}
        />
      </Form.Item>
    );
  };
  return (
    <>
      {!refundCurrency && (
        <RecordFields
          schema={schema}
          value={record}
          omit={['amount', 'amountBase', 'method', 'paidAt', 'remark']}
          onChange={change}
          language="zh-CN"
        />
      )}
      {input(
        'amount',
        refundCurrency
          ? pick(['本次退款金额', 'Refund amount'])
          : pick(['本次实收金额', 'Amount received']),
        code === 'CNY'
          ? pick(['人民币元', 'CNY'])
          : digits == null && !loading
            ? pick([code + ' 最小单位', code + ' minor units'])
            : code,
        digits ?? 0,
      )}
      {code &&
        code !== 'CNY' &&
        input(
          'amountBase',
          pick(['折合人民币（选填）', 'CNY equivalent (optional)']),
          pick(['元', 'CNY']),
          2,
        )}
      <RecordFields
        schema={schema}
        value={record}
        omit={['amount', 'amountBase', 'currency']}
        onChange={change}
        language="zh-CN"
      />
    </>
  );
}
