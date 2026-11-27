'use client';
import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { Schemas } from '@xmarching/api-types';
import { Link } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { useSite } from '../providers/AppProviders';
import { useErrorText } from './errors';
import { MePanel } from './MeShell';
import { EmptyState } from '../brand/EmptyState';
import { useMe } from '@/lib/session';
const categories = ['GENERAL', 'EVENT', 'TRAINING', 'SHOP', 'MEMBERSHIP', 'OTHER'] as const;
export function MyMessages({
  context,
}: {
  context?: {
    type: NonNullable<Schemas['MessageInputDto']['relatedType']>;
    id: string;
    name: string;
  };
}) {
  const ta = useTranslations('accountTools');
  const t = useTranslations('userMessages'),
    tm = useTranslations('me'),
    tp = useTranslations('pages'),
    locale = useLocale(),
    format = useFormatter(),
    site = useSite(),
    errorText = useErrorText();
  const { me } = useMe(),
    cache = useQueryClient();
  const [page, setPage] = useState(1),
    [category, choose] = useState<Schemas['MessageInputDto']['category']>(
      context
        ? (
            {
              ARTICLE: 'TRAINING',
              EVENT: 'EVENT',
              ORDER: 'SHOP',
              PRODUCT: 'SHOP',
              REGISTRATION: 'EVENT',
            } as const
          )[context.type]
        : 'GENERAL',
    ),
    [subject, setSubject] = useState(''),
    [content, setContent] = useState(''),
    [sent, setSent] = useState(false);
  const idem = useRef<{ key: string; payload: string } | null>(null);
  const list = useQuery({
    queryKey: ['my-messages', me?.id, locale, page],
    enabled: !!me,
    queryFn: () =>
      call(() => api.GET('/api/v1/me/messages', { params: { query: { page, pageSize: 10 } } })),
  });
  const submit = useMutation({
    mutationFn: async (body: Schemas['MessageInputDto']) => {
      const payload = JSON.stringify(body);
      if (idem.current?.payload !== payload) idem.current = { payload, key: crypto.randomUUID() };
      return call(() =>
        api.POST('/api/v1/messages', {
          body,
          params: { header: { 'Idempotency-Key': idem.current!.key } },
        }),
      );
    },
    onSuccess: async () => {
      idem.current = null;
      setSubject('');
      setContent('');
      setSent(true);
      setPage(1);
      await cache.invalidateQueries({ queryKey: ['my-messages', me?.id] });
    },
  });
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (submit.isPending) return;
    setSent(false);
    submit.mutate({
      category,
      subject: subject.trim(),
      content: content.trim(),
      ...(context ? { relatedType: context.type, relatedId: context.id } : {}),
    });
  };
  const box = 'w-full border border-line bg-card px-3 py-2 text-ink';
  return (
    <MePanel title={tm('messages')}>
      {context && (
        <p className="mb-3 text-muted">
          {ta('related')} · {context.name || context.id}
        </p>
      )}
      {site.features.messages && (
        <form onSubmit={send} className="mb-8 grid gap-4 border-b border-line pb-6">
          <fieldset disabled={submit.isPending} className="grid gap-4">
            <label>
              {t('category')}
              <select
                className={box}
                value={category}
                onChange={(e) => choose(e.target.value as typeof category)}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {t(c)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('subject')}
              <input
                className={box}
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setSent(false);
                }}
                required
                minLength={2}
                maxLength={100}
              />
            </label>
            <label>
              {t('content')}
              <textarea
                className={box}
                rows={4}
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  setSent(false);
                }}
                required
                minLength={5}
                maxLength={2000}
              />
            </label>
            <button
              disabled={submit.isPending || subject.trim().length < 2 || content.trim().length < 5}
              className="btn btn-navy justify-self-start"
              type="submit"
            >
              {t('send')}
            </button>
          </fieldset>
          {submit.isError && <p role="alert">{errorText(submit.error)}</p>}
          {sent && <p role="status">{t('sent')}</p>}
        </form>
      )}
      {list.isPending ? (
        <p>{tm('loading')}</p>
      ) : list.isError ? (
        <p role="alert">
          {errorText(list.error)} <button onClick={() => void list.refetch()}>{tp('retry')}</button>
        </p>
      ) : list.data.items.length === 0 ? (
        <EmptyState illustration="messages" text={t('empty')} />
      ) : (
        <ul className="space-y-4">
          {list.data.items.map((m) => (
            <li key={m.id} className="break-words border border-line bg-card p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">
                  <Link href={'/me/messages/' + m.id} className="hover:underline">
                    {m.subject}
                  </Link>
                </h2>
                <span className="text-sm text-muted">{t(m.status)}</span>
              </div>
              <p className="mb-3 text-sm text-muted">
                {t(m.category)} · {format.dateTime(new Date(m.createdAt), { dateStyle: 'medium' })}
              </p>
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.reply && (
                <div className="mt-3 border-l-2 border-brass pl-3">
                  <strong>{t('reply')}</strong>
                  <p className="whitespace-pre-wrap">{m.reply}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {list.data && list.data.total > 10 && (
        <nav className="mt-4 flex gap-3">
          <button className="btn btn-ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>
            {t('previous')}
          </button>
          <button
            className="btn btn-ghost"
            disabled={page * 10 >= list.data.total}
            onClick={() => setPage(page + 1)}
          >
            {t('next')}
          </button>
        </nav>
      )}
    </MePanel>
  );
}
