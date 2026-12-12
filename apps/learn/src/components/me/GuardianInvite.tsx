'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useConfirm } from '@xmarching/community-ui';
import { QrCode } from 'lucide-react';
import { useState } from 'react';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { awaitingMyDecision } from '@/lib/guardians';

const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/**
 * 让家长绑定我（09 §4.9）：生成一次性的二维码，家长用微信扫一扫打开就能确认绑定。
 * 二维码里的邀请码只能用一次、会过期，只给自己的家长看。
 */
export function GuardianInvite({ userId }: { userId: string }) {
  const [qr, setQr] = useState<{ image: string; expiresAt: string } | null>(null);
  const qc = useQueryClient();
  const confirm = useConfirm();
  const requests = useQuery({
    queryKey: ['guardian-requests', userId],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
    refetchInterval: qr ? 5_000 : 30_000,
    refetchOnWindowFocus: 'always',
  });
  const bindings = useQuery({
    queryKey: ['guardian-bindings', userId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/guardian-bindings', {
          params: { query: { status: 'APPROVED', pageSize: 100 } },
        }),
      ),
    refetchOnWindowFocus: 'always',
  });
  const pending = awaitingMyDecision(requests.data, userId).filter(
    (r) => r.kind === 'BIND' && r.childUserId === userId,
  );
  const parents =
    bindings.data?.items.filter((b) => b.childUserId === userId && b.status === 'APPROVED') ?? [];
  const decision = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'approve' | 'reject' | 'revoke' }) => {
      const params = { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } };
      if (action === 'revoke') {
        await call(() =>
          api.DELETE('/api/v1/me/guardian-bindings/{id}', {
            params,
            body: { reason: '孩子解除监护绑定' },
          }),
        );
      } else {
        await call(() =>
          api.POST(
            action === 'approve'
              ? '/api/v1/guardian-requests/{id}/approve'
              : '/api/v1/guardian-requests/{id}/reject',
            {
              params,
              body: { reason: action === 'approve' ? '孩子确认家长身份' : '孩子拒绝绑定' },
            },
          ),
        );
      }
    },
    onSuccess: async () => {
      setQr(null);
      await Promise.all(
        ['guardian-requests', 'guardian-bindings', 'assessment-consents', 'market-consents'].map(
          (key) => qc.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  const create = useMutation({
    mutationFn: async () => {
      const invitation = await call(() =>
        api.POST('/api/v1/me/guardian-invitations', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { inviteeRole: 'GUARDIAN' },
        }),
      );
      const url = new URL('/learn/children/bind', window.location.origin);
      url.searchParams.set('child', userId);
      url.searchParams.set('code', invitation.code);
      const encoder = await import('qrcode');
      return {
        image: await encoder.toDataURL(url.href, { width: 240, margin: 2 }),
        expiresAt: invitation.expiresAt,
      };
    },
    onSuccess: setQr,
  });

  return (
    <section id="guardian" className="mt-6 scroll-mt-24 px-4">
      <h2 className="title mb-2 text-[1.0625rem]">让家长绑定我</h2>
      <div className="card-flat px-4 py-4">
        {pending.map((r) => (
          <div key={r.id} className="mb-4 border-b border-line pb-4">
            <p className="font-semibold">请核对家长身份</p>
            <p className="mt-1 text-sm">{r.summary}</p>
            <p className="mt-1 text-sm text-muted">
              请当面确认是你的家长在操作。绑定后，家长可按设置查看学习周报、处理授权请求。
            </p>
            <div className="mt-3 flex gap-3">
              <button
                type="button"
                className="btn btn-flag btn-sm"
                disabled={decision.isPending}
                onClick={() => decision.mutate({ id: r.id, action: 'approve' })}
              >
                确认绑定
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={decision.isPending}
                onClick={() => decision.mutate({ id: r.id, action: 'reject' })}
              >
                拒绝
              </button>
            </div>
          </div>
        ))}
        {parents.map((b) => (
          <div key={b.id} className="mb-3 flex items-center justify-between">
            <span>已绑定 · {b.relationship}</span>
            <button
              type="button"
              disabled={decision.isPending}
              className="min-h-11 text-sm text-zhu underline"
              onClick={async () => {
                if (
                  await confirm({
                    title: '解除这位家长的绑定？',
                    body: '这位家长将无法查看学习周报，已有授权也会撤回。',
                    confirmText: '解除绑定',
                    tone: 'danger',
                  })
                )
                  decision.mutate({ id: b.id, action: 'revoke' });
              }}
            >
              解除绑定
            </button>
          </div>
        ))}
        {(requests.isError || bindings.isError || decision.isError) && (
          <p role="alert" className="mb-2 text-sm text-zhu">
            {errorText(decision.error ?? requests.error ?? bindings.error)}
          </p>
        )}
        {pending.length ? null : qr ? (
          <div className="flex flex-col items-center text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- 本地生成的二维码 */}
            <img
              src={qr.image}
              alt="给家长扫的绑定二维码"
              width={240}
              height={240}
              className="size-60"
            />
            <p className="mt-2 text-sm text-muted">
              请家长用微信扫一扫。{TIME.format(new Date(qr.expiresAt))} 前有效，只能用一次。
            </p>
            <p className="mt-1 text-xs text-faint">只给自己的家长看，不要发到群里。</p>
            <p className="mt-1 text-sm">扫码提交后，在这里确认绑定。</p>
            <button
              type="button"
              className="btn btn-ghost btn-sm mt-3"
              disabled={create.isPending}
              onClick={() => create.mutate()}
            >
              重新生成二维码
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <QrCode aria-hidden="true" className="size-6 shrink-0 text-navy" />
            <p className="flex-1 text-sm text-muted">
              家长绑定后能看到你的练习，帮你处理需要家长同意的事。
            </p>
            <button
              type="button"
              onClick={() => create.mutate()}
              disabled={create.isPending}
              className="btn btn-ghost btn-sm shrink-0"
            >
              {create.isPending ? '生成中…' : '出示二维码'}
            </button>
          </div>
        )}
        {create.isError && <p className="mt-3 text-sm text-zhu">{errorText(create.error)}</p>}
      </div>
    </section>
  );
}
