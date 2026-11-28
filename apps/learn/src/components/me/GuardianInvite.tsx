'use client';

import { useMutation } from '@tanstack/react-query';
import { QrCode } from 'lucide-react';
import { useState } from 'react';
import { api, call, errorText, idempotencyKey } from '@/lib/client';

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
    <section className="mt-6 px-4">
      <h2 className="title mb-2 text-[1.0625rem]">让家长绑定我</h2>
      <div className="card-flat px-4 py-4">
        {qr ? (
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
