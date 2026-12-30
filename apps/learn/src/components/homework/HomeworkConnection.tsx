'use client';

import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { useContext, useEffect, useEffectEvent, useLayoutEffect, useState } from 'react';
import { ErrorState } from '@/components/States';
import type { Me } from '@/lib/client';
import { recheckHomeworkAccess, temporaryHomeworkError } from '@/lib/homework-recovery';
import { SessionPaused, verifySession } from '@/lib/session';
import { submissionLifetime } from '@/lib/submission-attempt';

type Connection = { state: 'ready' | 'offline' | 'checking' } | { state: 'error'; error: unknown };

function offline() {
  return (
    !onlineManager.isOnline() || (typeof navigator !== 'undefined' && navigator.onLine === false)
  );
}

export function useHomeworkAction(enabled = true) {
  const [lifetime] = useState(submissionLifetime);
  useLayoutEffect(() => {
    if (!enabled) {
      lifetime.stop();
      return;
    }
    if (offline()) lifetime.stop();
    else lifetime.start();
    window.addEventListener('offline', lifetime.stop);
    window.addEventListener('online', lifetime.start);
    return () => {
      lifetime.stop();
      window.removeEventListener('offline', lifetime.stop);
      window.removeEventListener('online', lifetime.start);
    };
  }, [enabled, lifetime]);
  return lifetime;
}

export function useHomeworkConnection(
  actorId: string,
  reload: (signal: AbortSignal) => Promise<void>,
) {
  const client = useQueryClient();
  const sessionPaused = useContext(SessionPaused);
  const [connection, setConnection] = useState<Connection>(() => ({
    state: offline() ? 'offline' : 'ready',
  }));
  const refresh = useEffectEvent(reload);
  useLayoutEffect(() => {
    const lost = () => setConnection({ state: 'offline' });
    const restored = () => setConnection({ state: 'checking' });
    window.addEventListener('offline', lost);
    window.addEventListener('online', restored);
    return () => {
      window.removeEventListener('offline', lost);
      window.removeEventListener('online', restored);
    };
  }, []);
  useEffect(() => {
    if (connection.state !== 'checking') return;
    const controller = new AbortController();
    const verify = async () => {
      await verifySession(client);
      const account = client.getQueryState<Me | null>(['me']);
      if (account?.status === 'error') throw account.error;
      if (account?.data?.id !== actorId) throw new ApiError(401, 'UNAUTHENTICATED', '请重新登录');
    };
    void recheckHomeworkAccess(controller.signal, verify, (signal) => refresh(signal)).then(
      () => {
        if (!controller.signal.aborted) setConnection({ state: offline() ? 'offline' : 'ready' });
      },
      (error) => {
        if (!controller.signal.aborted)
          setConnection(offline() ? { state: 'offline' } : { state: 'error', error });
      },
    );
    return () => controller.abort();
  }, [connection, actorId, client]);
  const paused = sessionPaused || connection.state !== 'ready';
  const denied = connection.state === 'error' && !temporaryHomeworkError(connection.error);
  const message =
    connection.state === 'error' ? (
      <ErrorState
        error={connection.error}
        retry={() => setConnection({ state: offline() ? 'offline' : 'checking' })}
      />
    ) : paused ? (
      <div className="card-flat mx-4 mt-4 px-4 py-4 text-sm" role="status">
        <p className="font-semibold text-navy">
          {connection.state === 'offline' ? '网络已断开，操作已暂停' : '正在核对账号与作业'}
        </p>
        <p className="mt-2 text-muted">
          请保留本页。联网后先核对最新记录，再确认提交。未提交的内容不会自动发送。
        </p>
      </div>
    ) : null;
  return { paused, denied, message };
}
