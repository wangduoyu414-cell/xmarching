'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { useMe } from '@/lib/session';

const RELATIONSHIPS = ['父亲', '母亲', '其他监护人'] as const;

/**
 * 家长扫孩子的二维码后落到这里（09 §4.9）：选和孩子的关系，确认绑定。
 * 二维码里是孩子的账号编号和一次性邀请码，邀请码只能用一次、会过期。
 */
export function BindChild({ childUserId, code }: { childUserId: string; code: string }) {
  const { me, loading } = useMe();
  const qc = useQueryClient();
  const [relationship, setRelationship] = useState<(typeof RELATIONSHIPS)[number]>('母亲');
  const bind = useMutation({
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['children'] });
      void qc.invalidateQueries({ queryKey: ['guardian-requests'] });
    },
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/me/children/bind', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { childUserId, relationship, invitationCode: code },
        }),
      ),
  });

  const body = () => {
    if (!childUserId || !code)
      return (
        <Empty
          art="lost"
          title="二维码不完整"
          body="请让孩子在“我的 → 让家长绑定我”里重新生成二维码。"
        />
      );
    if (loading) return <Skeleton rows={2} />;
    if (!me)
      return (
        <LoginCard
          title="家长先登录"
          body="请用家长自己的账号登录，登录后会回到这张邀请。"
          returnPath={'/children/bind?' + new URLSearchParams({ child: childUserId, code })}
        />
      );
    if (bind.isSuccess)
      return (
        <Empty
          art="success"
          title={bind.data.status === 'APPROVED' ? '已绑定' : '已提交，等孩子确认'}
          body="请孩子在学堂的「我的」里核对你的昵称，确认绑定后才能查看练习和处理授权。"
          action={
            <Link href="/children" className="btn btn-flag">
              去看孩子
            </Link>
          }
        />
      );
    return (
      <div className="card mx-4 mt-6 px-5 py-6">
        <p className="title text-lg">确认绑定孩子</p>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          绑定后，你能看到孩子本周的练习和出勤；摄像头、录音、投递、购买等事要经过你同意。
        </p>
        <fieldset className="mt-5">
          <legend className="text-sm font-semibold">你是孩子的</legend>
          <div className="mt-2 flex gap-2">
            {RELATIONSHIPS.map((item) => (
              <label
                key={item}
                className="flex h-11 flex-1 cursor-pointer items-center justify-center rounded-[3px] text-sm font-semibold shadow-[inset_0_0_0_1px_var(--color-line-strong)] has-[:checked]:bg-navy has-[:checked]:text-white"
              >
                <input
                  type="radio"
                  name="relationship"
                  value={item}
                  checked={relationship === item}
                  onChange={() => setRelationship(item)}
                  className="sr-only"
                />
                {item}
              </label>
            ))}
          </div>
        </fieldset>
        {bind.isError && <p className="mt-4 text-sm text-zhu">{errorText(bind.error)}</p>}
        <button
          type="button"
          onClick={() => bind.mutate()}
          disabled={bind.isPending}
          className="btn btn-flag mt-6 w-full disabled:opacity-50"
        >
          {bind.isPending ? '提交中…' : '确认绑定'}
        </button>
      </div>
    );
  };

  return (
    <main>
      <AppBar title="绑定孩子" back="/children" />
      {body()}
    </main>
  );
}
