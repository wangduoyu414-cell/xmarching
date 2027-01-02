'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useConfirm } from '@xmarching/community-ui';
import { submissionLifetime } from '@/lib/submission-attempt';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { HomeworkImagePicker } from '@/components/homework/HomeworkImages';
import { HOMEWORK_KIND, uploadMedia, UploadError } from '@/lib/homework';
import { useCourseDirectory } from '@/lib/use-course-directory';
import {
  assignmentBlock,
  segmentFields,
  segmentTarget,
  type LessonPreset,
} from '@/lib/homework-lesson';
import { useMe } from '@/lib/session';
import { sectionLabel } from '@/lib/learn';
import {
  assignmentAudience,
  AudienceChanged,
  audienceReady,
  sameAudience,
  teachingSections,
} from '@/lib/homework-audience';
import { collectPages } from '@/lib/homework-pages';
import { emptyTarget, targetText } from '@/lib/review-timing';
import {
  canAssign,
  requireTeachingAccount,
  TeachingAccountChanged,
  teachingScope,
  teachQuery,
  useScopes,
  workScopes,
  type WorkScope,
  beijingNowInput,
  beijingInputAfter,
  beijingInputToIso,
} from '@/lib/teach';
import { LessonPreparation } from './LessonPreparation';
import { TeachingChoices } from './TeachingChoices';

type Kind = 'VIDEO' | 'AUDIO' | 'CHECKIN';
const KIND_HINT: Record<Kind, string> = {
  VIDEO: '学生用手机录一段交上来，你在录像上逐拍点评。',
  AUDIO: '学生录一段音交上来，适合节奏和音准练习。',
  CHECKIN: '学生先打卡，再回到作业选择该次记录并确认提交。',
};

/**
 * 布置作业（WP2.11“老师布置：选课时、类型、截止日期”）：乐团可以布置给全团或一个声部，学习营布置给全营。
 * 截止时间按北京时间。
 */
export function HomeworkNew({ initial, preset }: { initial?: string; preset?: LessonPreset }) {
  const { me, loading } = useMe();
  const router = useRouter();
  const scopes = useScopes(me, 'teaching');
  if (loading) return <Skeleton rows={4} />;
  if (!me) return <LoginCard />;
  if (scopes.isPending || !scopes.isFetchedAfterMount) return <Skeleton rows={2} />;
  if (scopes.isError)
    return <ErrorState error={scopes.error} retry={() => void scopes.refetch()} />;
  const usable = workScopes(scopes.data).filter(canAssign);
  const scope = teachingScope(usable, initial ?? null);
  if (!scope)
    return (
      <main>
        <AppBar title="布置作业" back="/teach" />
        <TeachingChoices
          scopes={usable}
          onPick={(s) => {
            const query = new URLSearchParams(teachQuery(s, 'daily'));
            if (preset) for (const [name, value] of Object.entries(preset)) query.set(name, value);
            router.replace('/teach/homework/new?' + query);
          }}
        />
      </main>
    );
  return (
    <HomeworkForm
      key={JSON.stringify([me.id, initial, preset])}
      userId={me.id}
      scope={scope}
      preset={preset}
    />
  );
}

function HomeworkForm({
  userId,
  scope,
  preset,
}: {
  userId: string;
  scope: WorkScope;
  preset?: LessonPreset;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const request = useRef<{ signature: string; key: string } | null>(null);
  const [edited, setEdited] = useState(false);
  const [reconfirm, setReconfirm] = useState(false);
  const [lifetime] = useState(submissionLifetime);
  useEffect(() => {
    lifetime.start();
    return lifetime.stop;
  }, [lifetime]);
  const [images, setImages] = useState<File[]>([]);
  const [uploading, setUploading] = useState('');
  const uploaded = useRef(new WeakMap<File, string>());
  const [kind, setKind] = useState<Kind>('VIDEO');
  const [requiresRecordingConsent, setRequiresRecordingConsent] = useState(true);
  const [section, setSection] = useState('');
  const [customTitle, setTitle] = useState<string>();
  const [customInstructions, setInstructions] = useState<string>();
  const [draft, setTargetFields] = useState<typeof emptyTarget>();
  const [specify, setSpecify] = useState(Boolean(preset?.set));
  const needsTarget = specify && kind !== 'CHECKIN';
  const [courseSlug, setCourseSlug] = useState(preset?.course ?? '');
  const [reviewLesson, requireLessonReview] = useState(false);
  const [lessonId, setLessonId] = useState(preset?.lesson ?? '');
  const selectLesson = (value: string) => {
    setLessonId(value);
    requireLessonReview(false);
    setTargetFields(emptyTarget);
    setSpecify(false);
  };
  const [due, setDue] = useState(() => beijingInputAfter(7));

  const members = useQuery({
    queryKey: ['team-members', 'manage', scope.id, 'all-sections', userId, scope.type],
    queryFn: ({ signal }) =>
      collectPages(
        (page) =>
          call(() =>
            api.GET('/api/v1/manage/teams/{id}/members', {
              params: {
                path: { id: scope.id },
                query: { status: 'CONFIRMED', pageSize: 100, page },
              },
              signal,
            }),
          ),
        signal,
      ),
    enabled: scope.type === 'TEAM',
    refetchOnMount: 'always',
  });
  const sections = teachingSections(members.data?.items ?? [], scope.id);
  const sectionUnavailable = Boolean(section && !sections.has(section));
  const audience = assignmentAudience(scope, section);
  const rosterReady =
    scope.type !== 'TEAM' ||
    (members.isFetchedAfterMount && members.isSuccess && !sectionUnavailable);
  const audienceQuery = useQuery({
    queryKey: ['homework-audience', userId, audience],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/manage/homework-audience', {
          params: { query: audience },
          signal,
          cache: 'no-store',
        }),
      ),
    enabled: rosterReady,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const effective =
    rosterReady &&
    audienceQuery.isSuccess &&
    !audienceQuery.isFetching &&
    (scope.type !== 'TEAM' || !members.isFetching)
      ? audienceQuery.data
      : undefined;
  const sectionName = (code: string) => {
    const name = sections.get(code);
    const label = name && name !== code ? name : sectionLabel(code);
    return label.endsWith('声部') ? label : label + '声部';
  };
  const audienceLabel = scope.type === 'CAMP' ? '全营' : section ? sectionName(section) : '全团';
  const recipients = audienceReady(effective)
    ? audienceLabel + ' · ' + effective.count + ' 人'
    : '';
  const courses = useQuery({
    queryKey: ['homework-courses', userId],
    queryFn: ({ signal }) =>
      collectPages(
        (page) =>
          call(() =>
            api.GET('/api/v1/courses', {
              params: { query: { page, pageSize: 100 } },
              signal,
            }),
          ),
        signal,
      ),
  });
  const { course, lessons } = useCourseDirectory(courseSlug, userId);
  const lesson = course.isSuccess && lessons.find((l) => l.id === lessonId);
  const options = useQuery({
    queryKey: ['homework-lesson', userId, audience, lessonId, kind],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/manage/homework/lesson-options', {
          params: { query: { ...audience, lessonId, kind } },
          signal,
          cache: 'no-store',
        }),
      ),
    enabled: rosterReady && Boolean(lesson && lesson.ready && lesson.accessAllowed),
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const usable =
    lesson &&
    lesson.ready &&
    lesson.accessAllowed &&
    options.isSuccess &&
    options.data.state === 'OK';
  const segments = usable && options.data ? options.data.segments : [];
  const preselected = segments.find((s) => s.id === preset?.set);
  const targetFields =
    draft ?? (preselected ? segmentFields(preselected, preset?.count) : emptyTarget);
  const target = needsTarget ? segmentTarget(targetFields, lessonId ? segments : undefined) : null;
  // Keep lesson defaults live until the teacher starts writing. Never overwrite their edits.
  const title = customTitle ?? (lesson ? lesson.title.slice(0, 200) : '');
  const instructions =
    customInstructions ??
    (!lesson
      ? ''
      : kind === 'CHECKIN'
        ? '学完本课，完成随堂练习后，用本课的学习进度打卡并提交。'
        : (target ? '按指定拍号跟练，注意重点拍的落点。' : '跟随课时示范练习一遍。') +
          (kind === 'VIDEO' ? '请录下完整动作，保持全身入镜。' : '请录下完整练习，保持节拍清晰。'));
  const blocked =
    courseSlug && lessonId && !usable
      ? !lesson || !lesson.ready
        ? assignmentBlock.UNAVAILABLE
        : !lesson.accessAllowed
          ? assignmentBlock.LOCKED
          : options.isSuccess && options.data.state !== 'OK'
            ? assignmentBlock[options.data.state]
            : ''
      : '';

  const create = useMutation({
    mutationFn: async () => {
      const assertSession = async () => {
        if (!lifetime.active()) throw new TeachingAccountChanged('已离开布置作业页面。');
        await requireTeachingAccount(userId);
        if (!lifetime.active()) throw new TeachingAccountChanged('已离开布置作业页面。');
      };
      if (reconfirm || !audienceReady(effective)) throw new AudienceChanged();
      setUploading('核对接收名单…');
      await assertSession();
      const fresh = await audienceQuery.refetch({ throwOnError: true });
      if (!sameAudience(effective, fresh.data)) throw new AudienceChanged();
      const imageFileIds: string[] = [];
      for (const [index, file] of images.entries()) {
        const progress = (ratio: number) =>
          setUploading(
            '上传图片 ' + (index + 1) + '/' + images.length + ' · ' + Math.round(ratio * 100) + '%',
          );
        progress(0);
        const id =
          uploaded.current.get(file) ??
          (await uploadMedia(
            file,
            file.name,
            progress,
            'HOMEWORK_IMAGE',
            undefined,
            assertSession,
          ));
        uploaded.current.set(file, id);
        imageFileIds.push(id);
      }
      setUploading('');
      await assertSession();
      const body = {
        ...audience,
        audienceRevision: effective.revision,
        ...(imageFileIds.length ? { imageFileIds } : {}),
        kind,
        ...(kind !== 'CHECKIN' ? { requiresRecordingConsent } : {}),
        title: title.trim(),
        instructions: instructions.trim(),
        ...(target ? { practiceTarget: target } : {}),
        dueAt: beijingInputToIso(due),
        ...(lessonId ? { lessonId, lessonRevision: options.data?.lessonRevision } : {}),
      };
      const signature = JSON.stringify(body);
      if (request.current?.signature !== signature)
        request.current = { signature, key: idempotencyKey() };
      const { key } = request.current;
      return call(() =>
        api.POST('/api/v1/homework', {
          params: { header: { 'Idempotency-Key': key } },
          body,
        }),
      );
    },
    onError: (error) => {
      setUploading('');
      const reason =
        error instanceof ApiError
          ? (error.details as { reason?: string } | undefined)?.reason
          : undefined;
      if (
        error instanceof AudienceChanged ||
        reason === 'AUDIENCE_CHANGED' ||
        reason === 'EMPTY_SCOPE'
      ) {
        setReconfirm(true);
        if (!(error instanceof AudienceChanged)) void audienceQuery.refetch();
        if (scope.type === 'TEAM') void members.refetch();
      }
      if (reason === 'LESSON_CHANGED') {
        requireLessonReview(true);
        void course.refetch();
        void options.refetch();
      }
      if (error instanceof ApiError && error.code === 'FILE_NOT_READY')
        uploaded.current = new WeakMap();
      if (error instanceof ApiError && [400, 403, 404].includes(error.status) && lessonId) {
        void course.refetch();
        if (lesson && lesson.ready && lesson.accessAllowed) void options.refetch();
      }
    },
    // created=1：详情页顶部提示已布置，并给“发到班级群”
    onSuccess: (homework) => {
      void queryClient.invalidateQueries({ queryKey: ['homework'] });
      void queryClient.invalidateQueries({ queryKey: ['my-homework'] });
      if (lifetime.active()) router.replace(`/teach/homework/${homework.id}?created=1`);
    },
  });
  const valid =
    Boolean(title.trim()) &&
    Boolean(instructions.trim()) &&
    due > beijingNowInput() &&
    (!courseSlug || (usable && !options.isFetching)) &&
    audienceReady(effective) &&
    !reconfirm &&
    !reviewLesson &&
    (!needsTarget || Boolean(target));
  const errorInfo =
    create.error instanceof ApiError
      ? (create.error.details as { field?: string; reason?: string } | undefined)
      : undefined;
  function blockReason(reason?: string) {
    return reason && Object.hasOwn(assignmentBlock, reason)
      ? assignmentBlock[reason as keyof typeof assignmentBlock]
      : undefined;
  }
  const assignmentError =
    errorInfo?.reason === 'LESSON_CHANGED'
      ? '课时已更新，作业尚未布置。请核对最新课件、练习位置与已填要求。'
      : errorInfo?.reason === 'AUDIENCE_CHANGED' || create.error instanceof AudienceChanged
        ? '接收名单发生变化，作业尚未布置。请核对人数并重新确认。'
        : errorInfo?.field === 'practiceTarget'
          ? '课时段落或拍号已变更，请重新选择练习段落。'
          : blockReason(errorInfo?.reason);
  const audienceError =
    audienceQuery.error instanceof ApiError
      ? blockReason((audienceQuery.error.details as { reason?: string } | undefined)?.reason)
      : undefined;

  const unsent = edited && !create.isSuccess;
  const ask = useConfirm();
  const leaving = useRef(false);
  const confirmLeave = useCallback(async () => {
    if (create.isPending) return false;
    if (!unsent) return true;
    const discard = await ask({
      title: '放弃未布置的作业？',
      body: '作业尚未布置。离开后，本页的备课笔记、配图和修改都不会保留。',
      confirmText: '放弃并离开',
      cancelText: '继续编辑',
      tone: 'danger',
    });
    leaving.current = discard && lifetime.active();
    return leaving.current;
  }, [ask, create.isPending, lifetime, unsent]);
  useEffect(() => {
    if (!unsent) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (leaving.current) {
        leaving.current = false;
        return;
      }
      event.preventDefault();
      event.returnValue = true;
    };
    let approved: HTMLAnchorElement | null = null;
    const follow = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      )
        return;
      const link =
        event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || link === approved || link.target || link.hasAttribute('download')) return;
      const next = new URL(link.href);
      if (
        next.origin !== location.origin ||
        !/^\/learn(?:\/|$)/.test(next.pathname) ||
        (next.pathname === location.pathname && next.search === location.search)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      void confirmLeave().then((discard) => {
        if (!discard || !link.isConnected || link.href !== next.href) return;
        approved = link;
        link.click();
        approved = null;
      });
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', follow, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', follow, true);
    };
  }, [confirmLeave, unsent]);
  return (
    <main className="pb-10">
      <AppBar
        title="布置作业"
        back={'/teach' + teachQuery(scope, 'daily')}
        beforeBack={confirmLeave}
        right={
          <a
            href="#assignment-review"
            className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-navy"
          >
            核对作业
          </a>
        }
      />

      <form
        className="mx-4 mt-4 max-w-3xl space-y-5"
        onChangeCapture={() => {
          leaving.current = false;
          setEdited(true);
        }}
        aria-busy={create.isPending}
        inert={create.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && !create.isPending) create.mutate();
        }}
      >
        <section
          id="assignment-scope"
          className="card-flat scroll-mt-32 border-l-4 border-l-teng px-4 py-3"
          aria-label="接收范围"
        >
          <p className="title text-lg text-navy">{scope.name}</p>
          {scope.type === 'TEAM' && (
            <label className="mt-3 block text-sm font-semibold">
              布置给
              <select
                disabled={members.isPending || members.isError}
                value={section}
                onChange={(event) => {
                  setSection(event.target.value);
                  setReconfirm(false);
                  create.reset();
                }}
                className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
              >
                <option value="">全团</option>
                {sectionUnavailable && (
                  <option value={section} disabled>
                    {sectionName(section)} · 暂不可选
                  </option>
                )}
                {[...sections].map(([code]) => (
                  <option key={code} value={code}>
                    {sectionName(code)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div role="status" className="mt-2 text-sm leading-relaxed">
            {scope.type === 'TEAM' && members.isError ? (
              <button
                type="button"
                className="min-h-11 text-zhu-text underline"
                onClick={() => void members.refetch()}
              >
                名单读取失败，重新读取
              </button>
            ) : sectionUnavailable ? (
              <p className="text-zhu-text">所选声部已没有在团学员。请选择其他范围。</p>
            ) : audienceQuery.isError ? (
              <button
                type="button"
                className="min-h-11 text-zhu-text underline"
                onClick={() => void audienceQuery.refetch()}
              >
                {audienceError ?? '接收名单读取失败。'}
                重新核对
              </button>
            ) : !effective ? (
              '正在核对可接收作业的学员…'
            ) : !recipients ? (
              <p className="text-zhu-text">{assignmentBlock.EMPTY_SCOPE}</p>
            ) : (
              <p className="font-semibold text-field">接收范围 · {recipients}</p>
            )}
          </div>
        </section>
        <fieldset>
          <legend className="text-sm font-semibold">类型</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(['VIDEO', 'AUDIO', 'CHECKIN'] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => {
                  setKind(k);
                  if (errorInfo?.reason === 'RECORDING_DISABLED' && k === 'CHECKIN') create.reset();
                }}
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

        <fieldset className="card-flat min-w-0 space-y-3 px-4 py-3">
          <legend className="text-sm font-semibold">跟练课时（可选）</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="min-w-0 text-sm font-semibold">
              课程
              <select
                value={courseSlug}
                onChange={(event) => {
                  setCourseSlug(event.target.value);
                  selectLesson('');
                }}
                className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
              >
                <option value="">不关联课时</option>
                {courseSlug && !courses.data?.items.some((c) => c.slug === courseSlug) && (
                  <option value={courseSlug}>{course.data?.title ?? '已选课程'}</option>
                )}
                {courses.data?.items.map((c) => (
                  <option key={c.id} value={c.slug} disabled={!c.lessonCount}>
                    {c.title}
                    {!c.lessonCount && ' · 暂无课时'}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0 text-sm font-semibold">
              课时
              <select
                value={lessonId}
                onChange={(event) => selectLesson(event.target.value)}
                disabled={!courseSlug || !course.isSuccess}
                className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal disabled:opacity-50"
              >
                <option value="">{courseSlug ? '选一节课' : '先选课程'}</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id} disabled={!l.ready || !l.accessAllowed}>
                    {l.title}
                    {!l.ready ? ' · 未就绪' : !l.accessAllowed ? ' · 未解锁' : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {courses.isError && (
            <ErrorState error={courses.error} retry={() => void courses.refetch()} />
          )}
          {courseSlug && (
            <div aria-live="polite" className="text-sm text-muted">
              {course.isError ? (
                <ErrorState error={course.error} retry={() => void course.refetch()} />
              ) : course.isPending || options.isFetching ? (
                '正在核对课时和学员权限…'
              ) : options.isError && lesson && lesson.ready && lesson.accessAllowed ? (
                <ErrorState error={options.error} retry={() => void options.refetch()} />
              ) : blocked ? (
                <span className="text-zhu">{blocked}</span>
              ) : !lessonId ? (
                '请选一节已解锁的课时，或取消关联。'
              ) : kind === 'CHECKIN' ? (
                '学员需用这节课的学习进度打卡。'
              ) : !segments.length ? (
                '本课时没有可定位的段落。可在要求里写明练习位置。'
              ) : (
                '可从下方选择段落，学员能直接跟练指定拍。'
              )}
            </div>
          )}
        </fieldset>

        <LessonPreparation
          contextKey={JSON.stringify([audience, lessonId])}
          subject={lesson ? lesson.title : ''}
          target={target ? targetText(target) : ''}
          kind={kind}
          current={{ title, instructions }}
          apply={(nextTitle, nextInstructions) => {
            setEdited(true);
            setTitle(nextTitle);
            setInstructions(nextInstructions);
          }}
        />
        <label className="block text-sm font-semibold">
          标题
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
            }}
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

        <HomeworkImagePicker files={images} disabled={create.isPending} change={setImages} />

        {kind !== 'CHECKIN' && (!courseSlug || segments.length > 0 || specify) && (
          <fieldset className="card-flat min-w-0 space-y-3 px-4 py-3">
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
                  {lessonId ? (
                    <select
                      value={targetFields.set}
                      onChange={(event) => {
                        const segment = segments.find((s) => s.id === event.target.value);
                        setTargetFields(segment ? segmentFields(segment) : emptyTarget);
                      }}
                      className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
                    >
                      <option value="">选择练习段落</option>
                      {segments.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.id} · {s.counts} 拍 · {s.bpm} BPM
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={targetFields.set}
                      maxLength={200}
                      placeholder="例如 第 2 段 · 第 3 个八拍"
                      onChange={(event) =>
                        setTargetFields({ ...targetFields, set: event.target.value })
                      }
                      className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
                    />
                  )}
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
                    : lessonId
                      ? '请选择有效段落。拍号从段内第 1 拍开始，重点拍须在练习范围内，结束拍不得超过段长。'
                      : '填好段落和拍号，重点拍要在起始拍与结束拍之间。速度可留空或填 20–300 BPM。'}
                </p>
              </>
            )}
          </fieldset>
        )}

        <label className="block text-sm font-semibold">
          截止时间（北京时间）
          <input
            type="datetime-local"
            value={due}
            onChange={(event) => setDue(event.target.value)}
            className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-base font-normal sm:w-72"
          />
          {due <= beijingNowInput() && (
            <span className="mt-1 block text-sm text-zhu">请选择之后的截止时间。</span>
          )}
        </label>
        {create.isError && (
          <p role="alert" className="text-sm text-zhu-text">
            {create.error instanceof UploadError
              ? '图片上传中断，请检查网络后重试。'
              : create.error instanceof TeachingAccountChanged
                ? create.error.message
                : (assignmentError ?? errorText(create.error))}
          </p>
        )}
        {errorInfo?.reason === 'RECORDING_DISABLED' && kind !== 'CHECKIN' && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setKind('CHECKIN');
              create.reset();
            }}
          >
            改用打卡作业
          </button>
        )}
        <div
          id="assignment-review"
          tabIndex={-1}
          className="scroll-mt-32 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"
        >
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-navy">{scope.name}</p>
            <p className="mt-1 text-muted">
              {HOMEWORK_KIND[kind]} · {recipients || '请先核对接收范围'}
              {images.length ? ' · 配图 ' + images.length + ' 张' : ''}
            </p>
            {due && <p className="mt-1 text-muted">北京时间 {due.replace('T', ' ')} 截止</p>}
            {!valid && !create.isPending && (
              <p role="status" className="mt-2 text-navy">
                {!recipients
                  ? '请先核对接收范围。'
                  : !title.trim()
                    ? '请填写标题。'
                    : !instructions.trim()
                      ? '请填写练习要求。'
                      : due <= beijingNowInput()
                        ? '请检查截止时间。'
                        : needsTarget && !target
                          ? '请补齐练习位置和拍号。'
                          : reconfirm
                            ? '请确认新名单。'
                            : '请检查已选课程与课时。'}
              </p>
            )}
          </div>
          {reviewLesson && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!usable || options.isFetching || course.isFetching}
              onClick={() => {
                requireLessonReview(false);
                create.reset();
              }}
            >
              已核对新版课时
            </button>
          )}
          {reconfirm && audienceReady(effective) ? (
            <button
              type="button"
              className="btn btn-navy"
              onClick={() => {
                setReconfirm(false);
                create.reset();
              }}
            >
              确认新名单 · {effective.count} 人
            </button>
          ) : !recipients && !create.isPending ? (
            <a className="btn btn-ghost" href="#assignment-scope">
              查看接收范围
            </a>
          ) : null}
          <button
            type="submit"
            disabled={!valid || create.isPending || create.isSuccess}
            className="btn btn-flag disabled:opacity-50"
          >
            {create.isPending ? uploading || '布置中…' : create.isSuccess ? '已布置' : '布置给学生'}
          </button>
        </div>
      </form>
    </main>
  );
}
