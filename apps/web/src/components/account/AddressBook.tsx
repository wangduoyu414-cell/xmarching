'use client';
import { useState, type FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { api, call } from '@/lib/client';
import type { Address } from '@/lib/types';
import { useCountries } from '@/lib/session';
import { MePanel, useCurrentUser } from './MeShell';
import { Alert, Button, inputClass } from '../ui/form';
import { QueryRetry } from './QueryRetry';
import { useErrorText } from './errors';

type Draft = Pick<
  Address,
  | 'receiverName'
  | 'phone'
  | 'country'
  | 'province'
  | 'city'
  | 'district'
  | 'addressLine'
  | 'postcode'
  | 'isDefault'
>;
const newAddress = (): Draft => ({
  receiverName: '',
  phone: { countryCode: '+86', number: '' },
  country: 'CN',
  province: '',
  city: '',
  district: '',
  addressLine: '',
  postcode: '',
  isDefault: false,
});
export function AddressBook() {
  const t = useTranslations('accountTools'),
    me = useCurrentUser(),
    countries = useCountries(),
    errorText = useErrorText(),
    qc = useQueryClient();
  const [edit, setEdit] = useState<string | null>(null),
    [draft, setDraft] = useState<Draft>(newAddress),
    [remove, setRemove] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['address-book', me.id],
    queryFn: () => call(() => api.GET('/api/v1/me/addresses')),
  });
  const action = useMutation({
    mutationFn: async (kind: 'save' | 'delete') => {
      if (kind === 'delete')
        return call(() =>
          api.DELETE('/api/v1/me/addresses/{id}', { params: { path: { id: remove! } } }),
        );
      const data = {
        receiverName: draft.receiverName.trim(),
        phone: draft.phone,
        country: draft.country,
        province: draft.province,
        city: draft.city,
        district: draft.district ?? '',
        addressLine: draft.addressLine,
        postcode: draft.postcode ?? '',
        isDefault: draft.isDefault,
      };
      if (edit === 'new') return call(() => api.POST('/api/v1/me/addresses', { body: data }));
      return call(() =>
        api.PATCH('/api/v1/me/addresses/{id}', { params: { path: { id: edit! } }, body: data }),
      );
    },
    onSuccess: async () => {
      setEdit(null);
      setRemove(null);
      await qc.invalidateQueries({
        predicate: (q) => q.queryKey.includes('addresses') || q.queryKey.includes('address-book'),
      });
    },
  });
  function start(row?: Address) {
    action.reset();
    setRemove(null);
    setEdit(row?.id ?? 'new');
    setDraft(row ? { ...row, phone: { ...row.phone } } : newAddress());
  }
  const update = (key: keyof Draft, v: string | boolean) => setDraft((s) => ({ ...s, [key]: v }));
  return (
    <MePanel title={t('addresses')}>
      {list.error && <QueryRetry query={list} />}
      {action.error && <Alert>{errorText(action.error)}</Alert>}
      <ul className="divide-y divide-line">
        {list.data?.map((row) => (
          <li className="py-4" key={row.id}>
            <p>
              <strong>{row.receiverName}</strong> · {row.phone.countryCode} {row.phone.number}{' '}
              {row.isDefault && <span className="text-navy"> · {t('default')}</span>}
            </p>
            <p>
              {[
                countries.find((c) => c.code === row.country)?.name ?? row.country,
                row.province,
                row.city,
                row.district,
                row.addressLine,
                row.postcode,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <div className="mt-2 flex gap-4">
              <button
                className="min-h-11 px-1 text-navy underline"
                disabled={action.isPending}
                onClick={() => start(row)}
              >
                {t('edit')}
              </button>
              <button
                className="min-h-11 px-1 text-navy underline"
                disabled={action.isPending}
                onClick={() => {
                  setEdit(null);
                  setRemove(row.id);
                }}
              >
                {t('delete')}
              </button>
            </div>
            {remove === row.id && (
              <div className="my-3 flex flex-wrap gap-3">
                <Button disabled={action.isPending} onClick={() => action.mutate('delete')}>
                  {t('confirmDelete')}
                </Button>
                <Button variant="outline" onClick={() => setRemove(null)}>
                  {t('cancel')}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {list.isLoading ? (
        <p>{t('loading')}</p>
      ) : !edit ? (
        <Button onClick={() => start()}>{t('newAddress')}</Button>
      ) : (
        <form
          className="mt-4 grid max-w-xl gap-3"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (!action.isPending) action.mutate('save');
          }}
        >
          <label>
            {t('recipient')}
            <input
              className={inputClass()}
              required
              value={draft.receiverName}
              onChange={(e) => update('receiverName', e.target.value)}
            />
          </label>
          <label>
            {t('country')}
            <select
              className={inputClass()}
              value={draft.country}
              onChange={(e) => {
                const c = countries.find((c) => c.code === e.target.value);
                setDraft((s) => ({
                  ...s,
                  country: e.target.value,
                  phone: { ...s.phone, countryCode: c?.callingCode ?? s.phone.countryCode },
                }));
              }}
            >
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('phone')}
            <span className="flex gap-2">
              <input
                aria-label={t('callingCode')}
                className={inputClass() + ' max-w-24'}
                value={draft.phone.countryCode}
                required
                onChange={(e) =>
                  setDraft((s) => ({ ...s, phone: { ...s.phone, countryCode: e.target.value } }))
                }
              />
              <input
                type="tel"
                className={inputClass()}
                required
                value={draft.phone.number}
                onChange={(e) =>
                  setDraft((s) => ({ ...s, phone: { ...s.phone, number: e.target.value } }))
                }
              />
            </span>
          </label>
          {(['province', 'city', 'district', 'addressLine', 'postcode'] as const).map((key) => (
            <label key={key}>
              {t(key)}
              <input
                className={inputClass()}
                required={key !== 'district' && key !== 'postcode'}
                value={draft[key] ?? ''}
                onChange={(e) => update(key, e.target.value)}
              />
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              checked={draft.isDefault}
              onChange={(e) => update('isDefault', e.target.checked)}
            />{' '}
            {t('default')}
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={action.isPending}>
              {t('save')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={action.isPending}
              onClick={() => setEdit(null)}
            >
              {t('cancel')}
            </Button>
          </div>
        </form>
      )}
    </MePanel>
  );
}
