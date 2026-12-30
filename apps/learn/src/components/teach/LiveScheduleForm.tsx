'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import {
  addMinutesInput,
  assistantCandidates,
  canScheduleLive,
  inputMinutes,
  LIVE_DURATIONS,
  LIVE_MAX_ASSISTANTS,
  liveCreateBody,
  liveFormDefaults,
  liveFormErrors,
  liveFormFromSession,
  type LiveForm,
  livePatchBody,
  type LiveSession,
  useLiveSession,
  useTeacherCourses,
} from '@/lib/live';
import { useMe } from '@/lib/session';
import {
  requireTeachingAccount,
  TeachingAccountChanged,
  teachingScope,
  teachingTargetFromQuery,
  teachQuery,
  useScopes,
  workScopes,
  type WorkScope,
} from '@/lib/teach';
import { TeachingChoices } from './TeachingChoices';
import { scopeQuery } from './LivePanel';

const scopeKey = (s: Pick<WorkScope, 'type' | 'id'>) => `${s.type}:${s.id}`;
const scopeName = (s: WorkScope) => (s.type === 'CAMP' ? `学习营 · ${s.name}` : s.name);
const backHref = (s?: Pick<WorkScope, 'type' | 'id'>) =>
  s ? `/teach?${scopeQuery(s)}&tab=live` : '/teach';

const DURATION_LABEL: Record<(typeof LIVE_DURATIONS)[number], string> = {
  45: '45 分钟',
  60: '1 小时',
  90: '1.5 小时',
  120: '2 小时',
};

const FIELD = 'mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal';

/** /teach/live/new?team=ID 或 ?camp=ID：在工作台排一场直播（B17） */
export function LiveScheduleNew({ initial }: { initial?: string }) {
  const { me, loading } = useMe();
  return <NewSchedule key={`${me?.id}:${initial ?? ''}`} me={me} loading={loading} />;
}

function NewSchedule({ me, loading }: { me: Me | null; loading: boolean }) {
  const scopes = useScopes(me, 'teaching');
  const roles = scopes.data ?? [];
  const usable = workScopes(roles).filter((s) => canScheduleLive(roles, s, me));
  const query = useSearchParams();
  const [picked, setPicked] = useState(() => teachingTargetFromQuery(query));
  const scope = teachingScope(usable, picked);
  if (scopes.isSuccess && scopes.isFetchedAfterMount && picked === null && usable[0])
    setPicked(scopeKey(usable[0]));
  const pick = (next: WorkScope) => {
    setPicked(scopeKey(next));
    window.history.replaceState(null, '', teachQuery(next, 'daily'));
  };

  return (
    <main className="pb-10">
      <AppBar title="安排直播" back={backHref(scope)} />
      {loading ? (
        <Skeleton rows={4} />
      ) : !me ? (
        <LoginCard body="老师登录后，可以给自己带的乐团或学习营排直播。" />
      ) : scopes.isPending || !scopes.isFetchedAfterMount ? (
        <Skeleton rows={4} />
      ) : scopes.isError ? (
        <ErrorState error={scopes.error} retry={() => void scopes.refetch()} />
      ) : !usable.length ? (
        <Empty
          art="lost"
          title="你现在不能排直播"
          body={
            me.isMinor
              ? '未成年账号不能排直播。账号还没填出生日期的，系统也按未成年处理，补上后再来。'
              : '直播由乐团管理员、教练或学习营负责人来排。声部长和普通成员可以在直播课表里看直播。'
          }
          action={
            <Link href="/teach" className="btn btn-ghost btn-sm">
              回到工作台
            </Link>
          }
        />
      ) : scope ? (
        <ScheduleForm me={me} scopes={usable} scope={scope} onPick={pick} />
      ) : (
        <TeachingChoices scopes={usable} onPick={pick} />
      )}
    </main>
  );
}

/** /teach/live/[id]/edit：主讲本人修改还没开始的场次 */
export function LiveScheduleEdit({ id }: { id: string }) {
  const { me, loading } = useMe();
  const scopes = useScopes(me);
  const session = useLiveSession(id, me);
  const [conflict, setConflict] = useState(false);
  const s = session.data;
  const roles = scopes.data ?? [];
  const scope =
    s && (s.audienceScope.scopeType === 'TEAM' || s.audienceScope.scopeType === 'CAMP')
      ? (workScopes(roles).find(
          (w) => w.type === s.audienceScope.scopeType && w.id === s.audienceScope.scopeId,
        ) ?? null)
      : null;

  const blocked = (title: string, body: string) => (
    <Empty
      art="lost"
      title={title}
      body={body}
      action={
        <Link href={`/live/${id}`} className="btn btn-ghost btn-sm">
          去直播间看看
        </Link>
      }
    />
  );

  return (
    <main className="pb-10">
      <AppBar title="修改直播" back={backHref(scope ?? undefined)} />
      {loading ? (
        <Skeleton rows={4} />
      ) : !me ? (
        <LoginCard />
      ) : session.isPending || scopes.isPending ? (
        <Skeleton rows={4} />
      ) : session.isError ? (
        <ErrorState error={session.error} retry={() => void session.refetch()} />
      ) : scopes.isError ? (
        <ErrorState error={scopes.error} retry={() => void scopes.refetch()} />
      ) : s!.hostUserId !== me.id ? (
        blocked('只有主讲老师能修改这场直播', '要改时间或助教，请联系这场的主讲老师。')
      ) : s!.status !== 'SCHEDULED' && s!.status !== 'MISSED' ? (
        blocked('这场直播已经开始或结束了', '只有还没开始的场次能修改。')
      ) : !scope || !canScheduleLive(roles, scope, me) ? (
        blocked(
          '这场直播不能在工作台修改',
          '全站或学校的直播请在后台修改；如果你已经不是这个乐团的管理员或教练，也改不了。',
        )
      ) : (
        <ScheduleForm
          // 版本变了（比如刚撞上别人的修改）就用最新内容重建表单
          key={`${me.id}:${s!.id}:${s!.version}`}
          me={me}
          scopes={[scope]}
          scope={scope}
          session={s!}
          notice={
            conflict
              ? '这场直播刚被别人改过（可能是运营或助教），表单已换成最新内容，请重新修改后保存。'
              : undefined
          }
          onConflict={() => {
            setConflict(true);
            void session.refetch();
          }}
        />
      )}
    </main>
  );
}

function saveError(error: unknown, editing: boolean): string {
  if (error instanceof TeachingAccountChanged) return error.message;
  if (!(error instanceof ApiError)) return errorText(error);
  switch (error.code) {
    case 'FORBIDDEN':
      return '没能保存：只有本团管理员、教练或学习营负责人能排；助教要是本范围里已确认的成年成员；课程要是你自己授课的。检查后再试。';
    case 'VALIDATION_FAILED':
      return '时间或标题不符合要求：结束要晚于开始、晚于现在，一场最长 24 小时，标题不超过 200 个字。';
    case 'INVALID_STATE_TRANSITION':
      return editing
        ? '这场直播已经开播、结束或被取消，不能再修改。'
        : '这个学习营不在开放期，现在不能排直播。';
    case 'NOT_FOUND':
      return '找不到绑定的课程，换一门或者不绑定。';
    default:
      return errorText(error);
  }
}

function ScheduleForm({
  me,
  scopes,
  scope,
  onPick,
  session,
  notice,
  onConflict,
}: {
  me: Me;
  scopes: WorkScope[];
  scope: WorkScope;
  onPick?: (s: WorkScope) => void;
  session?: LiveSession;
  notice?: string;
  onConflict?: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<LiveForm>(() =>
    session ? liveFormFromSession(session) : liveFormDefaults(),
  );
  const [tried, setTried] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  // 撞上别人的修改后表单会重建，这时人多半停在页面底部的按钮旁，把提示滚到眼前
  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView({ block: 'center' });
  }, [notice]);
  const startRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof LiveForm>(key: K, value: LiveForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const members = useQuery({
    queryKey: ['team-members', 'manage', scope.id, 'assistants', me.id, scope.type],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/manage/teams/{id}/members', {
          params: { path: { id: scope.id }, query: { status: 'CONFIRMED', pageSize: 100 } },
          signal,
        }),
      ),
    enabled: scope.type === 'TEAM',
  });
  const candidates = assistantCandidates(
    members.data?.items ?? [],
    me.id,
    session?.assistants ?? [],
  );
  const courses = useTeacherCourses(me);
  const orphanCourse =
    Boolean(form.courseId) &&
    !courses.loading &&
    !courses.items.some((c) => c.id === form.courseId);

  const errors = liveFormErrors(form);
  const minutes = inputMinutes(form.start, form.end);
  const showTime = Boolean(errors.time) && (tried || Boolean(form.start && form.end));

  const save = useMutation({
    mutationFn: async () => {
      await requireTeachingAccount(me.id);
      return session
        ? call(() =>
            api.PATCH('/api/v1/live/{id}', {
              params: { path: { id: session.id }, header: { 'Idempotency-Key': idempotencyKey() } },
              body: livePatchBody(form, session),
            }),
          )
        : call(() =>
            api.POST('/api/v1/live', {
              params: { header: { 'Idempotency-Key': idempotencyKey() } },
              body: liveCreateBody(form, scope, me.id),
            }),
          );
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(['live-session', saved.id], saved);
      void queryClient.invalidateQueries({ queryKey: ['live-sessions'] });
      router.replace(`/teach?${scopeQuery(scope)}&tab=live&live=${encodeURIComponent(saved.id)}`);
    },
    onError: (error) => {
      if (session && error instanceof ApiError && error.code === 'VERSION_CONFLICT') onConflict?.();
    },
  });

  const submit = () => {
    setTried(true);
    if (errors.title) titleRef.current?.focus();
    else if (errors.time) startRef.current?.focus();
    else if (!errors.assistants && !save.isPending) save.mutate();
  };

  return (
    <form
      noValidate
      className="mx-4 mt-4 max-w-2xl space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {notice && (
        <p
          ref={noticeRef}
          role="status"
          className="rounded-[4px] bg-teng-soft px-3 py-2.5 text-sm font-semibold text-teng-deep"
        >
          {notice}
        </p>
      )}

      <div>
        {session || scopes.length === 1 ? (
          <div className="text-sm font-semibold">
            面向
            <p className="mt-1 flex h-11 items-center rounded-[3px] bg-surface px-3 text-base font-normal text-ink">
              {scopeName(scope)}
            </p>
          </div>
        ) : (
          <label className="block text-sm font-semibold">
            面向
            <select
              value={scopeKey(scope)}
              disabled={save.isPending}
              onChange={(event) => {
                const next = teachingScope(scopes, event.target.value);
                if (!next || !onPick) return;
                onPick(next);
                set('assistantIds', []);
              }}
              className={FIELD}
            >
              {scopes.map((s) => (
                <option key={scopeKey(s)} value={scopeKey(s)}>
                  {scopeName(s)}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="mt-1 text-sm text-muted">
          只有{scope.type === 'TEAM' ? '本团成员' : '本营学员'}能在直播课表里看到、进入这场直播。
        </p>
      </div>

      <div>
        <label className="block text-sm font-semibold">
          标题
          <input
            ref={titleRef}
            value={form.title}
            onChange={(event) => set('title', event.target.value)}
            maxLength={200}
            placeholder="例如：滑步合练，第 3–5 小节"
            aria-invalid={tried && Boolean(errors.title)}
            aria-describedby={tried && errors.title ? 'live-title-error' : undefined}
            className={FIELD}
          />
        </label>
        {tried && errors.title && (
          <p id="live-title-error" className="mt-1 text-sm text-zhu">
            {errors.title}
          </p>
        )}
      </div>

      <fieldset aria-describedby={showTime ? 'live-time-error' : undefined}>
        <legend className="text-sm font-semibold">时间（北京时间）</legend>
        <div className="mt-1 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm text-muted">
            开始
            <input
              ref={startRef}
              type="datetime-local"
              value={form.start}
              onChange={(event) => {
                const start = event.target.value;
                // 改开始时间时保持时长不变
                setForm((f) => {
                  const d = inputMinutes(f.start, f.end);
                  const end = d && d > 0 ? addMinutesInput(start, d) : '';
                  return { ...f, start, end: end || f.end };
                });
              }}
              aria-invalid={showTime}
              className={clsx(FIELD, 'font-num text-ink')}
            />
          </label>
          <label className="block text-sm text-muted">
            结束
            <input
              type="datetime-local"
              value={form.end}
              onChange={(event) => set('end', event.target.value)}
              aria-invalid={showTime}
              className={clsx(FIELD, 'font-num text-ink')}
            />
          </label>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted">时长</span>
          {LIVE_DURATIONS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={minutes === m}
              onClick={() => set('end', addMinutesInput(form.start, m))}
              disabled={!form.start}
              className={clsx(
                'h-9 rounded-[3px] px-3 text-sm font-semibold disabled:opacity-50',
                minutes === m
                  ? 'bg-navy text-white'
                  : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
              )}
            >
              {DURATION_LABEL[m]}
            </button>
          ))}
        </div>
        {showTime && (
          <p id="live-time-error" className="mt-2 text-sm text-zhu">
            {errors.time}
          </p>
        )}
      </fieldset>

      <div>
        <label className="block text-sm font-semibold">
          绑定课程（可以不绑）
          <select
            value={form.courseId}
            onChange={(event) => set('courseId', event.target.value)}
            disabled={courses.loading}
            className={clsx(FIELD, 'disabled:opacity-50')}
          >
            <option value="">{courses.loading ? '正在读取你的课程…' : '不绑定'}</option>
            {orphanCourse && <option value={form.courseId}>现在绑定的课程（不是你授课的）</option>}
            {courses.items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-1 text-sm text-muted">
          {courses.loading || courses.items.length
            ? '要在直播里同步 3D 队形课件，必须绑定课程。只能绑你自己授课的课程。'
            : '你名下还没有课程，暂时绑不了。不绑也能开直播，只是不能同步 3D 课件。'}
        </p>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold">
          助教（可以不选，最多 {LIVE_MAX_ASSISTANTS} 位）
        </legend>
        {scope.type === 'CAMP' ? (
          <p className="mt-1 text-sm text-muted">
            {session?.assistants.length
              ? `现任助教：${session.assistants.map((a) => a.name).join('、')}。`
              : ''}
            学习营的直播暂时不能在这里指定助教，需要的话请平台运营在后台设置。
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">
              助教能帮你审弹幕、移出捣乱的人。可以从本团已确认的老师、教练、团长和工作人员里选；未成年账号不能当助教。
            </p>
            {members.isPending ? (
              <div className="mt-2.5 h-9 w-56 animate-pulse rounded-[3px] bg-surface" />
            ) : members.isError ? (
              <p className="mt-2.5 text-sm text-zhu">
                本团名单没取到，暂时选不了助教。
                <button
                  type="button"
                  onClick={() => void members.refetch()}
                  className="ml-1 font-semibold text-navy underline"
                >
                  再试一次
                </button>
              </p>
            ) : candidates.length ? (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {candidates.map((c) => {
                  const on = form.assistantIds.includes(c.userId);
                  return (
                    <button
                      key={c.userId}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set(
                          'assistantIds',
                          on
                            ? form.assistantIds.filter((x) => x !== c.userId)
                            : [...form.assistantIds, c.userId],
                        )
                      }
                      className={clsx(
                        'inline-flex h-9 items-center gap-1.5 rounded-[3px] px-3 text-sm font-semibold',
                        on
                          ? 'bg-navy text-white'
                          : 'bg-card text-ink shadow-[0_0_0_1px_var(--color-line)]',
                      )}
                    >
                      {on && <Check aria-hidden="true" className="size-4" />}
                      {c.name}
                      <span
                        className={clsx('text-xs font-normal', on ? 'text-white/75' : 'text-muted')}
                      >
                        {c.note}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2.5 text-sm text-muted">
                本团还没有别的老师或工作人员。到
                <Link href="/manage" className="mx-0.5 font-semibold text-navy underline">
                  学校与乐团管理
                </Link>
                里把他们加进来、设好角色，就能选为助教。
              </p>
            )}
            {errors.assistants ? (
              <p className="mt-2 text-sm text-zhu">{errors.assistants}</p>
            ) : (
              form.assistantIds.length > 0 && (
                <p className="mt-2 text-sm text-muted">已选 {form.assistantIds.length} 位。</p>
              )
            )}
          </>
        )}
      </fieldset>

      <div className="space-y-3">
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.allowBulletComments}
            onChange={(event) => set('allowBulletComments', event.target.checked)}
            className="mt-1 size-4"
          />
          <span>
            <span className="font-semibold">允许弹幕</span>
            <span className="block text-muted">学员发的弹幕要你或助教审核通过后才公开。</span>
          </span>
        </label>
        <p className="rounded-[3px] bg-surface px-3 py-2.5 text-sm text-muted">
          {session
            ? `${session.inviteOnlyMic ? '连麦只能由你邀请' : '学员可以申请连麦'}；回放${
                session.replayDownload ? '允许' : '不允许'
              }下载。这两项在后台设置。`
            : '连麦只能由你邀请（学堂暂时没有音视频）；回放不允许下载。'}
        </p>
      </div>

      {save.isError &&
        !(save.error instanceof ApiError && save.error.code === 'VERSION_CONFLICT') && (
          <p role="alert" className="text-sm text-zhu">
            {saveError(save.error, Boolean(session))}
          </p>
        )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={save.isPending}
          className="btn btn-flag disabled:opacity-50"
        >
          {save.isPending ? '正在保存…' : session ? '保存修改' : '发布直播'}
        </button>
        <Link href={backHref(scope)} className="btn btn-ghost">
          {session ? '不改了' : '先不排'}
        </Link>
      </div>
      {!session && (
        <p className="text-sm text-muted">发布后马上出现在直播课表里；到点你进直播间开播。</p>
      )}
    </form>
  );
}
