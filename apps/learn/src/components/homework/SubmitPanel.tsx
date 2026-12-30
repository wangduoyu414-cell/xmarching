'use client';

import { RecordingPreview } from './RecordingPreview';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { Camera, FolderOpen } from 'lucide-react';
import Link from 'next/link';
import { type ChangeEvent, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import { checkInErrorText, dayLabel } from '@/lib/checkin';
import { canSyncLesson, checkInHref, practiceHref } from '@/lib/homework-lesson';
import { homeworkAction, recordingDraftKey } from '@/lib/homework-recovery';
import { verifySession } from '@/lib/session';
import {
  baseType,
  type Homework,
  isPastDue,
  MAX_VIDEO_BYTES,
  recordingAllowed,
  recordingScope,
  UploadError,
  uploadMedia,
} from '@/lib/homework';
import { RecordingDecision } from './RecordingDecision';
import { useHomeworkAction } from './HomeworkConnection';
import { targetText } from '@/lib/review-timing';
import { AudioRecorder } from './AudioRecorder';
import { submissionAttempt, type PendingSubmission } from '@/lib/submission-attempt';

const MAX_AUDIO_BYTES = 200 * 1024 * 1024;
type SubmissionBody = { fileId?: string; checkInId?: string; note?: string };
type LocalMedia = { blob: Blob; name: string };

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
    const reason = (error.details as { reason?: string } | undefined)?.reason;
    if (reason === 'LESSON_COMPLETION_REQUIRED')
      return '请先学完这节课，并答对随堂题，再回来提交。';
    if (reason === 'SAME_AS_RETURNED') return '请用新一次练习重交。';
    if (reason === 'RECORDING_DISABLED') return '当前禁止录音录像，请联系老师调整作业。';
    if (error.code === 'FILE_TYPE_NOT_ALLOWED' || error.code === 'VALIDATION_FAILED')
      return '这种文件格式交不了，换一个录像或录音再试。';
    if (reason === 'ALREADY_SUBMITTED') return '这份作业已经交过了。';
    if (error.code === 'INVALID_STATE_TRANSITION') return '作业已经截止或关闭了。';
  }
  return errorText(error);
}

/** 交作业：录像、录音交文件，打卡作业交一条打卡 */
export function SubmitPanel({
  me,
  homework,
  again = false,
  paused,
}: {
  me: Me;
  homework: Homework;
  /** 老师退回后重交（只能重交一次） */
  again?: boolean;
  paused: boolean;
}) {
  const [expiredAt, setExpiredAt] = useState<string>();
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    const deadline = Date.parse(homework.dueAt);
    if (!Number.isFinite(deadline)) return;
    let timer: number;
    const check = () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) setExpiredAt(homework.dueAt);
      else timer = window.setTimeout(check, Math.min(remaining, 2_147_483_647));
    };
    timer = window.setTimeout(check, Math.max(0, Math.min(deadline - Date.now(), 2_147_483_647)));
    return () => window.clearTimeout(timer);
  }, [homework.dueAt]);
  const closed =
    homework.status !== 'OPEN' || isPastDue(homework.dueAt) || expiredAt === homework.dueAt;
  if (paused && (closed || homework.kind === 'CHECKIN' || !recordingAllowed(homework))) return null;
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
      key={recordingDraftKey(me.id, homework) + generation}
      discard={() => setGeneration((v) => v + 1)}
      me={me}
      homework={homework}
      again={again}
      paused={paused}
    />
  );
}

function useSubmit(homework: Homework, me: Me, memory?: PendingSubmission<SubmissionBody>) {
  const queryClient = useQueryClient();
  const lifetime = useHomeworkAction();
  const assertSession = useCallback(async () => {
    const signal = lifetime.signal();
    const current = await call(() => api.GET('/api/v1/me', { signal, cache: 'no-store' }));
    signal.throwIfAborted();
    if (!lifetime.active() || current.id !== me.id) throw new SessionChanged();
  }, [lifetime, me.id]);
  const [attempt] = useState(() =>
    submissionAttempt({
      key: idempotencyKey,
      memory,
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
            signal: lifetime.signal(),
            params: { path: { id: homework.id } },
            cache: 'no-store',
          }),
        );
        await assertSession();
        if (!fresh.submissionId || fresh.submissionId === homework.submissionId) {
          if (
            homework.kind !== 'CHECKIN' &&
            (recordingDraftKey(me.id, fresh) !== recordingDraftKey(me.id, homework) ||
              fresh.status !== 'OPEN' ||
              isPastDue(fresh.dueAt) ||
              !recordingAllowed(fresh))
          ) {
            queryClient.setQueryData(['homework', homework.id, me.id], fresh);
            throw new ConsentChanged();
          }
          return null;
        }
        return call(() =>
          api.GET('/api/v1/homework-submissions/{id}', {
            signal: lifetime.signal(),
            params: { path: { id: fresh.submissionId! } },
          }),
        );
      },
      send: async (body: SubmissionBody, key: string) => {
        const signal = lifetime.signal();
        const result = await call(() =>
          api.POST('/api/v1/homework/{id}/submissions', {
            signal,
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
    ...homeworkAction,
    mutationFn: attempt.submit,
    onSuccess: () => {
      for (const k of ['homework', 'my-homework', 'submissions'])
        void queryClient.invalidateQueries({ queryKey: [k] });
    },
  });
  return {
    ...mutation,
    assertSession,
    signal: lifetime.signal,
    active: lifetime.active,
    attempted: attempt.attempted,
  };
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

type MediaProps = { homework: Homework; again: boolean; me: Me; discard: () => void };

function MediaSubmit({ paused, ...props }: MediaProps & { paused: boolean }) {
  const [media, setMedia] = useState<LocalMedia | null>(null);
  const [note, setNote] = useState('');
  const [memory] = useState<PendingSubmission<SubmissionBody>>(() => ({}));
  const uploadedRef = useRef<string | null>(null);
  if (paused)
    return media ? (
      <p className="mx-4 mt-4 text-sm text-muted" role="status">
        本页已保留练习和留言，上传与播放已暂停。请重试并核对作业，离开页面会清空草稿。
      </p>
    ) : null;
  return (
    <MediaForm
      {...props}
      media={media}
      setMedia={setMedia}
      note={note}
      setNote={setNote}
      memory={memory}
      uploadedRef={uploadedRef}
    />
  );
}

function MediaForm({
  homework,
  again,
  me,
  media,
  setMedia,
  note,
  setNote,
  memory,
  uploadedRef,
  discard,
}: MediaProps & {
  media: LocalMedia | null;
  setMedia: (value: LocalMedia | null) => void;
  note: string;
  setNote: (value: string) => void;
  memory: PendingSubmission<SubmissionBody>;
  uploadedRef: RefObject<string | null>;
}) {
  const queryClient = useQueryClient();
  const video = homework.kind === 'VIDEO';
  const [progress, setProgress] = useState<number | null>(null);
  const tooBig = media && media.blob.size > (video ? MAX_VIDEO_BYTES : MAX_AUDIO_BYTES);
  const capture = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const submit = useSubmit(homework, me, memory);
  const assertSession = submit.assertSession;
  const signalForSubmit = submit.signal;
  const [captureError, setCaptureError] = useState<unknown>();
  const draftKey = recordingDraftKey(me.id, homework);
  const assertRecording = useCallback(async () => {
    const signal = signalForSubmit();
    await assertSession();
    const fresh = await call(() =>
      api.GET('/api/v1/homework/{id}', {
        signal,
        params: { path: { id: homework.id } },
        cache: 'no-store',
      }),
    );
    await assertSession();
    if (
      recordingDraftKey(me.id, fresh) !== draftKey ||
      fresh.status !== 'OPEN' ||
      isPastDue(fresh.dueAt) ||
      !recordingAllowed(fresh)
    ) {
      queryClient.setQueryData(['homework', homework.id, me.id], fresh);
      throw new ConsentChanged();
    }
  }, [assertSession, signalForSubmit, homework.id, draftKey, queryClient, me.id]);
  const upload = useMutation({
    ...homeworkAction,
    mutationFn: async () => {
      if (!media) throw new Error('no media');
      const signal = submit.signal();
      await submit.assertSession();
      signal.throwIfAborted();
      // Once POST has begun, reconcile the original attempt before any new upload or consent checks.
      if (submit.attempted) return submit.mutateAsync({});
      // 选择本地素材期间，家长可能解绑、授权可能已过期。上传任何字节前重读本作业状态。
      await assertRecording();
      if (!uploadedRef.current) {
        try {
          uploadedRef.current = await uploadMedia(
            media.blob,
            media.name,
            setProgress,
            'HOMEWORK_MEDIA',
            homework.id,
            submit.assertSession,
            signal,
          );
        } catch (error) {
          if (error instanceof ApiError && error.code === 'FILE_NOT_READY') await assertRecording();
          throw error;
        }
        await assertRecording();
      }
      signal.throwIfAborted();
      return submit.mutateAsync({
        fileId: uploadedRef.current,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
    },
    onError: (error) => {
      if (!submit.active()) return;
      if (error instanceof ApiError && error.code === 'FILE_NOT_READY' && !memory.request)
        uploadedRef.current = null;
      if (
        error instanceof SessionChanged ||
        (error instanceof ApiError && [401, 403, 404, 410].includes(error.status))
      ) {
        discard();
        if (error instanceof SessionChanged || error.status === 401)
          void verifySession(queryClient);
        void queryClient.invalidateQueries({ queryKey: ['homework', homework.id, me.id] });
      }
    },
    onSettled: () => setProgress(null),
  });

  const take = (blob: Blob, name: string) => {
    uploadedRef.current = null;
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
          <p role="alert" className="mt-2 text-sm text-zhu-text">
            {submitError(captureError)}
          </p>
        )}
        {!media ? (
          video ? (
            <>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                建议横拍并保持全身入镜。支持 MP4、MOV、WebM，单个不超过 1 GB。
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
                kind="music"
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
            <RecordingPreview
              file={media.blob}
              video={video}
              className={
                video ? 'mt-4 max-h-[50dvh] w-full rounded-[4px] bg-navy-deep' : 'mt-4 w-full'
              }
            />
            <p className="mt-2 text-xs text-muted">
              {(media.blob.size / 1024 / 1024).toFixed(1)} MB
              {tooBig && (
                <span className="text-zhu-text">
                  {' '}
                  · 超过 {video ? '1 GB' : '200 MB'}，剪短一点再交
                </span>
              )}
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
            {upload.isError && (
              <p className="mt-3 text-sm text-zhu-text">{submitError(upload.error)}</p>
            )}
            <div className="mt-4 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={upload.isPending || submit.attempted}
                onClick={() => {
                  uploadedRef.current = null;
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
  const submit = useSubmit(homework, me);
  const match = homework.eligibleCheckIn;
  const canSync = canSyncLesson(homework);
  const lesson = practiceHref(homework);
  const client = useQueryClient();
  // Automatic check-ins can belong to a different team or self-study. The VIDEO
  // method always calculates completion from the signed-in learner's saved progress.
  const sync = useMutation({
    ...homeworkAction,
    mutationFn: async () => {
      const signal = submit.signal();
      await submit.assertSession();
      const row = await call(() =>
        api.POST('/api/v1/check-ins', {
          signal,
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            ...(homework.scopeType === 'CAMP'
              ? { campId: homework.scopeId }
              : { teamId: homework.scopeId }),
            lessonId: homework.lessonId,
            method: 'VIDEO',
            completion: 0,
          },
        }),
      );
      await submit.assertSession();
      return row;
    },
    onSuccess: () => {
      for (const key of ['check-ins', 'stamps', 'wall', 'attendance'])
        void client.invalidateQueries({ queryKey: [key] });
      return client.invalidateQueries({ queryKey: ['homework', homework.id, me.id] });
    },
  });
  if (submit.isSuccess) return <Receipt homeworkId={homework.id} submissionId={submit.data.id} />;
  return (
    <section id="submit-practice" className="mx-4 mt-5 scroll-mt-20">
      <div className="card px-4 py-5">
        <h2 className="title text-[1.0625rem]">{again ? '重交作业' : '交作业'}</h2>
        {match ? (
          <>
            <p className="mt-1 text-sm text-muted">
              {homework.lessonId ? '已核实指定课时的完成记录和' : '已找到'} {dayLabel(match.date)}{' '}
              的打卡。请确认提交，老师才能收到这份作业。
            </p>
            {submit.isError && (
              <p role="alert" className="mt-3 text-sm text-zhu-text">
                {submit.error instanceof ApiError &&
                ['VALIDATION_FAILED', 'NOT_FOUND'].includes(submit.error.code)
                  ? '未找到符合条件的记录，请核对作业和打卡范围后重试。'
                  : submitError(submit.error)}
              </p>
            )}
            {submit.isError && !homework.lessonId && (
              <Link className="btn btn-ghost mt-3 mr-2" href={checkInHref(homework)}>
                重新打卡
              </Link>
            )}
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
              {again && homework.lessonId && '退回后需要重新完成这节课。'}
              {!homework.lessonId
                ? again
                  ? '请在退回后再练习并重新打卡。今天已打卡也可以再记一次，然后回到这里确认提交。'
                  : '先去练习打卡，再回到这里确认提交。'
                : !lesson
                  ? '暂时不能学习指定课时，请向老师核对。'
                  : canSync
                    ? '今天已完成指定课时。请为本次作业所在的乐团或学习营打卡，再确认提交。'
                    : '学完指定课时并完成随堂练习后，即可用当天的打卡提交。'}
            </p>
            {sync.isError && (
              <p role="alert" className="mt-2 text-sm text-zhu-text">
                {sync.error instanceof SessionChanged
                  ? submitError(sync.error)
                  : checkInErrorText(sync.error)}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {(!homework.lessonId || lesson) && (
                <Link href={lesson ?? checkInHref(homework)} className="btn btn-flag">
                  {homework.lessonId ? '去学这节课' : again ? '再次练习打卡' : '去打卡'}
                </Link>
              )}
              {canSync && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={sync.isPending}
                  onClick={() => sync.mutate()}
                >
                  {sync.isPending ? '核对进度中…' : '用今天的学习进度打卡'}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
