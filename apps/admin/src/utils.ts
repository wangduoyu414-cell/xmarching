import type { Rule } from 'antd/es/form';
import dayjs from 'dayjs';
import type { Translate } from './i18n';

export function formatDateTime(value?: string | null): string {
  return value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '—';
}

/** 管理员密码规则，与后端一致：10–64 位，同时包含大写字母、小写字母和数字（04 文档 §21） */
export const ADMIN_PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[\s\S]{10,64}$/;

export function passwordRules(t: Translate): Rule[] {
  return [
    { required: true, message: t('common.required') },
    { pattern: ADMIN_PASSWORD_PATTERN, message: t('password.invalid') },
  ];
}

/** 生成满足密码规则的随机密码（用于新建管理员的初始密码） */
export function generatePassword(length = 16): string {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%^&*'];
  const all = sets.join('');
  const random = (max: number) => crypto.getRandomValues(new Uint32Array(1))[0]! % max;
  const chars = sets.map((set) => set[random(set.length)]!);
  while (chars.length < length) chars.push(all[random(all.length)]!);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}

/** 把 VALIDATION_FAILED 的 details（{ field: "contact.phone", message }）转换成表单字段错误 */
export function toFieldErrors(details: unknown): { name: (string | number)[]; errors: string[] }[] {
  if (!Array.isArray(details)) return [];
  const byField = new Map<string, string[]>();
  for (const item of details) {
    if (!item || typeof item.field !== 'string' || typeof item.message !== 'string') continue;
    byField.set(item.field, [...(byField.get(item.field) ?? []), item.message]);
  }
  return [...byField].map(([field, errors]) => ({
    name: field.split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : part)),
    errors,
  }));
}
