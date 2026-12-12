'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { useMe, useSiteLocale, siteHref, learnPath, loginHref } from '@/lib/session';

const DATE = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' });

/** 邀请码落地页（09 §2.5 `/learn/join/[code]`）：乐团名、有效期；登录后一键入团 */
export function JoinTeam({ code }: { code: string }) {
  const { me, loading } = useMe();
  const locale = useSiteLocale();
  const from = '/join/' + encodeURIComponent(code);
  const queryClient = useQueryClient();
  const invite = useQuery({
    queryKey: ['invite', code],
    queryFn: () =>
      call(() => api.GET('/api/v1/invites/{idOrCode}', { params: { path: { idOrCode: code } } })),
  });
  const join = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/invites/{code}/join', {
          params: { path: { code }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {},
        }),
      ),
    onSuccess: () => {
      for (const key of ['my-teams', 'personas', 'tabs'])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });

  const body = () => {
    if (invite.isPending || loading) return <Skeleton rows={2} />;
    if (invite.isError) return <ErrorState error={invite.error} />;
    const data = invite.data;
    if (join.isSuccess)
      return (
        <Empty
          art="success"
          title={join.data.status === 'CONFIRMED' ? `已加入${data.teamName}` : '申请已提交'}
          body={
            join.data.status === 'CONFIRMED' ? '老师会收到提示。' : '乐团管理员审核后会通知你。'
          }
          action={
            <Link href="/" className="btn btn-flag">
              回到首页
            </Link>
          }
        />
      );
    return (
      <div className="card mx-4 mt-6 px-5 py-6">
        <p className="text-sm text-muted">邀请你加入</p>
        <p className="title mt-1 text-[1.5rem]">{data.teamName}</p>
        <p className="mt-2 text-sm text-muted">
          {data.available
            ? `邀请码 ${DATE.format(new Date(data.expiresAt))}前有效`
            : '邀请码已过期或人数已满，请向老师要新的。'}
          {data.available && data.requiresApproval ? '，提交后由乐团管理员审核。' : ''}
        </p>
        {!me
          ? data.available && (
              <div className="mt-5 space-y-4">
                <a
                  href={siteHref('/register?from=' + encodeURIComponent(learnPath(from)), locale)}
                  className="btn btn-flag w-full"
                >
                  注册并{data.requiresApproval ? '申请入团' : '加入乐团'}
                </a>
                <a href={loginHref(from, locale)} className="btn btn-ghost w-full">
                  已有账号，登录后加入
                </a>
              </div>
            )
          : data.available && (
              <>
                {join.isError && <p className="mt-4 text-sm text-zhu">{errorText(join.error)}</p>}
                <button
                  type="button"
                  onClick={() => join.mutate()}
                  disabled={join.isPending}
                  className="btn btn-flag mt-5 w-full disabled:opacity-50"
                >
                  {join.isPending ? '提交中…' : data.requiresApproval ? '申请加入' : '加入乐团'}
                </button>
              </>
            )}
      </div>
    );
  };

  return (
    <main>
      <AppBar title="入团" back="/teams" />
      {body()}
    </main>
  );
}
