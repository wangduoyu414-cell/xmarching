'use client';

import { ApiError } from '@xmarching/api-types';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { CaptchaUnavailableError } from '@/lib/captcha';
import { UploadError } from '@/lib/upload';

/** 有前端文案的错误码；其他错误码显示后端的 message（只有中英文） */
const KNOWN = [
  'VALIDATION_FAILED',
  'CAPTCHA_REQUIRED',
  'CAPTCHA_FAILED',
  'VERIFY_CODE_INVALID',
  'UNAUTHENTICATED',
  'LOGIN_FAILED',
  'FORBIDDEN',
  'ACCOUNT_DISABLED',
  'ACCOUNT_DELETION_PENDING',
  'CONSENT_REQUIRED',
  'FEATURE_DISABLED',
  'NOT_FOUND',
  'PHONE_TAKEN',
  'EMAIL_TAKEN',
  'USERNAME_TAKEN',
  'PROFILE_INCOMPLETE',
  'CONSENT_OUTDATED',
  'MINOR_CONSENT_REQUIRED',
  'MINOR_NOT_ALLOWED',
  'CONTACT_NOT_VERIFIED',
  'ACCOUNT_DELETION_BLOCKED',
  'CODE_SEND_TOO_FREQUENT',
  'TOO_MANY_LOGIN_ATTEMPTS',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
  'UPSTREAM_UNAVAILABLE',
  'FILE_TYPE_NOT_ALLOWED',
  'FILE_TOO_LARGE',
  'FILE_NOT_READY',
  'MEMBERSHIP_EXISTS',
  'ID_NUMBER_IN_USE',
  'VOTE_NOT_ACTIVE',
  'VOTE_LIMIT_REACHED',
  'ALREADY_VOTED',
  'PRICE_CHANGED',
  'OUT_OF_STOCK',
  'PRODUCT_UNAVAILABLE',
  'CURRENCY_NOT_SUPPORTED',
  'INVALID_STATE_TRANSITION',
  'REGISTRATION_FULL',
  'REGISTRATION_CLOSED',
  'ALREADY_REGISTERED',
  'MEMBER_NO_INVALID',
  'NETWORK_ERROR',
] as const;
type KnownCode = (typeof KNOWN)[number];

const WAITING = new Set<string>([
  'CODE_SEND_TOO_FREQUENT',
  'TOO_MANY_LOGIN_ATTEMPTS',
  'RATE_LIMITED',
]);

/** 接口错误 → 当前语言的提示（协作文档 §5.3：前端按 code 显示自己的多语言文案） */
export function useErrorText() {
  const t = useTranslations('errors');
  return useCallback(
    (error: unknown): string => {
      if (error instanceof CaptchaUnavailableError) return t('CAPTCHA_UNAVAILABLE');
      if (error instanceof UploadError) return t('UPLOAD_FAILED');
      if (!(error instanceof ApiError)) return t('UNKNOWN');
      const known = (KNOWN as readonly string[]).includes(error.code);
      const text = known ? t(error.code as KnownCode) : error.message || t('UNKNOWN');
      if (!WAITING.has(error.code) || !error.retryAfter) return text;
      const minutes = Math.ceil(error.retryAfter / 60);
      return `${text} ${error.retryAfter < 120 ? t('retryInSeconds', { seconds: error.retryAfter }) : t('retryInMinutes', { minutes })}`;
    },
    [t],
  );
}

/**
 * 把能落到具体字段上的错误标到字段上，返回 true；其余由调用方显示在表单顶部。
 * - VALIDATION_FAILED 的 details 是 [{ field: "phone.number", message }]
 * - fields 指定错误码对应的字段，如 { PHONE_TAKEN: 'phone.number' }
 */
export function applyFieldError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  message: string,
  fields: Partial<Record<string, Path<T>>> = {},
  /** 后端字段路径与表单字段名不同时的对照，如 { 'guardian.name': 'guardianName' } */
  aliases: Record<string, Path<T>> = {},
): boolean {
  if (!(error instanceof ApiError)) return false;
  const field = fields[error.code];
  if (field) {
    setError(field, { type: 'server', message });
    return true;
  }
  if (
    error.code === 'VALIDATION_FAILED' &&
    Array.isArray(error.details) &&
    error.details.length > 0
  ) {
    for (const item of error.details as { field?: unknown; message?: unknown }[]) {
      if (typeof item.field === 'string' && typeof item.message === 'string')
        setError(aliases[item.field] ?? (item.field as Path<T>), {
          type: 'server',
          message: item.message,
        });
    }
    return true;
  }
  return false;
}
