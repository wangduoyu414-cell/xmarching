'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ScanLine } from 'lucide-react';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Section, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import { useMe } from '@/lib/session';

const KIND: Record<string, string> = {
  BIND: '绑定为家长',
  ONBOARDING: '入团或入学',
  PURCHASE: '购买课程',
  CAMERA: '使用摄像头跟练',
  OPPORTUNITY: '投递机会',
  RAW_AUDIO: '保存原始录音',
};
/** 周报里后端给出可信来源的计数，其余不显示 */
const METRICS: {
  key: 'studyMinutes' | 'checkIns' | 'completedLessons' | 'homeworkSubmitted';
  label: string;
  unit: string;
}[] = [
  { key: 'studyMinutes', label: '学习', unit: '分钟' },
  { key: 'checkIns', label: '打卡', unit: '次' },
  { key: 'completedLessons', label: '学完', unit: '课时' },
  { key: 'homeworkSubmitted', label: '交作业', unit: '次' },
];
const DATE = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' });

/**
 * 家长视图（09 §4.9）：每个孩子本周的练习和出勤；需要家长同意的事一键同意或拒绝；
 * 绑定靠孩子出示的二维码（孩子在“我的”里生成），家长用微信扫一扫打开链接确认。
 */
export function ChildrenView() {
  const { me, loading } = useMe();
  if (loading) return <Skeleton rows={3} />;
  return (
    <main>
      <AppBar title="孩子" />
      {me ? (
        <Children me={me} />
      ) : (
        <LoginCard body="家长登录后可以绑定孩子，看孩子本周的练习，处理需要你同意的事。" />
      )}
    </main>
  );
}

function Children({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const children = useQuery({
    queryKey: ['children', me.id],
    queryFn: () => call(() => api.GET('/api/v1/me/children')),
  });
  const requests = useQuery({
    queryKey: ['guardian-requests', me.id],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
  });
  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) =>
      call(() =>
        api.POST(
          approve
            ? '/api/v1/guardian-requests/{id}/approve'
            : '/api/v1/guardian-requests/{id}/reject',
          {
            params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
            body: { reason: approve ? '家长在学堂同意' : '家长在学堂拒绝' },
          },
        ),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['guardian-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['children'] });
    },
  });

  if (children.isError)
    return <ErrorState error={children.error} retry={() => void children.refetch()} />;
  const names = new Map(children.data?.map((child) => [child.id, child.nickname]));
  const pending = requests.data?.filter((r) => r.status === 'PENDING') ?? [];

  return (
    <>
      {pending.length > 0 && (
        <Section title="等你同意">
          <ul className="space-y-2">
            {pending.map((request) => (
              <li key={request.id} className="card-flat px-4 py-4">
                <p className="flex items-center gap-2 text-[0.9375rem] font-semibold">
                  <span aria-hidden="true" className="size-2 rounded-full bg-zhu" />
                  {names.get(request.childUserId) ?? '孩子'} · {KIND[request.kind] ?? request.kind}
                </p>
                <p className="mt-1 text-sm text-muted">{request.summary}</p>
                <p className="mt-1 text-xs text-faint">
                  {DATE.format(new Date(request.expiresAt))} 前处理
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: request.id, approve: true })}
                    className="btn btn-flag btn-sm"
                  >
                    同意
                  </button>
                  <button
                    type="button"
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: request.id, approve: false })}
                    className="btn btn-ghost btn-sm"
                  >
                    拒绝
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {decide.isError && <p className="mt-2 text-sm text-zhu">{errorText(decide.error)}</p>}
        </Section>
      )}

      <Section title="我的孩子">
        {children.isPending ? (
          <Skeleton rows={2} />
        ) : children.data.length ? (
          <ul className="space-y-3">
            {children.data.map((child) => (
              <li key={child.id} id={child.id}>
                <ChildCard id={child.id} nickname={child.nickname} status={child.status} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="还没有绑定孩子"
            body="让孩子在自己的学堂“我的 → 让家长绑定我”里出示二维码，用微信扫一扫打开，确认就能绑定。"
            action={<ScanLine aria-hidden="true" className="size-8 text-navy" />}
          />
        )}
      </Section>
    </>
  );
}

function ChildCard({ id, nickname, status }: { id: string; nickname: string; status: string }) {
  return (
    <div className="card px-4 py-4">
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-full bg-surface text-lg font-semibold text-navy ring-2 ring-navy ring-offset-2 ring-offset-white">
          {[...nickname][0]}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{nickname}</span>
          <span className="block text-xs text-faint">
            {status === 'APPROVED' ? '已绑定' : status === 'PENDING' ? '等孩子确认' : '已解除'}
          </span>
        </span>
        {status === 'APPROVED' && (
          <Link href={`/children/${id}`} className="text-sm font-semibold text-navy">
            设置与名单
          </Link>
        )}
      </div>
      {status === 'APPROVED' && <ChildWeekly id={id} />}
    </div>
  );
}

/** 本周：只显示后端有可信来源的计数，加上老师点评等的摘要 */
export function ChildWeekly({ id }: { id: string }) {
  const weekly = useQuery({
    queryKey: ['child-weekly', id],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/children/{id}/weekly', { params: { path: { id } } })),
  });
  if (!weekly.data) return null;
  const shown = METRICS.filter((m) => weekly.data.availableMetrics.includes(m.key));
  return (
    <>
      {shown.length > 0 && (
        <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
          {shown.map((m) => (
            <div key={m.key} className="rounded-[3px] bg-surface px-1 py-2">
              <dt className="text-xs text-muted">{m.label}</dt>
              <dd className="mt-0.5 font-num text-lg font-semibold text-navy">
                {weekly.data[m.key]}
                <span className="ml-0.5 text-xs font-normal text-faint">{m.unit}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {weekly.data.summary && (
        <p className="mt-3 text-sm leading-relaxed text-muted">{weekly.data.summary}</p>
      )}
      <p className="mt-2 text-xs text-faint">
        本周 {DATE.format(new Date(weekly.data.weekFrom))}–
        {DATE.format(new Date(weekly.data.weekTo))}
      </p>
    </>
  );
}
