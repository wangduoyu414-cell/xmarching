'use client';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { api, call } from '@/lib/client';
import { Link } from '@/i18n/navigation';
import { MePanel, useCurrentUser } from './MeShell';
import { useErrorText } from './errors';
import { Alert } from '../ui/form';
export function MessageThread({ id }: { id: string }) {
  const t = useTranslations('me'),
    ta = useTranslations('accountTools'),
    me = useCurrentUser(),
    errorText = useErrorText();
  const message = useQuery({
    queryKey: ['my-message', me.id, id],
    queryFn: () => call(() => api.GET('/api/v1/messages/{id}', { params: { path: { id } } })),
  });
  return (
    <MePanel title={message.data?.subject ?? t('messages')}>
      <Link className="text-navy underline" href="/me/messages">
        {t('messages')}
      </Link>
      {message.error && <Alert>{errorText(message.error)}</Alert>}
      {message.isPending ? (
        <p>{ta('loading')}</p>
      ) : (
        message.data && (
          <>
            <p className="my-5 whitespace-pre-wrap">{message.data.content}</p>
            {message.data.reply && (
              <blockquote className="border-l-2 border-brass pl-4 whitespace-pre-wrap">
                {message.data.reply}
              </blockquote>
            )}
          </>
        )
      )}
    </MePanel>
  );
}
