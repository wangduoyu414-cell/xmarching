'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { HOMEWORK_KIND } from '@/lib/homework';
import { useCourses } from '@/lib/learn';
import { useMe } from '@/lib/session';
import { collectPages } from '@/lib/homework-pages';
import { emptyTarget, parseTarget, targetText } from '@/lib/review-timing';
import {
  canAssign,
  useScopes,
  workScopes,
  beijingNowInput,
  beijingInputAfter,
  beijingInputToIso,
} from '@/lib/teach';

type Kind = 'VIDEO' | 'AUDIO' | 'CHECKIN';
const KIND_HINT: Record<Kind, string> = {
  VIDEO: '学生用手机录一段交上来，你在录像上逐拍点评。',
  AUDIO: '学生录一段音交上来，适合节奏和音准练习。',
  CHECKIN: '学生完成一次练习打卡就算交了，适合每天的基本功。',
};

/**
 * 布置作业（WP2.11“老师布置：选课时、类型、截止日期”）：乐团可以布置给全团或一个声部，学习营布置给全营。
 * 截止时间按北京时间。
 */
export function HomeworkNew({ teamId, campId }: { teamId?: string; campId?: string }) {
  const { me, loading } = useMe();
  const router = useRouter();
  const key = useRef(idempotencyKey());
  const [kind, setKind] = useState<Kind>('VIDEO');
  const [requiresRecordingConsent, setRequiresRecordingConsent] = useState(true);
  const [section, setSection] = useState('');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [targetFields, setTargetFields] = useState(emptyTarget);
  const [specify, setSpecify] = useState(false);
  const needsTarget = specify && kind !== 'CHECKIN';
  const target = needsTarget ? parseTarget(targetFields) : null;
  const [courseSlug, setCourseSlug] = useState('');
  const [lessonId, setLessonId] = useState('');
  const [due, setDue] = useState(() => beijingInputAfter(7));

  const scopes = useScopes(me);
  const allowed = workScopes(scopes.data ?? []).some(
    (s) =>
      canAssign(s) &&
      (campId ? s.type === 'CAMP' && s.id === campId : s.type === 'TEAM' && s.id === teamId),
  );
  const members = useQuery({
    queryKey: ['team-members', 'manage', teamId, 'all-sections'],
    queryFn: ({ signal }) =>
      collectPages(
        (page) =>
          call(() =>
            api.GET('/api/v1/manage/teams/{id}/members', {
              params: {
                path: { id: teamId! },
                query: { status: 'CONFIRMED', pageSize: 100, page },
              },
              signal,
            }),
          ),
        signal,
      ),
    enabled: Boolean(teamId && me && allowed),
  });
  const sections = [
    ...new Map(
      (members.data?.items ?? [])
        .filter((m) => m.sectionCode)
        .map((m) => [m.sectionCode!, m.sectionName || m.sectionCode!]),
    ),
  ];
  const courses = useCourses();
  const course = useQuery({
    queryKey: ['course', courseSlug],
    queryFn: () =>
      call(() => api.GET('/api/v1/courses/{slug}', { params: { path: { slug: courseSlug } } })),
    enabled: Boolean(courseSlug),
  });

  const create = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/homework', {
          params: { header: { 'Idempotency-Key': key.current } },
          body: {
            ...(campId
              ? { scopeType: 'CAMP' as const, scopeId: campId }
              : section
                ? { scopeType: 'SECTION' as const, scopeId: teamId!, sectionCode: section }
                : { scopeType: 'TEAM' as const, scopeId: teamId! }),
            kind,
            ...(kind !== 'CHECKIN' ? { requiresRecordingConsent } : {}),
            title: title.trim(),
            instructions: instructions.trim(),
            ...(target ? { practiceTarget: target } : {}),
            dueAt: beijingInputToIso(due),
            ...(lessonId ? { lessonId } : {}),
          },
        }),
      ),
    // created=1：详情页顶部提示已布置，并给“发到班级群”
    onSuccess: (homework) => router.replace(`/teach/homework/${homework.id}?created=1`),
  });
  const valid =
    Boolean(title.trim()) &&
    Boolean(instructions.trim()) &&
    due > beijingNowInput() &&
    allowed &&
    (!needsTarget || Boolean(target));

  if (loading) return <Skeleton rows={4} />;
  if (!me) return <LoginCard />;
  if (scopes.isPending) return <Skeleton rows={2} />;
  if (scopes.isError)
    return <ErrorState error={scopes.error} retry={() => void scopes.refetch()} />;
  if (!allowed)
    return (
      <main>
        <AppBar title="布置作业" back="/teach" />
        <p className="m-4 text-muted">
          请选择由你管理的乐团或学习营。只有管理员、教练或营负责人可以布置作业。
        </p>
      </main>
    );
  return (
    <main className="pb-10">
      <AppBar title="布置作业" back={`/teach?${campId ? `camp=${campId}` : `team=${teamId}`}`} />
      <form
        className="mx-4 mt-4 max-w-2xl space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) create.mutate();
        }}
      >
        <fieldset>
          <legend className="text-sm font-semibold">类型</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(['VIDEO', 'AUDIO', 'CHECKIN'] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className={clsx(
                  'h-11 rounded-[3px] text-sm font-semibold',
                  kind === k
                    ? 'bg-navy text-white'
                    : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                )}
              >
                {HOMEWORK_KIND[k]}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-muted">{KIND_HINT[kind]}</p>
          {kind !== 'CHECKIN' && (
            <div className="card-flat mt-3 px-4 py-3">
              <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  className="size-5 shrink-0"
                  checked={requiresRecordingConsent}
                  onChange={(event) => setRequiresRecordingConsent(event.target.checked)}
                />
                未成年学员录制前，单独请家长确认
              </label>
              <p className="mt-1 text-sm text-muted">
                {requiresRecordingConsent
                  ? '只适用于这份作业。未绑定家长或家长不同意时，可改为线下示范。'
                  : '本作业不单独发起录制请求。仍须遵守当前的录制与可见范围设置。'}
              </p>
            </div>
          )}
        </fieldset>

        {teamId && (
          <label className="block text-sm font-semibold">
            布置给
            {members.isError && (
              <span className="block text-zhu">声部列表读取失败，请刷新页面后再试。</span>
            )}
            <select
              value={section}
              onChange={(event) => setSection(event.target.value)}
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
            >
              <option value="">全团</option>
              {sections.map(([code, name]) => (
                <option key={code} value={code}>
                  {name} 声部
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="block text-sm font-semibold">
          标题
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            placeholder="例如：第三套基本功，手臂与队列"
            className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
          />
        </label>

        <label className="block text-sm font-semibold">
          要求
          <textarea
            value={instructions}
            required
            onChange={(event) => setInstructions(event.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="例如：横着拍、全身入镜，完整做一遍 8×4 拍；注意第 2 拍手臂到位。"
            className="mt-1 block w-full resize-y rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
          />
        </label>

        {kind !== 'CHECKIN' && (
          <fieldset className="card-flat space-y-3 px-4 py-3">
            <label className="flex min-h-9 items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={specify}
                onChange={(event) => setSpecify(event.target.checked)}
                className="size-5"
              />
              指定练习段落和重点拍（可选）
            </label>
            {needsTarget && (
              <>
                <label className="block text-sm font-semibold">
                  段落
                  <input
                    value={targetFields.set}
                    maxLength={200}
                    placeholder="例如 第 2 段 · 第 3 个八拍"
                    onChange={(event) =>
                      setTargetFields({ ...targetFields, set: event.target.value })
                    }
                    className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ['from', '起始拍'],
                      ['to', '结束拍'],
                      ['target', '重点拍'],
                      ['speed', 'BPM（可选）'],
                    ] as const
                  ).map(([name, label]) => (
                    <label key={name} className="text-sm font-semibold">
                      {label}
                      <input
                        inputMode={name === 'speed' ? 'decimal' : 'numeric'}
                        value={targetFields[name]}
                        onChange={(event) =>
                          setTargetFields({
                            ...targetFields,
                            [name]:
                              name === 'speed'
                                ? event.target.value
                                : event.target.value.replace(/\D/g, ''),
                          })
                        }
                        maxLength={name === 'speed' ? 8 : 6}
                        className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-base font-normal"
                      />
                    </label>
                  ))}
                </div>
                <p className="break-words text-sm text-muted">
                  {target
                    ? targetText(target)
                    : '填好段落和拍号，重点拍要在起始拍与结束拍之间。速度可留空或填 20–300 BPM。'}
                </p>
              </>
            )}
          </fieldset>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold">
            对应课程（可以不选）
            <select
              value={courseSlug}
              onChange={(event) => {
                setCourseSlug(event.target.value);
                setLessonId('');
              }}
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
            >
              <option value="">不关联课时</option>
              {(courses.data ?? []).map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold">
            课时
            <select
              value={lessonId}
              onChange={(event) => setLessonId(event.target.value)}
              disabled={!courseSlug || !course.data}
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal disabled:opacity-50"
            >
              <option value="">{courseSlug ? '选一节课' : '先选课程'}</option>
              {(course.data?.lessons ?? []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        {kind === 'CHECKIN' && lessonId && (
          <p className="-mt-2 text-sm text-muted">选了课时，学生要学完这节课的打卡才算数。</p>
        )}

        <label className="block text-sm font-semibold">
          截止时间（北京时间）
          <input
            type="datetime-local"
            value={due}
            onChange={(event) => setDue(event.target.value)}
            className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-base font-normal sm:w-72"
          />
        </label>

        {create.isError && <p className="text-sm text-zhu">{errorText(create.error)}</p>}
        <button
          type="submit"
          disabled={!valid || create.isPending}
          className="btn btn-flag disabled:opacity-50"
        >
          {create.isPending ? '布置中…' : '布置给学生'}
        </button>
      </form>
    </main>
  );
}
