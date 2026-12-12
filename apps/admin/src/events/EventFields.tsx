import { Form, Input, Select } from 'antd';
import type { ReactNode } from 'react';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { useContentLocales } from '../content/content';
import { RichTextEditor } from '../content/LazyRichTextEditor';
import { useI18n } from '../i18n';
dayjs.extend(utc);
dayjs.extend(timezone);

export function LanguageSelect({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
}) {
  const { locales } = useContentLocales();
  return (
    <Select
      aria-label={useI18n().pick(['内容语言', 'Content language'])}
      value={value}
      disabled={disabled}
      onChange={onChange}
      options={locales.map((l) => ({ label: l.name, value: l.code }))}
    />
  );
}
export function TextField({
  path,
  language,
  label,
  kind = 'text',
  required = false,
  readOnly = false,
  onBusy,
}: {
  path: (string | number)[];
  language: string;
  label: string;
  kind?: 'text' | 'long' | 'rich';
  required?: boolean;
  readOnly?: boolean;
  onBusy?: (busy: boolean) => void;
}) {
  const { locales, defaultLocale } = useContentLocales();
  return (
    <>
      {locales.map((l) => (
        <Form.Item
          key={l.code}
          hidden={l.code !== language}
          name={[...path, l.code]}
          label={label + ' · ' + l.name}
          rules={required && l.code === defaultLocale ? [{ required: true, whitespace: true }] : []}
        >
          {kind === 'rich' && language === l.code ? (
            <RichTextEditor disabled={readOnly} onBusy={onBusy} />
          ) : kind === 'long' ? (
            <Input.TextArea rows={3} />
          ) : (
            <Input />
          )}
        </Form.Item>
      ))}
    </>
  );
}
export function eventTime(value: string | null | undefined, zone: string) {
  return value ? dayjs(value).tz(zone).format('YYYY-MM-DDTHH:mm:ss') : '';
}
export function utcTime(value: string, zone: string, old?: string | null) {
  if (!value) return null;
  if (old && value === eventTime(old, zone)) return old;
  const date = dayjs.tz(value, zone);
  if (!date.isValid() || date.format('YYYY-MM-DDTHH:mm') !== value.slice(0, 16))
    throw new RangeError('Invalid local time');
  return date.toISOString();
}
export function FieldGrid({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,14rem),1fr))',
        gap: '0 18px',
      }}
    >
      {children}
    </div>
  );
}
