'use client';

import { QueryClient, QueryClientProvider, useIsFetching } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { ConfirmProvider } from '@xmarching/community-ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { SessionPaused, verifySession, watchSession, type SessionHold } from '@/lib/session';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            // 没登录、没权限、不存在的不重试；弱网再试一次
            retry: (count, error) =>
              count < 1 && !(error instanceof ApiError && [401, 403, 404].includes(error.status)),
          },
        },
      }),
  );
  const path = usePathname();
  const [scope, setScope] = useState({ version: 0, stoppedLesson: '' });
  const [hold, setHold] = useState<SessionHold>(null);
  const accountChanged = useEffectEvent(() => {
    const stoppedLesson = path.startsWith('/lessons/') ? path : '';
    setScope((old) => ({ version: old.version + 1, stoppedLesson }));
  });
  useEffect(() => watchSession(client, () => accountChanged(), setHold), [client]);
  return (
    <QueryClientProvider client={client}>
      <SessionPaused value={!!hold}>
        <div
          className="contents"
          inert={!!hold}
          style={{ visibility: hold ? 'hidden' : undefined }}
        >
          <ConfirmProvider key={scope.version}>
            {scope.stoppedLesson === path ? (
              <main role="alert" className="mx-auto max-w-md px-5 py-12">
                <h1 className="title text-lg">登录状态已变化，播放已停止</h1>
                <p className="mt-2 text-sm text-muted">
                  重新进入课时后，将按当前账号核对学习权限。
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    type="button"
                    className="btn btn-navy"
                    onClick={() => setScope((old) => ({ ...old, stoppedLesson: '' }))}
                  >
                    重新进入课时
                  </button>
                  <Link className="btn btn-ghost" href="/courses">
                    返回课程
                  </Link>
                </div>
              </main>
            ) : (
              children
            )}
          </ConfirmProvider>
        </div>
      </SessionPaused>
      {hold && <SessionCheck client={client} state={hold} />}
    </QueryClientProvider>
  );
}

/** 原生模态框也遮住挂在 body 上的弹层。保留表单、录音草稿与播放位置，核验通过后手动续播。 */
function SessionCheck({ client, state }: { client: QueryClient; state: NonNullable<SessionHold> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const fetching = useIsFetching({ queryKey: ['me'], exact: true });
  useLayoutEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    const pause = (event: Event) => {
      if (event.target instanceof HTMLMediaElement) event.target.pause();
    };
    document.addEventListener('play', pause, true);
    document.querySelectorAll<HTMLMediaElement>('video, audio').forEach((media) => media.pause());
    if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => {});
    return () => {
      document.removeEventListener('play', pause, true);
      modal.close();
    };
  }, []);
  const pending = state === 'checking' || !!fetching;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="session-check-title"
      onCancel={(e) => e.preventDefault()}
      onKeyDown={(e) => e.stopPropagation()}
      className="m-auto w-[min(90vw,24rem)] rounded-card bg-white p-6 text-ink shadow-lift backdrop:bg-paper"
    >
      <h1 className="title text-lg" id="session-check-title" role="status">
        {pending ? '正在核对登录状态' : '暂时无法核对登录状态'}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        页面已暂停，请勿刷新。使用原账号核验通过后，可以继续编辑或播放。
      </p>
      <button
        type="button"
        disabled={pending}
        className="btn btn-navy mt-5"
        onClick={() => void verifySession(client)}
      >
        {pending ? '核验中…' : '重试'}
      </button>
    </dialog>
  );
}
