import type { FormInstance } from 'antd';
import { ApiError } from '@xmarching/api-types';
import { toFieldErrors } from '../utils';
import type { ContentLocale } from './text';

const controls: Record<string, string> = {
  coverFileId: 'cover',
  'seo.title': 'seoTitle',
  'seo.description': 'seoDescription',
  'activity.location': 'activityLocation',
  'activity.timezone': 'activityTimezone',
  'activity.startAt': 'activityTime',
  'activity.endAt': 'activityTime',
  'activity.priceBase': 'activityPrice',
  'activity.priceOverrides': 'activityPrice',
  'activity.quota': 'activityQuota',
  'activity.registrationMode': 'activityOnline',
  'activity.registrationClosesAt': 'activityClosesAt',
  'activity.collectParticipants': 'activityCollect',
  'activity.maxPerEnrollment': 'activityMaxPer',
};
export function editorialPath(name: (string | number)[], locales: ContentLocale[]) {
  const path = name[0] === 'fields' ? name.slice(1) : [...name];
  const nested = path.slice(0, 2).join('.');
  if (Object.hasOwn(controls, nested)) path.splice(0, 2, controls[nested]);
  else if (Object.hasOwn(controls, path[0])) path[0] = controls[path[0]];
  if (
    ['title', 'summary', 'content', 'seoTitle', 'seoDescription', 'activityLocation'].includes(
      String(path[0]),
    ) &&
    path.length === 1
  ) {
    const fallback = locales.find((l) => l.isDefault);
    if (fallback) path.push(fallback.code);
  }
  return path;
}

export function focusEditorialError(
  form: FormInstance,
  error: unknown,
  locales: ContentLocale[],
  setLanguage: (code: string) => void,
  openSeo?: (code: string) => void,
) {
  const inputs =
    error instanceof ApiError
      ? error.code === 'SLUG_TAKEN'
        ? [{ name: ['slug'], errors: [error.message] }]
        : toFieldErrors(error.details)
      : ((error as { errorFields?: { name: (string | number)[]; errors: string[] }[] })
          ?.errorFields ?? []);
  const fields = inputs.map((field) => ({ ...field, name: editorialPath(field.name, locales) }));
  const first = fields[0];
  if (!first) return false;
  const code = locales.find((l) => first.name.includes(l.code))?.code;
  if (code) {
    setLanguage(code);
    if (String(first.name[0]).startsWith('seo')) openSeo?.(code);
  }
  const registered = form.getFieldsError().map((v) => v.name.join('.'));
  if (!registered.includes(first.name.join('.')) && !String(first.name[0]).startsWith('seo'))
    return false;
  const reveal = () => {
    form.setFields(fields);
    form.scrollToField(first.name, { block: 'center', focus: true });
    const input = Array.from(document.querySelectorAll('#' + CSS.escape(first.name.join('_'))))
      .reverse()
      .find((el) => !el.closest('[hidden]'));
    const wrapper =
      input?.closest('.ant-form-item') ??
      Array.from(document.querySelectorAll('.ant-form-item-has-error')).find(
        (el) => !el.closest('[hidden]'),
      );
    wrapper?.scrollIntoView?.({ block: 'center' });
    (
      wrapper?.querySelector<HTMLElement>(
        '[contenteditable="true"],textarea,input:not([type=hidden])',
      ) ?? wrapper?.querySelector('button')
    )?.focus({ preventScroll: true });
  };
  requestAnimationFrame(() => requestAnimationFrame(reveal));
  return true;
}
