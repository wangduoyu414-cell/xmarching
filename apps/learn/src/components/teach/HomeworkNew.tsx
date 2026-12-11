'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { HOMEWORK_KIND } from '@/lib/homework';
import { useCourses } from '@/lib/learn';
import { useMe } from '@/lib/session';
import { beijingInputAfter, beijingInputToIso } from '@/lib/teach';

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
  const [section, setSection] = useState('');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [courseSlug, setCourseSlug] = useState('');
  const [lessonId, setLessonId] = useState('');
  const [due, setDue] = useState(() => beijingInputAfter(7));

  const members = useQuery({
    queryKey: ['team-members', 'manage', teamId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/teams/{id}/members', {
          params: { path: { id: teamId! }, query: { status: 'CONFIRMED', pageSize: 100 } },
        }),
      ),
    enabled: Boolean(teamId && me),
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
            title: title.trim(),
            instructions: instructions.trim(),
            dueAt: beijingInputToIso(due),
            ...(lessonId ? { lessonId } : {}),
          },
        }),
      ),
    // created=1：详情页顶部提示已布置，并给“发到班级群”
    onSuccess: (homework) => router.replace(`/teach/homework/${homework.id}?created=1`),
  });
  const valid = Boolean(title.trim()) && Boolean(due) && Boolean(teamId || campId);

  if (loading) return <Skeleton rows={4} />;
  if (!me) return <LoginCard />;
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
        </fieldset>

        {teamId && (
          <label className="block text-sm font-semibold">
            布置给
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
            onChange={(event) => setInstructions(event.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="例如：横着拍、全身入镜，完整做一遍 8×4 拍；注意第 2 拍手臂到位。"
            className="mt-1 block w-full resize-y rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
          />
        </label>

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
