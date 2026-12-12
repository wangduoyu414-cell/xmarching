'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { Camera, FolderOpen } from 'lucide-react';
import Link from 'next/link';
import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import { beijingToday, dayLabel, useRecentCheckIns } from '@/lib/checkin';
import {
  baseType,
  type Homework,
  isPastDue,
  recordingAllowed,
  recordingScope,
  UploadError,
  uploadMedia,
} from '@/lib/homework';
import { RecordingDecision } from './RecordingDecision';
import { targetText } from '@/lib/review-timing';
import { AudioRecorder } from './AudioRecorder';
import { submissionAttempt, submissionLifetime } from '@/lib/submission-attempt';

/** 和后台“上传限制”的默认值一致（作业录像、录音 200 MB） */
const MAX_BYTES = 200 * 1024 * 1024;

/** 重交的内容和被退回的那份一样（后端按同一请求返回了旧的那份） */
class SameAsReturned extends Error {}
class ConsentChanged extends Error {}
class SessionChanged extends Error {}

function submitError(error: unknown): string {
  if (error instanceof ConsentChanged) return '作业或授权状态已变化，请核对后重新选择素材。';
  if (error instanceof SessionChanged)
    return '登录账号已变化，旧素材已停止提交。请刷新页面后重新选择。';
  if (error instanceof UploadError) return '上传断了，网络好一点再交一次。';
  if (error instanceof SameAsReturned) return '重交要用一次新的练习，和上次一样的交不了。';
  if (error instanceof ApiError) {
    if (error.code === 'FILE_TYPE_NOT_ALLOWED' || error.code === 'VALIDATION_FAILED')
      return '这种文件格式交不了，换一个录像或录音再试。';
    if (error.status === 409) return '这份作业已经交过了。';
    if (error.code === 'INVALID_STATE_TRANSITION') return '作业已经截止或关闭了。';
  }
  return errorText(error);
}

/** 交作业：录像、录音交文件，打卡作业交一条打卡 */
export function SubmitPanel({
  me,
  homework,
  again = false,
}: {
  me: Me;
  homework: Homework;
  /** 老师退回后重交（只能重交一次） */
  again?: boolean;
}) {
  const closed = homework.status !== 'OPEN' || isPastDue(homework.dueAt);
  if (homework.recordingConsent === 'OFFLINE' || homework.recordingConsent === 'OFFLINE_DONE') {
    return <RecordingDecision homework={homework} me={me} />;
  }
  if (closed)
    return (
      <div className="card-flat mx-4 mt-5 px-4 py-5 text-sm text-muted">
        作业已截止或关闭，无法{again ? '重交' : '提交'}。有问题可以找老师。
      </div>
    );
  if (homework.kind === 'CHECKIN')
    return (
      <CheckInSubmit
        key={`${me.id}:${homework.id}:${again}`}
        me={me}
        homework={homework}
        again={again}
      />
    );
  if (homework.recordingConsent && !recordingAllowed(homework))
    return <RecordingDecision homework={homework} me={me} />;
  if (!recordingAllowed(homework))
    return (
      <p className="card-flat mx-4 mt-4 px-4 py-3 text-sm text-muted">
        当前未开放作业录音录像。请联系老师安排当面练习。
      </p>
    );
  return (
    <MediaSubmit
      key={`${me.id}:${homework.id}:${again}:${homework.version}`}
      me={me}
      homework={homework}
      again={again}
    />
  );
}

function useSubmit(homework: Homework, me: Me) {
  const queryClient = useQueryClient();
  const [lifetime] = useState(submissionLifetime);
  useEffect(() => {
    lifetime.start();
    return lifetime.stop;
  }, [lifetime]);
  const assertSession = useCallback(async () => {
    if (!lifetime.active()) throw new SessionChanged();
    const current = await call(() => api.GET('/api/v1/me'));
    if (!lifetime.active() || current.id !== me.id) throw new SessionChanged();
  }, [lifetime, me.id]);
  const [attempt] = useState(() =>
    submissionAttempt({
      key: idempotencyKey,
      assertSession,
      rejected: (error) =>
        error instanceof SameAsReturned ||
        (error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500 &&
          ![408, 429].includes(error.status)),
      receipt: async () => {
        const fresh = await call(() =>
          api.GET('/api/v1/homework/{id}', {
            params: { path: { id: homework.id } },
          }),
        );
        if (!fresh.submissionId || fresh.submissionId === homework.submissionId) return null;
        return call(() =>
          api.GET('/api/v1/homework-submissions/{id}', {
            params: { path: { id: fresh.submissionId! } },
          }),
        );
      },
      send: async (body: { fileId?: string; checkInId?: string; note?: string }, key: string) => {
        const result = await call(() =>
          api.POST('/api/v1/homework/{id}/submissions', {
            params: { path: { id: homework.id }, header: { 'Idempotency-Key': key } },
            body,
          }),
        );
        if (result.status === 'RETURNED') throw new SameAsReturned();
        return result;
      },
    }),
  );
  const mutation = useMutation({
    mutationFn: attempt.submit,
    onSuccess: () => {
      for (const k of ['homework', 'my-homework', 'submissions'])
        void queryClient.invalidateQueries({ queryKey: [k] });
    },
  });
  return { ...mutation, assertSession, attempted: attempt.attempted };
}

function Receipt({ homeworkId, submissionId }: { homeworkId: string; submissionId: string }) {
  return (
    <div className="card-flat mx-4 mt-5 px-4 py-5 text-sm" role="status">
      <p className="font-semibold text-navy">老师端已收件，无需重复提交。</p>
      <Link
        className="mt-2 inline-block underline"
        href={`/homework/${homeworkId}?submissionId=${encodeURIComponent(submissionId)}`}
      >
        查看提交回执
      </Link>
    </div>
  );
}

/** 录像、录音：先拿到文件，自己看一遍或听一遍，再交 */
function MediaSubmit({ homework, again, me }: { homework: Homework; again: boolean; me: Me }) {
  const queryClient = useQueryClient();
  const video = homework.kind === 'VIDEO';
  const [media, setMedia] = useState<{ blob: Blob; name: string } | null>(null);
  const [note, setNote] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [tooBig, setTooBig] = useState(false);
  const capture = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const submit = useSubmit(homework, me);
  const uploaded = useRef<string | null>(null);
  const assertSession = submit.assertSession;
  const [captureError, setCaptureError] = useState<unknown>();
  const assertRecording = useCallback(async () => {
    await assertSession();
    const fresh = await call(() =>
      api.GET('/api/v1/homework/{id}', { params: { path: { id: homework.id } } }),
    );
    await assertSession();
    if (
      fresh.version !== homework.version ||
      fresh.status !== 'OPEN' ||
      isPastDue(fresh.dueAt) ||
      fresh.submissionId !== homework.submissionId ||
      fresh.recordingConsent !== homework.recordingConsent ||
      fresh.viewers !== homework.viewers ||
      fresh.retentionDays !== homework.retentionDays ||
      !recordingAllowed(fresh)
    ) {
      queryClient.setQueryData(['homework', homework.id, me.id], fresh);
      throw new ConsentChanged();
    }
  }, [
    assertSession,
    homework.id,
    homework.version,
    homework.submissionId,
    homework.recordingConsent,
    homework.viewers,
    homework.retentionDays,
    queryClient,
    me.id,
  ]);
  const upload = useMutation({
    mutationFn: async () => {
      if (!media) throw new Error('no media');
      await submit.assertSession();
      // Once POST has begun, reconcile the original attempt before any new upload or consent checks.
      if (submit.attempted) return submit.mutateAsync({});
      // 选择本地素材期间，家长可能解绑、授权可能已过期。上传任何字节前重读本作业状态。
      await assertRecording();
      const fileId =
        uploaded.current ??
        (await uploadMedia(
          media.blob,
          media.name,
          setProgress,
          'HOMEWORK_MEDIA',
          homework.id,
          submit.assertSession,
        ));
      uploaded.current = fileId;
      await submit.assertSession();
      return submit.mutateAsync({ fileId, ...(note.trim() ? { note: note.trim() } : {}) });
    },
    onSettled: () => setProgress(null),
  });

  const preview = useMemo(() => (media ? URL.createObjectURL(media.blob) : null), [media]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const take = (blob: Blob, name: string) => {
    uploaded.current = null;
    setTooBig(blob.size > MAX_BYTES);
    setMedia({ blob, name });
    upload.reset();
  };
  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file)
      void assertRecording()
        .then(() => {
          setCaptureError(undefined);
          take(file, file.name || (video ? 'homework.mp4' : 'homework.m4a'));
        })
        .catch(setCaptureError);
  };
  const openCapture = async () => {
    try {
      await assertRecording();
      setCaptureError(undefined);
      capture.current?.click();
    } catch (error) {
      setCaptureError(error);
    }
  };

  if (upload.isSuccess) return <Receipt homeworkId={homework.id} submissionId={upload.data.id} />;

  return (
    <section id="submit-practice" className="mx-4 mt-5 scroll-mt-20">
      <div className="card px-4 py-5">
        <h2 className="title text-[1.0625rem]">{again ? '重交作业' : '交作业'}</h2>
        {again && (
          <p className="mt-1 text-sm font-semibold text-navy">
            可以先试练多次。选好再交，重交机会只有一次。
          </p>
        )}
        {homework.practiceTarget && (
          <p className="mt-2 break-words text-sm">
            {targetText(homework.practiceTarget)}
            {homework.practiceTarget.bpm &&
              (media ? ' · 速度待老师确认' : '。慢练后按要求的速度录制。')}
          </p>
        )}
        <p className="mt-2 text-sm leading-relaxed text-muted">
          这份{video ? '录像' : '录音'}用于作业练习。
          {homework.recordingConsent === 'APPROVED' && '家长已同意这份作业。'}
          {recordingScope(homework)}
          不便录制时可联系老师。
        </p>
        {captureError != null && (
          <p role="alert" className="mt-2 text-sm text-zhu">
            {submitError(captureError)}
          </p>
        )}
        {!media ? (
          video ? (
            <>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                手机横着拍，全身入镜。录完先看一遍再交。
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="button" onClick={() => void openCapture()} className="btn btn-flag">
                  <Camera aria-hidden="true" className="size-5" />
                  录一段
                </button>
                <button
                  type="button"
                  onClick={() => pick.current?.click()}
                  className="btn btn-ghost"
                >
                  <FolderOpen aria-hidden="true" className="size-5" />
                  从相册选
                </button>
              </div>
              {/* 系统相机：iOS、安卓的微信里都能录；页面内录像随摄像头跟练一起做 */}
              <input
                ref={capture}
                type="file"
                accept="video/*"
                capture="environment"
                onChange={onFile}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />
              <input
                ref={pick}
                type="file"
                accept="video/*"
                onChange={onFile}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />
            </>
          ) : (
            <div className="mt-4">
              <AudioRecorder
                assertAllowed={assertRecording}
                onRecorded={(blob) =>
                  take(blob, `homework.${baseType(blob.type).endsWith('webm') ? 'webm' : 'm4a'}`)
                }
              />
              <button
                type="button"
                onClick={() => pick.current?.click()}
                className="mt-4 text-sm font-semibold text-navy underline underline-offset-4"
              >
                从手机里选一个录音文件
              </button>
              <input
                ref={pick}
                type="file"
                accept="audio/*"
                onChange={onFile}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />
            </div>
          )
        ) : (
          <>
            {preview &&
              (video ? (
                <video
                  src={preview}
                  controls
                  playsInline
                  className="mt-4 max-h-[50dvh] w-full rounded-[4px] bg-navy-deep"
                />
              ) : (
                <audio src={preview} controls className="mt-4 w-full" />
              ))}
            <p className="mt-2 text-xs text-muted">
              {(media.blob.size / 1024 / 1024).toFixed(1)} MB
              {tooBig && <span className="text-zhu"> · 超过 200 MB，剪短一点再交</span>}
            </p>
            <label className="mt-4 block text-sm font-semibold">
              想对老师说（可以不写）
              <textarea
                disabled={upload.isPending || submit.attempted}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={500}
                rows={2}
                className="mt-1 block w-full resize-none rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
              />
            </label>
            {progress !== null && (
              <div className="mt-4" role="progressbar" aria-valuenow={Math.round(progress * 100)}>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full bg-navy transition-[width]"
                    style={{ width: `${Math.round(progress * 100)}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-muted">
                  上传中 {Math.round(progress * 100)}%，别关掉这个页面
                </p>
              </div>
            )}
            {upload.isError && <p className="mt-3 text-sm text-zhu">{submitError(upload.error)}</p>}
            <div className="mt-4 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={upload.isPending || submit.attempted}
                onClick={() => {
                  uploaded.current = null;
                  setMedia(null);
                }}
                className="h-11 px-1 text-sm font-semibold text-muted"
              >
                {video ? '重新录' : '重新录音'}
              </button>
              <button
                type="button"
                disabled={tooBig || upload.isPending}
                onClick={() => upload.mutate()}
                className="btn btn-flag disabled:opacity-50"
              >
                {upload.isPending
                  ? '正在交…'
                  : submit.attempted
                    ? '核对收件并重试'
                    : again
                      ? '重交给老师'
                      : '交给老师'}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/** 打卡作业：用布置之后、符合要求的一条打卡来交 */
function CheckInSubmit({ me, homework, again }: { me: Me; homework: Homework; again: boolean }) {
  const recent = useRecentCheckIns(me);
  const submit = useSubmit(homework, me);
  // 重交时，被退回的那次打卡不能再用（和 SubmissionView 共用缓存，不会多发请求）
  const previous = useQuery({
    queryKey: ['submission', homework.submissionId, me.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}', {
          params: { path: { id: homework.submissionId! } },
          signal,
        }),
      ),
    enabled: again && Boolean(homework.submissionId),
  });
  const used = again ? previous.data?.checkInId : undefined;
  const since = beijingToday(+new Date(homework.createdAt));
  const match = (recent.data?.items ?? []).find(
    (c) =>
      c.id !== used &&
      c.date >= since &&
      (homework.scopeType === 'CAMP'
        ? c.campId === homework.scopeId
        : c.teamId === homework.teamId) &&
      (!homework.sectionCode || c.sectionCode === homework.sectionCode) &&
      (!homework.lessonId || c.lessonId === homework.lessonId),
  );
  if (submit.isSuccess) return <Receipt homeworkId={homework.id} submissionId={submit.data.id} />;
  return (
    <section className="mx-4 mt-5">
      <div className="card px-4 py-5">
        <h2 className="title text-[1.0625rem]">{again ? '重交作业' : '交作业'}</h2>
        {recent.isPending || (again && homework.submissionId && previous.isPending) ? (
          <div className="mt-3 h-12 animate-pulse rounded-[4px] bg-surface" />
        ) : recent.isError || previous.isError ? (
          <button
            type="button"
            className="mt-3 h-10 text-sm font-semibold text-navy underline"
            onClick={() => {
              void recent.refetch();
              if (previous.isError) void previous.refetch();
            }}
          >
            打卡记录无法读取，重试
          </button>
        ) : match ? (
          <>
            <p className="mt-1 text-sm text-muted">
              你在 {dayLabel(match.date)} 打过卡，用这次打卡交作业。
            </p>
            {submit.isError && <p className="mt-3 text-sm text-zhu">{submitError(submit.error)}</p>}
            <button
              type="button"
              disabled={submit.isPending}
              onClick={() => submit.mutate({ checkInId: match.id })}
              className="btn btn-flag mt-4"
            >
              {submit.isPending ? '正在交…' : '用这次打卡交作业'}
            </button>
          </>
        ) : (
          <>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              {again ? '重交要用一次新的打卡。' : ''}
              {homework.lessonId
                ? '先学完下面这节课，学完会自动打卡，再回来交。'
                : '先去练习打卡，再回来交。'}
            </p>
            <Link
              href={
                homework.lesson
                  ? `/lessons/${homework.lesson.id}?course=${encodeURIComponent(homework.lesson.courseSlug)}&homework=${encodeURIComponent(homework.id)}`
                  : homework.scopeType === 'CAMP'
                    ? `/checkin?camp=${homework.scopeId}`
                    : `/checkin?team=${homework.teamId ?? homework.scopeId}`
              }
              className="btn btn-flag mt-4"
            >
              {homework.lessonId ? '去学这节课' : '去打卡'}
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
