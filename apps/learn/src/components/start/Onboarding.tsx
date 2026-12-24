'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Check, Search } from 'lucide-react';
import Link from 'next/link';
import { IntakeNotice, useIntake } from '@/components/IntakeNotice';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { Wordmark } from '@/components/AppBar';
import { LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey, type PersonaKind } from '@/lib/client';
import { PERSONAS, usePersonas } from '@/lib/learn';
import { useMe } from '@/lib/session';

/**
 * 第一次进入学堂（09 §2.5）：登录 → 选身份（可多选，标出主身份）→ 学员选学校或输入邀请码 → 按身份落地。
 * 14 岁以下学员的家长同意，在入团或选校之后由后端发起（WP1.3）。
 */
export function Onboarding() {
  const { me, loading } = useMe();
  const personas = usePersonas(me);
  const intake = useIntake({ kind: 'write' });
  const [step, setStep] = useState<'persona' | 'school'>('persona');

  if (loading || (me && personas.isPending)) return <Skeleton rows={4} />;
  if (!me)
    return <LoginCard title="先登录" body="登录后选身份，学堂会按身份给你安排首页和底栏。" />;
  return (
    <main className="min-h-dvh bg-white px-5 pb-10">
      <header className="flex h-14 items-center justify-between">
        <Wordmark />
        <Link
          href="/"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-navy"
        >
          返回学堂
        </Link>
      </header>
      {intake.block ? (
        <IntakeNotice state={intake} />
      ) : (
        <>
          <ol aria-label="步骤" className="mt-2 flex gap-1.5">
            {['选身份', '学校或乐团'].map((label, i) => (
              <li
                key={label}
                aria-current={(step === 'persona' ? 0 : 1) === i ? 'step' : undefined}
                className={clsx(
                  'h-1 flex-1',
                  (step === 'persona' ? 0 : 1) >= i ? 'bg-navy' : 'bg-line',
                )}
              >
                <span className="sr-only">{label}</span>
              </li>
            ))}
          </ol>
          {step === 'persona' ? (
            <PersonaStep
              existing={personas.data?.map((p) => p.persona) ?? []}
              onDone={(student) => (student ? setStep('school') : undefined)}
            />
          ) : (
            <SchoolStep />
          )}
        </>
      )}
    </main>
  );
}

function PersonaStep({
  existing,
  onDone,
}: {
  existing: PersonaKind[];
  onDone: (student: boolean) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<PersonaKind[]>(existing);
  const [primary, setPrimary] = useState<PersonaKind | null>(existing[0] ?? null);
  const save = useMutation({
    mutationFn: async () => {
      const fresh = picked.filter((kind) => !existing.includes(kind));
      // 主身份先建，后端据此给出底栏
      fresh.sort((a, b) => Number(b === primary) - Number(a === primary));
      for (const kind of fresh)
        await call(() =>
          api.POST('/api/v1/me/personas', {
            params: { header: { 'Idempotency-Key': idempotencyKey() } },
            body: { persona: kind, primary: kind === primary },
          }),
        );
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['personas'] });
      await queryClient.invalidateQueries({ queryKey: ['tabs'] });
      if (picked.includes('STUDENT')) onDone(true);
      else router.replace('/');
    },
  });

  const toggle = (kind: PersonaKind) => {
    const next = picked.includes(kind) ? picked.filter((k) => k !== kind) : [...picked, kind];
    setPicked(next);
    if (!next.includes(primary as PersonaKind)) setPrimary(next[0] ?? null);
    else if (!primary) setPrimary(kind);
  };

  return (
    <section className="mt-6">
      <h1 className="title text-[1.5rem]">你是……</h1>
      <p className="mt-1 text-sm text-muted">
        可以多选。标“主”的身份决定首页和底栏，之后在“我的”里随时切换。
      </p>
      <ul className="mt-5 space-y-2">
        {PERSONAS.map((item) => {
          const on = picked.includes(item.kind);
          return (
            <li key={item.kind} className="flex items-stretch gap-2">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(item.kind)}
                className={clsx(
                  'flex min-h-14 flex-1 items-center gap-3 rounded-[4px] px-4 text-left transition-colors',
                  on
                    ? 'bg-navy text-white'
                    : 'bg-white shadow-[inset_0_0_0_1px_var(--color-line-strong)]',
                )}
              >
                <span
                  aria-hidden="true"
                  className={clsx(
                    'grid size-5 shrink-0 place-items-center rounded-[2px]',
                    on
                      ? 'bg-teng text-navy'
                      : 'shadow-[inset_0_0_0_1.5px_var(--color-line-strong)]',
                  )}
                >
                  {on && <Check className="size-3.5" strokeWidth={3} />}
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">{item.label}</span>
                  <span className={clsx('block text-xs', on ? 'text-white/75' : 'text-faint')}>
                    {item.hint}
                  </span>
                </span>
              </button>
              {on && picked.length > 1 && (
                <button
                  type="button"
                  aria-pressed={primary === item.kind}
                  aria-label={`把${item.label}设为主身份`}
                  onClick={() => setPrimary(item.kind)}
                  className={clsx(
                    'w-12 shrink-0 rounded-[4px] text-sm font-semibold',
                    primary === item.kind ? 'bg-teng text-navy' : 'bg-surface text-faint',
                  )}
                >
                  主
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {save.isError && <p className="mt-4 text-sm text-zhu">{errorText(save.error)}</p>}
      <button
        type="button"
        disabled={!picked.length || save.isPending}
        onClick={() => save.mutate()}
        className="btn btn-flag mt-6 w-full disabled:opacity-50"
      >
        {save.isPending ? '保存中…' : '下一步'}
      </button>
    </section>
  );
}

const YEARS = (() => {
  const now = new Date().getFullYear();
  return Array.from({ length: 8 }, (_, i) => now - i);
})();

function SchoolStep() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const query = useDeferredValue(q.trim());
  const [school, setSchool] = useState<{ id: string; name: string } | null>(null);
  const [year, setYear] = useState(YEARS[0]!);
  const [code, setCode] = useState('');
  const schools = useQuery({
    queryKey: ['schools', query],
    queryFn: () =>
      call(() => api.GET('/api/v1/schools', { params: { query: { q: query, pageSize: 8 } } })),
    enabled: query.length >= 2 && !school,
  });
  const save = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/me/school-affiliations', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { schoolId: school!.id, enrollYear: year },
        }),
      ),
    onSuccess: () => router.replace('/'),
  });

  return (
    <section className="mt-6">
      <h1 className="title text-[1.5rem]">你在哪所学校？</h1>
      <p className="mt-1 text-sm text-muted">
        选了学校，学校的老师审核后就能看到你的练习；有邀请码可以直接入团。
      </p>

      <form
        className="mt-5 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (code.trim()) router.push(`/join/${encodeURIComponent(code.trim())}`);
        }}
      >
        <input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="老师给的邀请码"
          aria-label="邀请码"
          autoCapitalize="characters"
          className="h-12 min-w-0 flex-1 rounded-[3px] bg-surface px-3 text-base outline-none focus:shadow-[inset_0_0_0_2px_var(--color-qing)]"
        />
        <button type="submit" disabled={!code.trim()} className="btn btn-ghost disabled:opacity-50">
          入团
        </button>
      </form>

      <p className="my-5 text-center text-xs text-faint">或者选学校</p>
      {school ? (
        <div className="card-flat flex items-center gap-3 px-4 py-3">
          <span className="flex-1 font-semibold">{school.name}</span>
          <button
            type="button"
            onClick={() => setSchool(null)}
            className="text-sm text-navy underline underline-offset-4"
          >
            换一所
          </button>
        </div>
      ) : (
        <>
          <label className="flex h-12 items-center gap-2 rounded-[3px] bg-surface px-3 focus-within:shadow-[inset_0_0_0_2px_var(--color-qing)]">
            <Search aria-hidden="true" className="size-5 text-faint" />
            <input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="输入学校名称，至少两个字"
              aria-label="搜索学校"
              className="min-w-0 flex-1 bg-transparent text-base outline-none"
            />
          </label>
          {schools.data && (
            <ul className="mt-2 divide-y divide-line rounded-[4px] bg-white shadow-[0_0_0_1px_var(--color-line)]">
              {schools.data.items.length ? (
                schools.data.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSchool({ id: item.id, name: item.name })}
                      className="block min-h-12 w-full px-4 py-3 text-left"
                    >
                      {item.name}
                    </button>
                  </li>
                ))
              ) : (
                <li className="px-4 py-3 text-sm text-muted">
                  没找到。可以先跳过，向老师要邀请码入团。
                </li>
              )}
            </ul>
          )}
        </>
      )}
      {school && (
        <label className="mt-4 block">
          <span className="text-sm font-semibold">入学年份</span>
          <select
            value={year}
            onChange={(event) => setYear(Number(event.target.value))}
            className="mt-1 h-12 w-full rounded-[3px] bg-surface px-3 text-base"
          >
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y} 年
              </option>
            ))}
          </select>
        </label>
      )}
      {save.isError && <p className="mt-4 text-sm text-zhu">{errorText(save.error)}</p>}
      <button
        type="button"
        disabled={!school || save.isPending}
        onClick={() => save.mutate()}
        className="btn btn-flag mt-6 w-full disabled:opacity-50"
      >
        {save.isPending ? '提交中…' : '提交，等学校审核'}
      </button>
      <button
        type="button"
        onClick={() => router.replace('/')}
        className="mt-3 h-11 w-full text-sm text-muted"
      >
        先跳过
      </button>
    </section>
  );
}
