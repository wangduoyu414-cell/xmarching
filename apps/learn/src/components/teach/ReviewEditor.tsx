'use client';
import { RecordingPreview } from '@/components/homework/RecordingPreview';
import { useHomeworkAction, useHomeworkConnection } from '@/components/homework/HomeworkConnection';
import { submissionReviews, submissionsFor } from '@/lib/homework-pages';
import { homeworkAction, temporaryHomeworkError } from '@/lib/homework-recovery';
import { FeedbackAgent } from './FeedbackAgent';
import type { PositionDraft, RecheckDraft } from '@/lib/review-recheck';

import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { ApiError, unwrap } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { Eraser, MessageSquarePlus, Undo2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { AppBar } from '@/components/AppBar';
import { AudioRecorder } from '@/components/homework/AudioRecorder';
import { voiceCommentState, type AudioRecorderState } from '@/components/homework/audio-recording';
import { DrawLayer, TOOL_LABEL, type Tool } from '@/components/review/DrawLayer';
import { ReviewList } from '@/components/review/ReviewPlayer';
import { canReviewSubmission } from '@/components/review/review-access';
import { ReviewTimeline } from '@/components/review/ReviewTimeline';
import { ShapeLayer } from '@/components/review/ShapeLayer';
import { useMediaSource } from '@/components/review/useMediaSource';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import { reviewHref, reviewListHref, type ReviewContext } from '@/lib/review-context';
import {
  baseType,
  clock,
  HOMEWORK_KIND,
  isPastDue,
  SUBMISSION_STATUS,
  uploadMedia,
  type Homework,
  type Review,
  type Submission,
} from '@/lib/homework';
import {
  editGrade,
  gradeFields,
  gradePlan,
  keepGradeEdits,
  type GradeDraft,
} from '@/lib/review-grade';
import {
  beatMs,
  commentWindow,
  emptyTiming,
  inClip,
  parseTiming,
  pointText,
  seconds,
  targetText,
  timedPoint,
  validCount,
  type Timing,
} from '@/lib/review-timing';
import { commentEditorState, reviewCommentAttempt, ReviewReceiptExpired } from './review-comment';
import { TimingInputs } from './TimingInputs';
import { useReviewMetadata } from './useReviewMetadata';
import { ReviewComparison, useReviewPair } from './ReviewComparison';
import {
  mediaMs,
  nextToReview,
  PLAYBACK_RATES,
  type PlaybackRate,
  savedRate,
  saveRate,
} from '@/lib/review-flow';
import { useMe } from '@/lib/session';
import { requireTeachingAccount, teachingError } from '@/lib/teach';
import { reviewedTarget } from '@/lib/lesson-cues';
import { anchorActive, formatShape, type Shape } from '@/lib/shapes';

const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});
class ReviewSessionChanged extends Error {}

/**
 * 逐拍点评（WP2.11“老师逐拍点评：标注、语音”，验收“老师的标注在学生端对位显示”）。
 * 播到要说的地方点“在这里点评”：画面停住，在上面圈、画箭头或线，填拍号、文字、技能，也可以录一段语音。
 * 右边是已有的点评、总评和评分；第一次提交可以退回重交。
 */
export function ReviewEditor({ id, context }: { id: string; context?: ReviewContext | null }) {
  const { me, loading } = useMe();
  if (loading) return <Skeleton rows={4} />;
  if (!me) return <LoginCard />;
  return <ReviewWorkspace key={`${me.id}:${id}`} id={id} me={me} context={context} />;
}

type WorkspaceProps = {
  id: string;
  me: Me;
  context?: ReviewContext | null;
};

function reviewUnavailable(error: unknown) {
  return (
    error instanceof ApiError &&
    ([401, 403, 404, 410].includes(error.status) || error.code === 'FEATURE_DISABLED')
  );
}

function ReviewWorkspace(props: WorkspaceProps) {
  const { id, me } = props;
  const [denied, setDenied] = useState(false);
  const deny = useCallback(() => setDenied(true), []);
  const submission = useQuery({
    queryKey: ['submission', id, me.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}', {
          params: { path: { id } },
          signal,
          cache: 'no-store',
        }),
      ),
    enabled: !denied && Boolean(me),
    refetchOnMount: 'always',
    refetchOnReconnect: false,
    refetchInterval: (query) =>
      query.state.data?.canReview === false
        ? false
        : ['PENDING', 'IMPORTING', 'UNKNOWN', 'TRANSCODING'].includes(
              query.state.data?.mediaStatus ?? '',
            )
          ? 20000
          : query.state.data?.mediaStatus === 'READY'
            ? 5000
            : false,
  });
  const homeworkId = submission.data?.homeworkId;
  const unavailable = denied || submission.data?.canReview === false;
  const homework = useQuery({
    queryKey: ['homework', homeworkId, me.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework/{id}', {
          params: { path: { id: homeworkId! } },
          signal,
          cache: 'no-store',
        }),
      ),
    enabled: !unavailable && Boolean(me && homeworkId),
    refetchOnReconnect: false,
  });
  const retry = submission.data?.attempt === 2;
  const pair = useReviewPair(
    id,
    me.id,
    !unavailable && retry && submission.isSuccess && homework.isSuccess,
  );
  const connection = useHomeworkConnection(me.id, async (signal) => {
    if (unavailable) return;
    const current = await submission.refetch({ throwOnError: true });
    signal.throwIfAborted();
    if (!homeworkId || current.data?.canReview !== true) return;
    await homework.refetch({ throwOnError: true });
    signal.throwIfAborted();
    if (current.data?.attempt === 2) await pair.refetch({ throwOnError: true });
  });
  if (unavailable)
    return (
      <main>
        <AppBar title="点评作业" back="/teach" />
        <section className="card mx-4 mt-4 p-4" role="alert">
          <p>当前账号或点评权限已变化，本页草稿已清空。请重新核对账号和已有点评。</p>
          <button
            type="button"
            className="btn btn-ghost mt-3"
            onClick={() => window.location.reload()}
          >
            重新核对
          </button>
        </section>
      </main>
    );
  if (connection.denied) return connection.message;
  if (submission.isError && !temporaryHomeworkError(submission.error))
    return <ErrorState error={submission.error} retry={() => void submission.refetch()} />;
  if (homework.isError && !temporaryHomeworkError(homework.error))
    return <ErrorState error={homework.error} retry={() => void homework.refetch()} />;
  if (retry && pair.isError && !temporaryHomeworkError(pair.error))
    return <ErrorState error={pair.error} retry={() => void pair.refetch()} />;
  return (
    <ReviewDesk
      key={homeworkId}
      {...props}
      onDenied={deny}
      connection={connection}
      submission={submission}
      homework={homework}
      pair={pair}
    />
  );
}

type ReturnDraft = { id?: string; text: string };

function ReviewDesk({
  id,
  me,
  context,
  onDenied,
  connection,
  submission,
  homework,
  pair,
}: WorkspaceProps & {
  onDenied: () => void;
  connection: ReturnType<typeof useHomeworkConnection>;
  submission: UseQueryResult<Submission>;
  homework: UseQueryResult<Homework>;
  pair: ReturnType<typeof useReviewPair>;
}) {
  const queryClient = useQueryClient();
  const blocked =
    connection.paused ||
    submission.isPaused ||
    homework.isPaused ||
    (submission.data?.attempt === 2 && pair.isPaused);
  const lifetime = useHomeworkAction(
    !blocked &&
      submission.isSuccess &&
      homework.isSuccess &&
      (submission.data.attempt !== 2 || pair.isSuccess),
  );
  const assertSession = useCallback(async () => {
    const signal = lifetime.signal();
    const current = await call(() => api.GET('/api/v1/me', { signal, cache: 'no-store' }));
    signal.throwIfAborted();
    if (!lifetime.active() || current.id !== me.id) throw new ReviewSessionChanged();
  }, [lifetime, me.id]);
  const homeworkId = submission.data?.homeworkId;
  const refetchSubmission = submission.refetch;
  const assertReview = useCallback(async () => {
    const signal = lifetime.signal();
    try {
      // 同时发生的页面刷新与录音核验共用一次读取，不能把团内共享查阅权当成点评权。
      const { data } = await refetchSubmission({ cancelRefetch: false, throwOnError: true });
      signal.throwIfAborted();
      if (!canReviewSubmission(data, me.id, homeworkId, id)) throw new ReviewSessionChanged();
      await assertSession();
      signal.throwIfAborted();
    } catch (error) {
      if (!signal.aborted && (reviewUnavailable(error) || error instanceof ReviewSessionChanged)) {
        lifetime.stop();
        onDenied();
      }
      throw error;
    }
  }, [assertSession, homeworkId, id, lifetime, me.id, onDenied, refetchSubmission]);
  const kind = homework.data?.kind;
  const ready = Boolean(
    me && submission.data?.mediaStatus === 'READY' && kind && kind !== 'CHECKIN',
  );
  const media = useQuery({
    queryKey: ['submission-media', id, me.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}/media', { params: { path: { id } }, signal }),
      ),
    enabled: !blocked && ready && !submission.isError,
    staleTime: 4 * 60_000,
  });
  const reviews = useQuery({
    queryKey: ['submission-reviews', id, me.id],
    queryFn: ({ signal }) => submissionReviews(id, signal),
    enabled: !blocked && Boolean(me && submission.isSuccess),
  });
  // 同一作业里还没点评的提交，用来找“下一份”。只取待点评的：服务端按交上来的时间倒序分页，
  // 不加筛选时超过一页会漏掉最早交的
  const scope =
    context &&
    homework.data?.scopeId === context.id &&
    (homework.data.scopeType === 'CAMP' ? 'CAMP' : 'TEAM') === context.type
      ? {
          ...context,
          name: '',
          role: context.type === 'CAMP' ? ('CAMP_HEAD' as const) : ('TEAM_COACH' as const),
        }
      : undefined;
  const queue = useQuery({
    queryKey: [
      'submissions',
      'manage',
      'review',
      scope?.type,
      scope?.id,
      scope ? undefined : homeworkId,
      me.id,
    ],
    queryFn: ({ signal }) => submissionsFor(scope ? undefined : homeworkId!, true, signal, scope),
    enabled: !blocked && Boolean(homework.isSuccess),
  });

  // 播放
  const ref = useRef<HTMLMediaElement | null>(null);
  const [element, setElement] = useState<HTMLMediaElement | null>(null);
  const metadata = useReviewMetadata();
  const { duration, failed: mediaError, reset: resetMetadata } = metadata;
  const attach = useCallback(
    (node: HTMLMediaElement | null) => {
      ref.current = node;
      setElement(node);
      if (!node) resetMetadata();
    },
    [resetMetadata],
  );
  const playable =
    !blocked &&
    ready &&
    (submission.data?.attempt !== 2 || pair.isSuccess) &&
    submission.isSuccess &&
    homework.isSuccess &&
    !media.isError &&
    Boolean(media.data?.url || media.data?.hlsUrl);
  useMediaSource(element, playable ? media.data : undefined);
  const [ms, setMs] = useState(0);
  const [aspect, setAspect] = useState(16 / 9);
  const list = reviews.isSuccess ? reviews.data.items : [];
  const [primaryId, setPrimaryId] = useState<string>();
  const [gradeDraft, setGradeDraft] = useState<GradeDraft>();
  const [recheckDraft, setRecheckDraft] = useState<RecheckDraft>();
  const [positionDraft, setPositionDraft] = useState<PositionDraft>();
  const [reasonDraft, setReasonDraft] = useState<ReturnDraft>();
  const [returnVersion, setReturnVersion] = useState<number>();
  const returning = returnVersion !== undefined;
  const setReturning = (open: boolean) => {
    setReturnVersion(open ? submission.data?.version : undefined);
    if (!open) setPrimaryId(undefined);
  };
  const primary = list.find((r) => r.id === primaryId);
  const [fixedSpeed, setFixedSpeed] = useState(false);
  const [timingFields, setTimingFields] = useState(emptyTiming);
  const timing = fixedSpeed ? parseTiming(timingFields) : null;
  const target = homework.data?.practiceTarget;
  const targetMs = timing && target ? beatMs(timing, target.targetCount) : null;
  const anchored = list.filter((r) => inClip(r.anchor?.startMs, duration));
  const visible = anchored
    .filter((r) => anchorActive(r.anchor!, ms))
    .flatMap((r) => r.anchor!.shapes ?? []);
  const seek = (at: number) => {
    const element = ref.current;
    if (!element || element.readyState < 1 || !inClip(at, element.duration * 1000)) return;
    element.pause();
    element.currentTime = at / 1000;
    setMs(at);
  };
  // 慢放：只改播放速度，点评时间仍按媒体时间（mediaMs）记。选过的速度在本标签页里沿用到下一份。
  // 首屏是骨架屏、不渲染速度按钮，这里直接读 sessionStorage 不会造成水合不一致
  const [rate, setRate] = useState<number>(() =>
    typeof window === 'undefined' ? 1 : savedRate(window.sessionStorage),
  );
  const setElementRate = (next: number) => {
    const element = ref.current;
    if (!element) return;
    element.defaultPlaybackRate = next;
    element.playbackRate = next;
  };
  const applyRate = (next: PlaybackRate) => {
    setElementRate(next);
    saveRate(window.sessionStorage, next);
    setRate(next);
  };
  // 新片源加载时速度会回到默认值，补回老师选的速度
  const keepRate = () => setElementRate(rate);
  // 浏览器自带的速度菜单改了速度，按钮也跟着变
  const syncRate = () => {
    const next = ref.current?.playbackRate ?? 1;
    saveRate(window.sessionStorage, next);
    setRate(next);
  };

  // 正在写的这条点评
  const [startMs, setStartMs] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>('circle');
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [count, setCount] = useState('');
  const [setName, setSetName] = useState('');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [voice, setVoice] = useState<Blob | null>(null);
  const [recorderState, setRecorderState] = useState<AudioRecorderState>('idle');
  const { hint: recording, ready: commentReady } = voiceCommentState(recorderState, body, voice);
  const hasVoiceDraft = useRef(false);
  useLayoutEffect(() => {
    hasVoiceDraft.current = Boolean(recording || voice);
  }, [recording, voice]);
  const [plainOpen, setPlainOpen] = useState(false);
  const [attempt] = useState(reviewCommentAttempt);
  const reset = () => {
    setRecorderState('idle');
    setPlainOpen(false);
    setStartMs(null);
    setShapes([]);
    setCount('');
    setSetName('');
    setBody('');
    setTags([]);
    setVoice(null);
  };
  const begin = (at?: number) => {
    const element = ref.current;
    if (!element || element.readyState < 1) return;
    element?.pause();
    if (at != null) seek(at);
    const point = commentWindow(at ?? mediaMs(element.currentTime), element.duration * 1000);
    if (!point) return;
    setSetName(target?.set ?? '');
    setCount(at != null && target ? String(target.targetCount) : '');
    setStartMs(point.startMs);
  };
  const interval = startMs != null ? commentWindow(startMs, duration) : null;

  const save = useMutation({
    ...homeworkAction,
    mutationFn: (mode: 'save' | 'check') => {
      const signal = lifetime.signal();
      return attempt.submit({
        signal,
        verify: assertReview,
        prepare:
          mode === 'check'
            ? undefined
            : async () => {
                const draft = {
                  body: body.trim(),
                  ...(interval && kind !== 'CHECKIN'
                    ? {
                        anchor: {
                          ...interval,
                          ...(count ? { count: Number(count) } : {}),
                          ...(setName.trim() ? { set: setName.trim() } : {}),
                          ...(shapes.length ? { shapes: shapes.map(formatShape) } : {}),
                        },
                      }
                    : {}),
                  ...(tags.length ? { skillTags: tags } : {}),
                };
                if (!voice) return draft;
                const audioFileId = await uploadMedia(
                  voice,
                  `review.${baseType(voice.type).endsWith('webm') ? 'webm' : 'm4a'}`,
                  () => {},
                  'HOMEWORK_FEEDBACK',
                  homeworkId,
                  async () => {
                    signal.throwIfAborted();
                    await assertReview();
                  },
                  signal,
                );
                return { ...draft, audioFileId };
              },
        send: async (original, key) => {
          const receipt = await unwrap(
            api.POST('/api/v1/homework-submissions/{id}/comments', {
              signal,
              params: { path: { id }, header: { 'Idempotency-Key': key } },
              body: original,
            }),
          );
          if (!receipt?.id) throw new Error('没有收到点评编号。');
        },
      });
    },
    onError: (error) => {
      if (reviewUnavailable(error) || error instanceof ReviewSessionChanged) onDenied();
      else if (attempt.unconfirmed)
        void queryClient.invalidateQueries({ queryKey: ['submission-reviews', id, me.id] });
    },
    onSuccess: () => {
      reset();
      void queryClient.invalidateQueries({ queryKey: ['submission-reviews', id] });
    },
  });
  const cancel = () => {
    if (save.isPending || recording) return;
    attempt.discard();
    save.reset();
    reset();
  };

  const s =
    submission.data && pair.data && pair.data.current.version > submission.data.version
      ? pair.data.current
      : submission.data;
  const h = homework.data;
  const canReturn = Boolean(
    s?.attempt === 1 && s.status === 'SUBMITTED' && h?.status === 'OPEN' && !isPastDue(h.dueAt),
  );
  const unconfirmed = (save.isError || save.variables === 'check') && attempt.unconfirmed;
  const { drafting, locked, showComposer, canLocate } = commentEditorState({
    startMs,
    body,
    tags,
    voice,
    plainOpen: plainOpen || Boolean(recording),
    saving: save.isPending,
    unconfirmed,
    allowPlain: kind === 'CHECKIN' || Boolean(kind && !playable) || mediaError || duration === 0,
  });
  const pendingChanges =
    drafting ||
    returning ||
    (s && gradeDraft && gradePlan(s, gradeDraft).action !== 'continue') ||
    (s?.attempt === 2 && !s.outcome && Boolean(recheckDraft || positionDraft));
  const canSave =
    commentReady &&
    !locked &&
    (startMs === null || Boolean(interval)) &&
    (!count || validCount(Number(count))) &&
    shapes.length <= 200;
  const router = useRouter();
  const [nextFailed, setNextFailed] = useState(false);
  const [resuming, startResuming] = useTransition();
  const listHref = scope ? reviewListHref(scope) : '/teach/homework/' + homeworkId;
  const queueItems = queue.isSuccess
    ? queue.data.items.filter((row) => !scope?.retry || row.attempt === 2)
    : [];
  const resolveNext = async () => {
    if (!s || !homeworkId) return;
    try {
      const signal = lifetime.signal();
      await assertSession();
      const fresh = await queue.refetch({ throwOnError: true });
      if (!fresh.data || signal.aborted) return;
      if (hasVoiceDraft.current) {
        setNextFailed(true);
        return;
      }
      const next = nextToReview(
        fresh.data.items.filter((row) => !scope?.retry || row.attempt === 2),
        s,
      );
      router.replace(next ? reviewHref(next, scope) : listHref);
    } catch {
      if (lifetime.active()) {
        setNextFailed(true);
        requestAnimationFrame(() => document.getElementById('review-recovery')?.focus());
      }
    }
  };
  const flow =
    homeworkId && queue.isSuccess && s && !nextFailed
      ? { nextId: nextToReview(queueItems, s), listHref, resolveNext }
      : null;

  const header = () =>
    s &&
    h && (
      <section className="px-4 pt-4">
        <p className="text-caption font-semibold text-muted">
          {HOMEWORK_KIND[h.kind]}作业 · {h.title}
        </p>
        <h1 className="title mt-1 text-[1.375rem] leading-snug">{s.userName ?? '学员'}</h1>
        <p className="mt-1 text-sm text-muted">
          {TIME.format(new Date(s.submittedAt))} 交的
          {s.attempt > 1 ? ' · 第 2 次提交（重交）' : ''} · {SUBMISSION_STATUS[s.status]}
        </p>
        {s.note && <p className="mt-2 text-sm">学生留言：{s.note}</p>}
        {s.attempt === 1 && s.lessonPassedAt && (
          <p className="mt-2 text-sm text-muted">
            {TIME.format(new Date(s.lessonPassedAt))} 完成了指定课时。
          </p>
        )}
        {h.practiceTarget && (
          <p className="mt-2 break-words text-sm font-semibold text-navy">
            原要求 · {targetText(h.practiceTarget)}
          </p>
        )}
        {h.instructions && (
          <p className="mt-2 whitespace-pre-line break-words text-sm text-muted">
            {h.instructions}
          </p>
        )}
      </section>
    );

  if (blocked)
    return (
      <main>
        <AppBar title="点评作业" back={homeworkId ? listHref : '/teach'} />
        {connection.message ?? <Skeleton rows={3} />}
        {pendingChanges && (
          <p role="status" className="mx-4 mt-4 text-sm text-muted">
            {recording || recorderState === 'stopped'
              ? '录音已中断，未完成的语音没有保存。已写的文字保留在本页。'
              : '本页保留了未提交的内容，离开页面会清空草稿。'}
          </p>
        )}
      </main>
    );
  if (submission.isPending || (submission.isSuccess && homework.isPending))
    return <Skeleton rows={4} />;
  if (submission.isError)
    return (
      <ReviewReadError
        error={submission.error}
        retry={() => void submission.refetch()}
        hasDraft={Boolean(pendingChanges)}
      />
    );
  if (homework.isError)
    return (
      <ReviewReadError
        error={homework.error}
        retry={() => void homework.refetch()}
        hasDraft={Boolean(pendingChanges)}
      />
    );
  if (s?.attempt === 2 && pair.isError)
    return (
      <ReviewReadError
        error={pair.error}
        retry={() => void pair.refetch()}
        hasDraft={Boolean(pendingChanges)}
      />
    );
  if (s?.attempt === 2 && pair.isPending) return <Skeleton rows={3} />;

  const mediaPanel = (
    <div className="min-w-0">
      {kind === 'CHECKIN' ? (
        <p className="mx-4 rounded-[4px] bg-surface px-4 py-3 text-sm text-muted lg:mx-0">
          打卡作业没有录像，直接写点评、评分。
        </p>
      ) : !ready ? (
        <p className="mx-4 rounded-[4px] bg-surface px-4 py-3 text-sm text-muted lg:mx-0">
          {s?.mediaStatus === 'FAILED'
            ? canReturn
              ? '素材处理失败，可退回让学生重交。'
              : '素材处理失败，可约学生当面核对。'
            : s?.mediaStatus === 'EXPIRED'
              ? '素材已过保存期。'
              : '素材还在处理，稍后自动刷新。'}
        </p>
      ) : media.isPending ? (
        <Skeleton rows={2} />
      ) : media.isError ? (
        <ErrorState error={media.error} retry={() => void media.refetch()} />
      ) : !playable ? (
        <p className="px-4 py-3 text-sm text-muted">素材暂时无法播放。</p>
      ) : kind === 'VIDEO' ? (
        <div className="relative w-full bg-navy-deep" style={{ aspectRatio: aspect }}>
          <video
            key={metadata.playerKey}
            ref={attach}
            playsInline
            preload="metadata"
            controls={startMs === null}
            className="absolute inset-0 size-full"
            onTimeUpdate={() => setMs(mediaMs(ref.current?.currentTime ?? 0))}
            onSeeked={() => setMs(mediaMs(ref.current?.currentTime ?? 0))}
            onRateChange={syncRate}
            {...metadata.events}
            onLoadedMetadata={() => {
              const v = ref.current;
              if (!v) return;
              keepRate();
              metadata.loaded(v);
              if (v instanceof HTMLVideoElement && v.videoWidth && v.videoHeight)
                setAspect(v.videoWidth / v.videoHeight);
            }}
          />
          {startMs === null || locked ? (
            <ShapeLayer shapes={startMs === null ? visible : shapes} aspect={aspect} />
          ) : (
            <DrawLayer
              tool={tool}
              aspect={aspect}
              shapes={shapes}
              onAdd={(shape) => setShapes((v) => [...v, shape])}
            />
          )}
        </div>
      ) : (
        <div className="px-4 lg:px-0">
          <audio
            key={metadata.playerKey}
            ref={attach}
            controls={startMs === null}
            {...metadata.events}
            preload="metadata"
            className="w-full"
            onTimeUpdate={() => setMs(mediaMs(ref.current?.currentTime ?? 0))}
            onRateChange={syncRate}
            onLoadedMetadata={(event) => {
              keepRate();
              metadata.loaded(event.currentTarget);
            }}
          />
        </div>
      )}

      {playable && (mediaError || duration === 0) && (
        <p className="mx-4 mt-3 text-sm text-muted lg:mx-0">
          素材无法播放或时长为零。
          <button
            type="button"
            className="font-semibold text-navy underline"
            disabled={media.isFetching}
            onClick={async () => {
              const next = await media.refetch();
              if (next.isSuccess) metadata.reload();
            }}
          >
            重新获取
          </button>
        </p>
      )}
      {playable && !mediaError && duration != null && startMs === null && (
        <div className="mx-4 lg:mx-0">
          <ReviewTimeline
            player={element}
            reviews={list}
            ms={ms}
            duration={duration}
            onSeek={seek}
          />
        </div>
      )}

      {playable && !mediaError && duration !== 0 && startMs === null && (
        <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 lg:mx-0">
          <button
            type="button"
            onClick={() => begin()}
            disabled={!canLocate || duration == null}
            className="btn btn-flag disabled:opacity-50"
          >
            <MessageSquarePlus aria-hidden="true" className="size-5" />在 {seconds(ms)} 秒点评
          </button>
          <SpeedControl rate={rate} onChange={applyRate} />
        </div>
      )}
      {canReturn && playable && !mediaError && duration !== 0 && startMs === null && (
        <div className="card-flat mx-4 mt-4 px-4 py-3 lg:mx-0">
          <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              className="size-5"
              checked={fixedSpeed}
              onChange={(event) => setFixedSpeed(event.target.checked)}
            />
            首交匀速，按拍定位（可选）
          </label>
          {fixedSpeed && (
            <>
              <p className="text-sm text-muted">
                暂停在这一段的第 1 拍，填实际速度。变速或起拍不清时取消勾选，按时间点评。
              </p>
              <TimingInputs
                version="首交"
                value={timingFields}
                onChange={setTimingFields}
                player={() => element}
                disabled={duration == null}
              />
              {timing && target && targetMs != null ? (
                inClip(targetMs, duration) ? (
                  <button
                    type="button"
                    className="btn btn-ghost mt-3"
                    disabled={!canLocate}
                    onClick={() => begin(targetMs)}
                  >
                    到第 {target.targetCount} 拍点评 · {seconds(targetMs)} 秒
                  </button>
                ) : (
                  <p className="mt-2 text-sm text-zhu-text">
                    重点拍超出已知时长，请核对起拍和速度。
                  </p>
                )
              ) : (
                <p className="mt-2 text-sm text-muted">
                  起拍精确到毫秒，速度填 20–300 BPM。点评需填段落和拍号。
                </p>
              )}
            </>
          )}
        </div>
      )}
      {startMs !== null && !locked && kind === 'VIDEO' && (
        <div className="mx-4 mt-3 flex flex-wrap items-center gap-2 lg:mx-0">
          <span className="font-num text-base text-navy">{clock(startMs)}</span>
          <span className="text-sm text-muted">在画面上画：</span>
          {(Object.keys(TOOL_LABEL) as Tool[]).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tool === t}
              onClick={() => setTool(t)}
              className={clsx(
                'h-9 rounded-[3px] px-3 text-sm font-semibold',
                tool === t
                  ? 'bg-navy text-white'
                  : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
              )}
            >
              {TOOL_LABEL[t]}
            </button>
          ))}
          <button
            type="button"
            disabled={!shapes.length}
            onClick={() => setShapes((v) => v.slice(0, -1))}
            aria-label="撤销上一笔"
            className="grid size-9 place-items-center text-muted disabled:opacity-40"
          >
            <Undo2 aria-hidden="true" className="size-5" />
          </button>
          <button
            type="button"
            disabled={!shapes.length}
            onClick={() => setShapes([])}
            aria-label="清空标注"
            className="grid size-9 place-items-center text-muted disabled:opacity-40"
          >
            <Eraser aria-hidden="true" className="size-5" />
          </button>
        </div>
      )}
    </div>
  );
  const notes = (showCurrent?: () => void) => (
    <div className="min-w-0 px-4 lg:px-0">
      {unconfirmed ? (
        <section className="card mb-6 px-4 py-4">
          <h2 className="title text-base">点评保存结果待核对</h2>
          <p className="mt-2 text-sm text-muted">
            {startMs !== null ? `${seconds(startMs)} 秒` : '整份作业'}
            {voice ? ' · 含语音' : ''}
          </p>
          {body.trim() && <p className="mt-2 whitespace-pre-line text-sm">{body}</p>}
          {voice && <RecordingPreview file={voice} video={false} className="mt-2 h-10 w-full" />}
          {save.isPending ? (
            <p role="status" className="mt-3 text-sm text-muted">
              正在核对原点评…
            </p>
          ) : save.error instanceof ReviewReceiptExpired ||
            (save.error instanceof ApiError && save.error.code === 'IDEMPOTENCY_CONFLICT') ? (
            <p role="alert" className="mt-3 text-sm text-zhu-text">
              原请求已无法安全重试，请先查看下方已有点评。
            </p>
          ) : (
            <>
              <p role="alert" className="mt-3 text-sm text-zhu-text">
                {save.error instanceof ApiError && save.error.code === 'IDEMPOTENCY_IN_PROGRESS'
                  ? '服务端仍在处理，请稍后核对。'
                  : errorText(save.error)}
              </p>
              <p className="mt-2 text-sm text-muted">
                如果原点评未保存，核对时将按原内容保存。请保留本页，离开后无法继续核对。
              </p>
              <button
                type="button"
                className="btn btn-flag mt-3"
                onClick={() => save.mutate('check')}
              >
                核对并保存原点评
              </button>
            </>
          )}
          <button
            type="button"
            className="mt-2 min-h-11 text-sm font-semibold text-muted underline disabled:opacity-50"
            disabled={save.isPending || !reviews.isSuccess || reviews.isFetching}
            onClick={cancel}
          >
            已核对下方点评，清空本页草稿
          </button>
        </section>
      ) : (
        showComposer && (
          <fieldset
            className="min-w-0"
            disabled={locked}
            onChangeCapture={() => {
              if (startMs === null) setPlainOpen(true);
            }}
          >
            <Composer
              lessonTarget={h?.lesson?.targetAvailable ? h.practiceTarget : undefined}
              assertAllowed={assertReview}
              startMs={kind === 'CHECKIN' ? null : startMs}
              count={count}
              setCount={setCount}
              setName={setName}
              setSetName={setSetName}
              body={body}
              setBody={setBody}
              tags={tags}
              setTags={setTags}
              voice={voice}
              setVoice={setVoice}
              recording={recording}
              onRecorderState={setRecorderState}
              openPlain={() => {
                if (startMs === null) setPlainOpen(true);
              }}
              canSave={canSave}
              saving={save.isPending}
              error={
                recorderState === 'stopped'
                  ? '上次录音已中断，没有保存语音。请重新录制，或只保存文字。'
                  : save.isError
                    ? errorText(save.error)
                    : count && !validCount(Number(count))
                      ? '拍号应为 1 到 100000 的整数。'
                      : shapes.length > 200
                        ? '这条点评最多画 200 笔，请撤销几笔。'
                        : startMs !== null && !interval
                          ? '标记不在素材时长内，请重新选择。'
                          : null
              }
              onSave={() => {
                if (canSave) save.mutate('save');
              }}
              onCancel={drafting && !locked && !recording ? cancel : undefined}
            />
          </fieldset>
        )
      )}
      <h2 className="title mt-6 text-[1.0625rem] lg:mt-0">
        已有点评{' '}
        {reviews.isSuccess && <span className="font-num text-base text-muted">{list.length}</span>}
      </h2>
      {reviews.isError ? (
        <ErrorState error={reviews.error} retry={() => void reviews.refetch()} />
      ) : reviews.isPending ? (
        <Skeleton rows={1} />
      ) : list.length ? (
        <div className="-mx-4">
          <ReviewList
            reviews={list}
            onRefreshReviews={async () => {
              await assertReview();
              const result = await reviews.refetch({ cancelRefetch: false, throwOnError: true });
              return result.data?.items ?? [];
            }}
            activeMs={ms}
            duration={duration}
            onSeek={
              playable && !mediaError && startMs === null
                ? (at) => {
                    showCurrent?.();
                    seek(at);
                    requestAnimationFrame(() => element?.scrollIntoView({ block: 'center' }));
                  }
                : undefined
            }
            primaryId={s?.primaryCommentId ?? primaryId}
            onPrimary={
              canReturn && !recording && startMs === null
                ? (comment) => {
                    setPrimaryId(comment?.id);
                    setReturning(Boolean(comment));
                    if (comment?.anchor) seek(comment.anchor.startMs);
                  }
                : undefined
            }
          />
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted">还没有点评。</p>
      )}
      {s && s.attempt === 1 && (
        <Verdict
          actorId={me.id}
          submissionId={id}
          submission={s}
          draft={gradeDraft}
          setDraft={setGradeDraft}
          reasonDraft={reasonDraft}
          setReason={setReasonDraft}
          flow={flow}
          canReturn={canReturn}
          returnVersion={returnVersion}
          setReturning={setReturning}
          primary={primary}
          useTiming={fixedSpeed}
          timing={timing}
          duration={duration}
          clearTiming={() => setFixedSpeed(false)}
          drafting={drafting}
        />
      )}
    </div>
  );
  return (
    <main
      className="pb-10 [overflow-wrap:anywhere]"
      onPlayCapture={(event) => {
        for (const other of event.currentTarget.querySelectorAll<HTMLMediaElement>('video,audio'))
          if (other !== event.target && !other.paused) other.pause();
      }}
    >
      {recording ? (
        <header className="sticky top-0 z-30 flex min-h-12 items-center justify-between gap-2 border-b border-line bg-paper px-4 lg:top-16">
          <h1 className="title text-base">{s?.attempt === 2 ? '重交复核' : '点评作业'}</h1>
          <button
            type="button"
            className="min-h-11 text-sm font-semibold text-navy underline"
            onClick={() => document.getElementById('review-voice')?.focus()}
          >
            返回录音区
          </button>
        </header>
      ) : (
        <AppBar
          title={s?.attempt === 2 ? '重交复核' : '点评作业'}
          back={homeworkId ? listHref : '/teach'}
          right={
            queue.isSuccess && (
              <span className="shrink-0 pr-2 text-sm font-semibold text-muted">
                {scope?.retry ? '重交待评' : '待点评'} · {queueItems.length}
              </span>
            )
          }
        />
      )}
      {(queue.isError || nextFailed) && (
        <div
          id="review-recovery"
          role="alert"
          tabIndex={-1}
          className="mx-4 mt-3 flex scroll-mt-32 flex-wrap items-center justify-between gap-2 border-l-4 border-teng bg-teng-soft px-3 py-2 text-sm"
        >
          <p>
            {nextFailed
              ? pendingChanges
                ? '本份还有未保存的修改，请先处理再继续。'
                : '本份已保存。下一份暂时未能打开，请核对账号后继续。'
              : '待点评名单读取失败，仍可处理本份。'}
          </p>
          <button
            className="btn btn-ghost btn-sm"
            type="button"
            disabled={resuming || queue.isFetching || (nextFailed && Boolean(pendingChanges))}
            onClick={() => (nextFailed ? startResuming(resolveNext) : void queue.refetch())}
          >
            {nextFailed ? '继续批改' : '重读名单'}
          </button>
        </div>
      )}
      {header()}
      {s && s.attempt === 2 && h && pair.isSuccess ? (
        <ReviewComparison
          key={pair.data.previousExpired ? 'expired' : pair.data.previous?.id}
          pair={pair.data}
          draft={recheckDraft}
          setDraft={setRecheckDraft}
          positionDraft={positionDraft}
          setPositionDraft={setPositionDraft}
          actorId={me.id}
          submission={s}
          homework={h}
          flow={flow}
          current={element}
          currentRevision={metadata.revision}
          currentDuration={playable && !mediaError ? duration : undefined}
          notes={notes}
          drafting={drafting}
        >
          {mediaPanel}
        </ReviewComparison>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:px-4">
          {mediaPanel}
          {notes()}
        </div>
      )}
    </main>
  );
}

function ReviewReadError({
  error,
  retry,
  hasDraft,
}: {
  error: unknown;
  retry: () => void;
  hasDraft: boolean;
}) {
  return (
    <>
      {hasDraft && (
        <p role="status" className="mx-4 mt-4 text-sm text-muted">
          本页保留了未提交的内容。请在此重试，离开页面会清空草稿。
        </p>
      )}
      <ErrorState error={error} retry={retry} />
    </>
  );
}

type SetState<T> = (value: T) => void;

function Composer(props: {
  lessonTarget?: Parameters<typeof targetText>[0];
  assertAllowed: () => Promise<void>;
  startMs: number | null;
  count: string;
  setCount: SetState<string>;
  setName: string;
  setSetName: SetState<string>;
  body: string;
  setBody: SetState<string>;
  tags: string[];
  setTags: SetState<string[]>;
  voice: Blob | null;
  setVoice: SetState<Blob | null>;
  recording: string | null;
  onRecorderState: SetState<AudioRecorderState>;
  openPlain: () => void;
  canSave: boolean;
  saving: boolean;
  error: string | null;
  onSave: () => void;
  onCancel?: () => void;
}) {
  const [query, setQuery] = useState('');
  const skills = useQuery({
    queryKey: ['skill-nodes'],
    queryFn: () => call(() => api.GET('/api/v1/skill-nodes')),
    staleTime: 60 * 60_000,
  });
  const names = new Map((skills.data ?? []).map((n) => [n.code, n.name]));
  const options = (skills.data ?? [])
    .filter((n) => !props.tags.includes(n.code))
    .filter((n) => !query.trim() || n.name.includes(query.trim()) || n.code.includes(query.trim()))
    .slice(0, 10);
  const voice = props.voice;

  return (
    <div className="card mb-6 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <p className="title text-base">
          {props.startMs !== null ? `点评 ${seconds(props.startMs)} 秒这一拍` : '写整份作业的点评'}
        </p>
        {props.onCancel && (
          <button
            type="button"
            onClick={props.onCancel}
            aria-label="取消这条点评"
            className="grid size-9 place-items-center text-muted"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        )}
      </div>
      {props.startMs !== null && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="text-sm font-semibold">
            第几拍（可不填）
            <input
              inputMode="numeric"
              value={props.count}
              onChange={(event) =>
                props.setCount(event.target.value.replace(/\D/g, '').slice(0, 6))
              }
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-base text-navy"
            />
          </label>
          <label className="text-sm font-semibold">
            段落（可不填）
            <input
              value={props.setName}
              onChange={(event) => props.setSetName(event.target.value.slice(0, 200))}
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-base text-navy"
            />
          </label>
        </div>
      )}
      {props.startMs !== null && props.lessonTarget && (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted">
          <button
            type="button"
            className="min-h-11 font-semibold text-navy underline"
            onClick={() => {
              props.setCount(String(props.lessonTarget!.targetCount));
              props.setSetName(props.lessonTarget!.set);
            }}
          >
            标为作业重点第 {props.lessonTarget.targetCount} 拍
          </button>
          <span>
            {reviewedTarget(
              { set: props.setName.trim(), count: Number(props.count) },
              props.lessonTarget,
            )
              ? '学生可从点评跳回课时跟练。'
              : '填入指定段落和范围内的拍号，学生即可跳回课时跟练。'}
          </span>
        </div>
      )}
      <label className="mt-3 block text-sm font-semibold">
        点评
        <textarea
          value={props.body}
          onChange={(event) => props.setBody(event.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="例如：这一拍右臂再抬高一点，和肩平齐。"
          className="mt-1 block w-full resize-y rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
        />
      </label>

      <div className="mt-3">
        <p className="text-sm font-semibold">技能（可选）</p>
        {props.tags.length > 0 && (
          <p className="mt-2 flex flex-wrap gap-1.5">
            {props.tags.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => props.setTags(props.tags.filter((t) => t !== code))}
                className="tag"
                aria-label={`去掉技能 ${names.get(code) ?? code}`}
              >
                {names.get(code) ?? code} ×
              </button>
            ))}
          </p>
        )}
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜技能，例如“节拍”"
          className="mt-2 block h-10 w-full rounded-[3px] bg-surface px-3 text-sm"
        />
        {options.length > 0 && (
          <p className="mt-2 flex flex-wrap gap-1.5">
            {options.map((n) => (
              <button
                key={n.code}
                type="button"
                onClick={() => props.setTags([...props.tags, n.code])}
                className="h-8 rounded-[3px] bg-surface px-2 text-xs font-semibold text-navy"
              >
                + {n.name}
              </button>
            ))}
          </p>
        )}
      </div>

      {!props.saving && (
        <div
          id="review-voice"
          tabIndex={-1}
          className="mt-4 scroll-mt-32"
          onClickCapture={props.openPlain}
        >
          <p className="text-sm font-semibold">语音点评（可选）</p>
          {props.voice ? (
            <div className="mt-2 flex items-center gap-2">
              {voice && (
                <RecordingPreview file={voice} video={false} className="h-10 min-w-0 flex-1" />
              )}
              <button
                type="button"
                onClick={() => props.setVoice(null)}
                className="h-9 px-2 text-sm font-semibold text-muted"
              >
                重录
              </button>
            </div>
          ) : (
            <div className="mt-2">
              <AudioRecorder
                kind="voice"
                onStateChange={props.onRecorderState}
                onRecorded={props.setVoice}
                assertAllowed={props.assertAllowed}
              />
            </div>
          )}
        </div>
      )}

      {props.recording ? (
        <p role="status" className="mt-3 text-sm font-semibold text-navy">
          {props.recording}
        </p>
      ) : (
        props.error && <p className="mt-3 text-sm text-zhu-text">{props.error}</p>
      )}
      <button
        type="button"
        disabled={!props.canSave}
        onClick={props.onSave}
        className="btn btn-ghost mt-4 disabled:opacity-50"
      >
        {props.saving ? '保存中…' : '保存这条点评'}
      </button>
    </div>
  );
}

/** 播放速度：0.5× / 0.75× / 1×，慢放看清动作；点评时间仍按媒体时间记 */
function SpeedControl({
  rate,
  onChange,
}: {
  rate: number;
  onChange: (rate: PlaybackRate) => void;
}) {
  return (
    <div role="group" aria-label="播放速度" className="flex items-center gap-1.5">
      <span className="text-sm text-muted">速度</span>
      {PLAYBACK_RATES.map((r) => (
        <button
          key={r}
          type="button"
          aria-pressed={rate === r}
          onClick={() => onChange(r)}
          className={clsx(
            'h-9 min-w-11 rounded-[3px] px-2 font-num text-base',
            rate === r
              ? 'bg-navy text-white'
              : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
          )}
        >
          {r}×
        </button>
      ))}
    </div>
  );
}

function Verdict({
  actorId,
  submissionId,
  submission,
  draft,
  setDraft,
  reasonDraft,
  setReason,
  flow,
  canReturn,
  returnVersion,
  setReturning,
  primary,
  timing,
  duration,
  useTiming,
  clearTiming,
  drafting,
}: {
  actorId: string;
  submissionId: string;
  submission: Submission;
  draft?: GradeDraft;
  setDraft: SetState<GradeDraft | undefined>;
  reasonDraft?: ReturnDraft;
  setReason: SetState<ReturnDraft | undefined>;
  flow: { nextId: string | null; listHref: string; resolveNext: () => Promise<void> } | null;
  canReturn: boolean;
  returnVersion?: number;
  setReturning: (value: boolean) => void;
  primary?: Review;
  timing: Timing | null;
  duration?: number;
  useTiming: boolean;
  clearTiming: () => void;
  drafting: boolean;
}) {
  const queryClient = useQueryClient();
  const [leaving, startLeaving] = useTransition();
  const plan = gradePlan(submission, draft);
  const { score, feedback } = draft ?? gradeFields(submission);
  const returning = returnVersion !== undefined;
  const returnChanged = returning && returnVersion !== submission.version;
  const comparing = plan.action === 'compare';
  const saved = plan.action === 'continue';
  const reason =
    reasonDraft && reasonDraft.id === primary?.id
      ? reasonDraft.text
      : (primary?.body.slice(0, 500) ?? '');
  const verified =
    timing &&
    timedPoint(primary?.anchor, timing) &&
    inClip(beatMs(timing, primary.anchor.count), duration)
      ? timing
      : undefined;
  const refresh = () => {
    for (const key of ['submission', 'submissions', 'homework', 'my-homework'])
      void queryClient.invalidateQueries({ queryKey: [key] });
  };
  const queryKey = ['submission', submissionId, actorId];
  const readLatest = async (error: unknown) => {
    if (error instanceof ApiError && (error.status === 409 || reviewUnavailable(error)))
      await queryClient.invalidateQueries({ queryKey, exact: true });
  };
  const lifetime = useHomeworkAction();
  const grade = useMutation({
    ...homeworkAction,
    mutationFn: async ({
      body,
      key,
    }: {
      by: 'save' | 'next';
      body: { grade: number; feedback: string; version: number };
      key: string;
    }) => {
      const signal = lifetime.signal();
      await requireTeachingAccount(actorId);
      signal.throwIfAborted();
      return call(() =>
        api.POST('/api/v1/homework-submissions/{id}/grade', {
          signal,
          params: { path: { id: submissionId }, header: { 'Idempotency-Key': key } },
          body,
        }),
      );
    },
    onError: readLatest,
    onSuccess: async (record) => {
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<Submission>(queryKey, (old) =>
        old && old.version <= record.version ? { ...old, ...record } : old,
      );
      setDraft(undefined);
      refresh();
    },
  });
  const giveBack = useMutation({
    ...homeworkAction,
    mutationFn: async (version: number) => {
      const signal = lifetime.signal();
      await requireTeachingAccount(actorId);
      signal.throwIfAborted();
      return call(() =>
        api.POST('/api/v1/homework-submissions/{id}/return', {
          signal,
          params: { path: { id: submissionId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            version,
            reason: reason.trim(),
            ...(primary ? { primaryCommentId: primary.id } : {}),
            ...(verified ? { originalTiming: verified } : {}),
          },
        }),
      );
    },
    onError: readLatest,
    onSuccess: () => {
      setDraft(undefined);
      setReason(undefined);
      setReturning(false);
      refresh();
    },
  });
  const busy = grade.isPending || giveBack.isPending || leaving;
  const saveGrade = (by: 'save' | 'next') => {
    if (busy || drafting || returning) return;
    if (saved && by === 'next' && flow) {
      startLeaving(flow.resolveNext);
      return;
    }
    if (plan.action !== 'save') return;
    grade.mutate(
      { by, body: plan.body, key: idempotencyKey() },
      {
        onSuccess: () => {
          if (by === 'next' && flow) startLeaving(flow.resolveNext);
        },
      },
    );
  };
  if (submission.status === 'RETURNED')
    return (
      <div className="mt-6 rounded-[4px] bg-surface px-4 py-3 text-sm text-muted" role="status">
        <p>已退回，等学生重交。</p>
        {submission.returnReason && (
          <p className="mt-1 whitespace-pre-wrap">{submission.returnReason}</p>
        )}
        {(draft || (returning && reason)) && (
          <details className="mt-3">
            <summary className="xm-disclosure cursor-pointer font-semibold text-navy">
              查看本页未提交的草稿
            </summary>
            {draft && (
              <p className="mt-2 whitespace-pre-wrap">
                {draft.score && draft.score + ' 分 · '}
                {draft.feedback}
              </p>
            )}
            {returning && <p className="mt-2 whitespace-pre-wrap">{reason}</p>}
          </details>
        )}
      </div>
    );

  return (
    <div className="card mt-6 px-4 py-4">
      {drafting && <p className="mb-3 text-sm text-muted">请先保存或取消正在写的点评。</p>}
      {(comparing || returnChanged) && (
        <div className="mb-4 border-l-4 border-teng bg-teng-soft px-3 py-3 text-sm">
          <div role="alert">
            <h3 className="font-semibold text-navy">
              提交已更新
              {typeof submission.grade === 'number' && ' · 最新评分 ' + submission.grade + ' 分'}
            </h3>
            {submission.feedback && (
              <p className="mt-2 whitespace-pre-wrap">{submission.feedback}</p>
            )}
            <p className="mt-2">
              {returning
                ? '退回原因仍保留在下方，请取消退回并核对最新结果。'
                : '下方是你的草稿。保留修改只会带入你改过的内容，核对后再保存。'}
            </p>
          </div>
          {!returning && draft && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={() => {
                  grade.reset();
                  setDraft(undefined);
                }}
              >
                采用最新评分
              </button>
              <button
                type="button"
                className="btn btn-sm bg-navy text-white"
                disabled={busy}
                onClick={() => {
                  grade.reset();
                  setDraft(keepGradeEdits(submission, draft));
                }}
              >
                保留我的修改
              </button>
            </div>
          )}
        </div>
      )}
      {!returning && (
        <>
          <p className="title text-base">{comparing ? '我的草稿' : '总评'}</p>
          <div className="mt-3 flex items-end gap-3">
            <label className="w-28 shrink-0 text-sm font-semibold">
              分数（0–100）
              <input
                inputMode="numeric"
                value={score}
                onChange={(event) => {
                  grade.reset();
                  setDraft(
                    editGrade(submission, draft, {
                      score: event.target.value.replace(/\D/g, '').slice(0, 3),
                    }),
                  );
                }}
                readOnly={comparing}
                disabled={busy}
                className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-lg text-navy"
              />
            </label>
            {!comparing && submission.status === 'GRADED' && (
              <p className="pb-2 text-sm text-muted">
                {saved ? '已评分，可直接继续。' : '保存修改后会再次通知学员。'}
              </p>
            )}
          </div>
          {Number(score) > 100 && <p className="mt-2 text-sm text-zhu-text">分数不能超过 100。</p>}
          <label className="mt-3 block text-sm font-semibold">
            总评
            <textarea
              value={feedback}
              onChange={(event) => {
                grade.reset();
                setDraft(editGrade(submission, draft, { feedback: event.target.value }));
              }}
              readOnly={comparing}
              disabled={busy}
              rows={3}
              maxLength={2000}
              placeholder="整体怎么样、下一步练什么"
              className="mt-1 block w-full resize-y rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
            />
          </label>
          {process.env.NEXT_PUBLIC_AGENT_WORKSPACE === 'true' && !busy && !comparing && (
            <FeedbackAgent
              key={actorId + ':' + submissionId}
              version={submission.version}
              current={feedback}
              apply={(v) => {
                grade.reset();
                setDraft(editGrade(submission, draft, { feedback: v }));
              }}
            />
          )}
          {saved && grade.isSuccess && grade.data.version === submission.version && (
            <p role="status" className="mt-2 text-sm text-field">
              评分已保存
            </p>
          )}
          {grade.isError && !comparing && (
            <p role="alert" className="mt-2 text-sm text-zhu-text">
              {teachingError(grade.error)}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            {canReturn ? (
              <button
                type="button"
                disabled={drafting || busy || comparing}
                onClick={() => setReturning(true)}
                className="h-9 text-sm font-semibold text-muted underline underline-offset-4"
              >
                退回重交
              </button>
            ) : (
              <span />
            )}
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {flow && !comparing && (
                <button
                  type="button"
                  disabled={drafting || busy || (!saved && plan.action !== 'save')}
                  onClick={() => saveGrade('next')}
                  className={clsx(
                    'btn disabled:opacity-50',
                    flow.nextId ? 'btn-flag' : 'btn-ghost',
                  )}
                >
                  {leaving
                    ? flow.nextId
                      ? '正在打开下一份…'
                      : '正在回到列表…'
                    : grade.isPending && grade.variables.by === 'next'
                      ? '保存中…'
                      : saved
                        ? flow.nextId
                          ? '批下一份'
                          : '回到列表'
                        : flow.nextId
                          ? '保存并批下一份'
                          : '保存并回到列表'}
                </button>
              )}
              {!comparing && !saved && (
                <button
                  type="button"
                  disabled={drafting || busy || plan.action !== 'save'}
                  onClick={() => saveGrade('save')}
                  className={clsx(
                    'btn disabled:opacity-50',
                    flow?.nextId ? 'btn-ghost' : 'btn-flag',
                  )}
                >
                  {grade.isPending && grade.variables.by === 'save' ? '保存中…' : '保存评分'}
                </button>
              )}
            </div>
          </div>
        </>
      )}
      {returning && (
        <div>
          <p className="title mb-2 text-base">退回重交</p>
          {primary ? (
            <p className="mb-2 break-words text-sm text-navy">
              本次先改 · {primary.anchor ? pointText(primary.anchor) : primary.body || '语音点评'}
            </p>
          ) : (
            <p className="mb-2 text-sm text-muted">
              可在已有点评中选一条“本次先改”，学生会直接看到重点。
            </p>
          )}
          {useTiming &&
            (verified ? (
              <p className="mb-2 text-sm text-muted">
                第 1 拍在 {seconds(verified.firstBeatMs)} 秒 · {verified.bpm}{' '}
                BPM，学生可提前一拍播放。
              </p>
            ) : (
              <div className="mb-2 text-sm text-zhu-text">
                <p>
                  要按拍定位，请选有段落和拍号的主点评，核对实际速度与起拍。按拍计算与点评位置相差不能超过
                  80 毫秒。
                </p>
                <button
                  type="button"
                  onClick={clearTiming}
                  className="min-h-10 font-semibold text-navy underline"
                >
                  取消按拍定位，保留原点评
                </button>
              </div>
            ))}
          <label className="block text-sm font-semibold">
            退回原因（学生能看到，截止前可以重交一次）
            <textarea
              value={reason}
              onChange={(event) => {
                giveBack.reset();
                setReason({ id: primary?.id, text: event.target.value });
              }}
              disabled={busy}
              readOnly={returnChanged}
              rows={2}
              maxLength={500}
              className="mt-1 block w-full resize-none rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
            />
          </label>
          {giveBack.isError && !returnChanged && (
            <p className="mt-2 text-sm text-zhu-text">{teachingError(giveBack.error)}</p>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReturning(false)}
              disabled={busy}
              className="h-11 px-3 text-sm font-semibold text-muted"
            >
              取消
            </button>
            <button
              type="button"
              disabled={
                !canReturn ||
                drafting ||
                !reason.trim() ||
                busy ||
                returnChanged ||
                (useTiming && !verified)
              }
              onClick={() => giveBack.mutate(returnVersion)}
              className="btn btn-ghost disabled:opacity-50"
            >
              {giveBack.isPending ? '退回中…' : primary ? '带着主点评退回' : '退回'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
