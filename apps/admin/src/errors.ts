import { ApiError } from '@xmarching/api-types';
import { App, type FormInstance } from 'antd';
import { useCallback } from 'react';
import { isUnauthenticated, queryClient } from './api';
import { ME_KEY } from './auth';
import { useI18n } from './i18n';
import { toFieldErrors } from './utils';

/** 统一处理接口错误：表单校验错误标到字段上，其余用后端返回的提示（已按界面语言） */
export function useApiErrorHandler() {
  const { message } = App.useApp();
  const { t } = useI18n();
  return useCallback(
    (error: unknown, form?: FormInstance) => {
      if (isUnauthenticated(error)) {
        queryClient.setQueryData(ME_KEY, null);
        return;
      }
      if (error instanceof ApiError) {
        const fields = error.code === 'VALIDATION_FAILED' ? toFieldErrors(error.details) : [];
        if (form && fields.length) {
          form.setFields(fields);
          return;
        }
        message.error(
          error.code === 'NETWORK_ERROR' ? t('error.network') : error.message || t('error.unknown'),
        );
        return;
      }
      message.error(t('error.unknown'));
    },
    [message, t],
  );
}
