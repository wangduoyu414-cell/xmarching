'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ecosystemCatalog } from '@xmarching/api-types/ecosystem';
import { clsx } from 'clsx';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { useMe } from '@/lib/session';

/** 选项给人看的说法（开关目录只给了代码） */
const OPTION: Record<string, string> = {
  PRIVATE: '只有自己',
  TEAM: '本团',
  PUBLIC: '公开',
  DOT: '只显示一个点',
  NICKNAME: '显示昵称',
  OFF: '不接受',
  VERIFY: '要我同意',
  ON: '直接接受',
};
/** 每项设置的一句话说明 */
const HINT: Record<string, string> = {
  'social.friendRequest': '不认识的人想加你为好友时怎么处理。',
  'work.visibility': '你上传的练习、作品谁能看到。',
  'resume.visibility': '你的履历（乐团经历、署名、证书）谁能看到。',
  'roster.display': '在本团的队形名册里，别人看到你的昵称，还是只看到一个点。',
};

/** 本人能设置、而且是几个选项之一的开关（摄像头、周报时间等在各自的页面里设置） */
const ITEMS = ecosystemCatalog.policies.filter(
  (p) => (p.scopes as readonly string[]).includes('USER') && p.options.length > 0,
);

/**
 * 隐私设置（09 §2.2 `/learn/me/privacy`）：只管自己；学校、乐团或家长定得更严的，以更严的为准。
 * 未成年人默认更严（名册只显示一个点、履历只给本团看）。
 */
export function PrivacyView() {
  const { me, loading } = useMe();
  const keys = ITEMS.map((p) => p.key);
  const resolved = useQuery({
    queryKey: ['policies', 'resolve', keys.join(',')],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/policies/resolve', { params: { query: { keys: keys.join(',') } } }),
      ),
    enabled: Boolean(me),
  });

  return (
    <main className="pb-8">
      <AppBar title="隐私设置" back="/me" />
      {loading || (me && resolved.isPending) ? (
        <Skeleton rows={4} />
      ) : !me ? (
        <LoginCard />
      ) : resolved.isError ? (
        <ErrorState error={resolved.error} retry={() => void resolved.refetch()} />
      ) : (
        <>
          <p className="px-4 pt-4 text-sm leading-relaxed text-muted">
            这些设置只管你自己。学校、乐团或家长定得更严的，以更严的为准。
          </p>
          <ul className="mt-4 space-y-3 px-4">
            {ITEMS.map((policy) => {
              const current = (Array.isArray(resolved.data) ? resolved.data : []).find(
                (r) => r.key === policy.key,
              );
              if (current && !current.featureEnabled) return null;
              return (
                <PolicyRow
                  key={policy.key}
                  policyKey={policy.key}
                  label={policy.label}
                  options={policy.options as readonly string[]}
                  choice={current?.value.choice}
                />
              );
            })}
          </ul>
        </>
      )}
    </main>
  );
}

function PolicyRow({
  policyKey,
  label,
  options,
  choice,
}: {
  policyKey: string;
  label: string;
  options: readonly string[];
  choice?: string;
}) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: async (next: string) => {
      // 先读自己这一层的版本号（没设置过时也有）
      const mine = await call(() =>
        api.GET('/api/v1/me/policies/{key}', { params: { path: { key: policyKey } } }),
      );
      return call(() =>
        api.PUT('/api/v1/me/policies/{key}', {
          params: { path: { key: policyKey }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            value: { kind: 'ENUM', choice: next },
            reason: '本人在学堂隐私设置里修改',
            version: mine.version,
          },
        }),
      );
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['policies'] }),
  });
  return (
    <li className="card-flat px-4 py-4">
      <p className="font-semibold">{label}</p>
      {HINT[policyKey] && <p className="mt-0.5 text-sm text-muted">{HINT[policyKey]}</p>}
      <div role="radiogroup" aria-label={label} className="mt-3 flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={choice === option}
            disabled={save.isPending}
            onClick={() => choice !== option && save.mutate(option)}
            className={clsx(
              'h-10 rounded-[3px] px-3 text-sm font-semibold',
              choice === option
                ? 'bg-navy text-white'
                : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
            )}
          >
            {OPTION[option] ?? option}
          </button>
        ))}
      </div>
      {save.isError && (
        <p className="mt-2 text-sm text-zhu">
          {errorText(save.error).includes('权限')
            ? '这项由学校、乐团或家长定了，不能改得更宽。'
            : errorText(save.error)}
        </p>
      )}
    </li>
  );
}
