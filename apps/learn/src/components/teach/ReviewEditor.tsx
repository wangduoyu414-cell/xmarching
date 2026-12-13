'use client';
import { submissionReviews, submissionsFor } from '@/lib/homework-pages';
import { submissionLifetime } from '@/lib/submission-attempt';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Eraser, MessageSquarePlus, Undo2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { AppBar } from '@/components/AppBar';
import { AudioRecorder } from '@/components/homework/AudioRecorder';
import { DrawLayer, TOOL_LABEL, type Tool } from '@/components/review/DrawLayer';
import { ReviewList } from '@/components/review/ReviewPlayer';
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
  type Review,
} from '@/lib/homework';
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
import { TimingInputs } from './TimingInputs';
import { ReviewComparison } from './ReviewComparison';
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

function ReviewWorkspace({
  id,
  me,
  context,
}: {
  id: string;
  me: Me;
  context?: ReviewContext | null;
}) {
  const queryClient = useQueryClient();
  const [lifetime] = useState(submissionLifetime);
  useEffect(() => {
    lifetime.start();
    return lifetime.stop;
  }, [lifetime]);
  const assertSession = useCallback(async () => {
    if (!lifetime.active()) throw new ReviewSessionChanged();
    const current = await call(() => api.GET('/api/v1/me'));
    if (!lifetime.active() || current.id !== me.id) throw new ReviewSessionChanged();
  }, [lifetime, me.id]);
  const assertReview = useCallback(async () => {
    await assertSession();
    await call(() => api.GET('/api/v1/homework-submissions/{id}', { params: { path: { id } } }));
    await assertSession();
  }, [assertSession, id]);
  const submission = useQuery({
    queryKey: ['submission', id, me.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}', { params: { path: { id } }, signal }),
      ),
    enabled: Boolean(me),
    refetchInterval: (query) =>
      ['PENDING', 'IMPORTING', 'UNKNOWN', 'TRANSCODING'].includes(
        query.state.data?.mediaStatus ?? '',
      )
        ? 20000
        : query.state.data?.mediaStatus === 'READY'
          ? 5000
          : false,
  });
  const homeworkId = submission.data?.homeworkId;
  const homework = useQuery({
    queryKey: ['homework', homeworkId, me.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework/{id}', { params: { path: { id: homeworkId! } }, signal }),
      ),
    enabled: Boolean(me && homeworkId),
  });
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
    enabled: ready && !submission.isError,
    staleTime: 4 * 60_000,
  });
  const reviews = useQuery({
    queryKey: ['submission-reviews', id, me.id],
    queryFn: ({ signal }) => submissionReviews(id, signal),
    enabled: Boolean(me && submission.isSuccess),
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
    enabled: Boolean(homework.isSuccess),
  });

  // 播放
  const ref = useRef<HTMLMediaElement | null>(null);
  const [element, setElement] = useState<HTMLMediaElement | null>(null);
  const attach = useCallback((node: HTMLMediaElement | null) => {
    ref.current = node;
    setElement(node);
  }, []);
  const playable = ready && !media.isError && Boolean(media.data?.url || media.data?.hlsUrl);
  useMediaSource(element, playable ? media.data : undefined);
  const [ms, setMs] = useState(0);
  const [duration, setDuration] = useState<number | undefined>();
  const [mediaError, setMediaError] = useState(false);
  const [aspect, setAspect] = useState(16 / 9);
  const list = reviews.isSuccess ? reviews.data.items : [];
  const [primaryId, setPrimaryId] = useState<string>();
  const [returning, setReturning] = useState(false);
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
  const reset = () => {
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
    mutationFn: async () => {
      const draft = structuredClone({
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
      });
      await assertReview();
      const audioFileId = voice
        ? await uploadMedia(
            voice,
            `review.${baseType(voice.type).endsWith('webm') ? 'webm' : 'm4a'}`,
            () => {},
            'HOMEWORK_FEEDBACK',
            undefined,
            assertReview,
          )
        : undefined;
      await assertReview();
      return call(() =>
        api.POST('/api/v1/homework-submissions/{id}/comments', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            ...draft,
            ...(audioFileId ? { audioFileId } : {}),
          },
        }),
      );
    },
    onSuccess: () => {
      reset();
      void queryClient.invalidateQueries({ queryKey: ['submission-reviews', id] });
    },
  });

  const s = submission.data;
  const h = homework.data;
  const canReturn = Boolean(
    s?.attempt === 1 && s.status === 'SUBMITTED' && h?.status === 'OPEN' && !isPastDue(h.dueAt),
  );
  const canSave =
    Boolean(body.trim() || voice) &&
    !save.isPending &&
    (startMs === null || Boolean(interval)) &&
    (!count || validCount(Number(count))) &&
    shapes.length <= 200;
  const syncDuration = () => setDuration((ref.current?.duration ?? Number.NaN) * 1000);
  const flow =
    homeworkId && queue.isSuccess && s
      ? {
          nextId: nextToReview(
            queue.data.items.filter((row) => !scope?.retry || row.attempt === 2),
            s,
          ),
          listHref: scope ? reviewListHref(scope) : '/teach/homework/' + homeworkId,
          resolveNext: async () => {
            const listHref = scope ? reviewListHref(scope) : '/teach/homework/' + homeworkId;
            try {
              const fresh = await queue.refetch();
              if (fresh.isError || !fresh.data) return listHref;
              const next = nextToReview(
                fresh.data.items.filter((row) => !scope?.retry || row.attempt === 2),
                s,
              );
              return next ? reviewHref(next, scope) : listHref;
            } catch {
              return listHref;
            }
          },
        }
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

  if (submission.isPending || (submission.isSuccess && homework.isPending))
    return <Skeleton rows={4} />;
  if (submission.isError)
    return <ErrorState error={submission.error} retry={() => void submission.refetch()} />;
  if (homework.isError)
    return <ErrorState error={homework.error} retry={() => void homework.refetch()} />;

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
            ref={attach}
            playsInline
            preload="metadata"
            controls={startMs === null}
            className="absolute inset-0 size-full"
            onTimeUpdate={() => setMs(mediaMs(ref.current?.currentTime ?? 0))}
            onSeeked={() => setMs(mediaMs(ref.current?.currentTime ?? 0))}
            onRateChange={syncRate}
            onError={() => setMediaError(true)}
            onDurationChange={syncDuration}
            onLoadedMetadata={() => {
              const v = ref.current;
              if (!v) return;
              keepRate();
              setMediaError(false);
              syncDuration();
              if (v instanceof HTMLVideoElement && v.videoWidth && v.videoHeight)
                setAspect(v.videoWidth / v.videoHeight);
            }}
          />
          {startMs === null ? (
            <ShapeLayer shapes={visible} aspect={aspect} />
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
            ref={attach}
            controls={startMs === null}
            onError={() => setMediaError(true)}
            onDurationChange={syncDuration}
            preload="metadata"
            className="w-full"
            onTimeUpdate={() => setMs(mediaMs(ref.current?.currentTime ?? 0))}
            onRateChange={syncRate}
            onLoadedMetadata={() => {
              keepRate();
              setMediaError(false);
              syncDuration();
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
            onClick={() => void media.refetch()}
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
            disabled={duration == null}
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
      {startMs !== null && kind === 'VIDEO' && (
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
      {(startMs !== null ||
        kind === 'CHECKIN' ||
        (kind && !playable) ||
        mediaError ||
        duration === 0) && (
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
          canSave={canSave}
          saving={save.isPending}
          error={
            save.isError
              ? save.error instanceof ReviewSessionChanged
                ? '登录账号已变化，旧点评已停止提交。请刷新后重新核对。'
                : errorText(save.error)
              : count && !validCount(Number(count))
                ? '拍号应为 1 到 100000 的整数。'
                : shapes.length > 200
                  ? '这条点评最多画 200 笔，请撤销几笔。'
                  : startMs !== null && !interval
                    ? '标记不在素材时长内，请重新选择。'
                    : null
          }
          onSave={() => save.mutate()}
          onCancel={startMs !== null ? reset : undefined}
        />
      )}
      <h2 className="title mt-6 text-[1.0625rem] lg:mt-0">
        已有点评 <span className="font-num text-base text-muted">{list.length}</span>
      </h2>
      {reviews.isError ? (
        <ErrorState error={reviews.error} retry={() => void reviews.refetch()} />
      ) : reviews.isPending ? (
        <Skeleton rows={1} />
      ) : list.length ? (
        <div className="-mx-4">
          <ReviewList
            reviews={list}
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
              canReturn && startMs === null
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
          flow={flow}
          canReturn={canReturn}
          returning={returning}
          setReturning={(value) => {
            setReturning(value);
            if (!value) setPrimaryId(undefined);
          }}
          primary={primary}
          useTiming={fixedSpeed}
          timing={timing}
          duration={duration}
          clearTiming={() => setFixedSpeed(false)}
          drafting={startMs !== null || Boolean(body || voice) || save.isPending}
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
      <AppBar
        title={s?.attempt === 2 ? '重交复核' : '点评作业'}
        back={flow?.listHref ?? (homeworkId ? `/teach/homework/${homeworkId}` : '/teach')}
      />
      {header()}
      {s && s.attempt === 2 && h ? (
        <ReviewComparison
          actorId={me.id}
          submission={s}
          homework={h}
          flow={flow}
          current={element}
          currentDuration={playable && !mediaError ? duration : undefined}
          notes={notes}
          drafting={startMs !== null || Boolean(body || voice) || save.isPending}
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
  const preview = useMemo(() => (voice ? URL.createObjectURL(voice) : null), [voice]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  return (
    <div className="card mb-6 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <p className="title text-base">
          {props.startMs !== null ? `点评 ${seconds(props.startMs)} 秒这一拍` : '写点评'}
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

      <div className="mt-4">
        <p className="text-sm font-semibold">语音点评（可选）</p>
        {props.voice ? (
          <div className="mt-2 flex items-center gap-2">
            {preview && <audio src={preview} controls className="h-10 min-w-0 flex-1" />}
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
            <AudioRecorder onRecorded={props.setVoice} assertAllowed={props.assertAllowed} />
          </div>
        )}
      </div>

      {props.error && <p className="mt-3 text-sm text-zhu-text">{props.error}</p>}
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

/**
 * 总评与评分；第一次提交可以退回重交（写明原因，学生能看到）。
 * 能拿到同一作业的提交列表时，多一个“保存并批下一份”：按交上来的先后跳到下一份待点评，
 * 没有下一份就回到作业页并提示已全部批完。
 */
function Verdict({
  actorId,
  submissionId,
  submission,
  flow,
  canReturn,
  returning,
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
  submission: {
    status: string;
    version: number;
    grade?: number;
    feedback?: string;
    attempt: number;
  };
  flow: { nextId: string | null; listHref: string; resolveNext: () => Promise<string> } | null;
  canReturn: boolean;
  returning: boolean;
  setReturning: (value: boolean) => void;
  primary?: Review;
  timing: Timing | null;
  duration?: number;
  useTiming: boolean;
  clearTiming: () => void;
  drafting: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [leaving, startLeaving] = useTransition();
  const [score, setScore] = useState(submission.grade != null ? String(submission.grade) : '');
  const [feedback, setFeedback] = useState(submission.feedback ?? '');
  const [reasonDraft, setReason] = useState<{ id?: string; text: string }>();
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
  // 参数只用来区分是哪个按钮发起的，好让那个按钮显示“保存中…”
  const grade = useMutation({
    mutationFn: async (_by: 'save' | 'next') => {
      await requireTeachingAccount(actorId);
      return call(() =>
        api.POST('/api/v1/homework-submissions/{id}/grade', {
          params: { path: { id: submissionId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { grade: Number(score), feedback: feedback.trim(), version: submission.version },
        }),
      );
    },
    onSuccess: refresh,
  });
  const giveBack = useMutation({
    mutationFn: async () => {
      await requireTeachingAccount(actorId);
      return call(() =>
        api.POST('/api/v1/homework-submissions/{id}/return', {
          params: { path: { id: submissionId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            version: submission.version,
            reason: reason.trim(),
            ...(primary ? { primaryCommentId: primary.id } : {}),
            ...(verified ? { originalTiming: verified } : {}),
          },
        }),
      );
    },
    onSuccess: () => {
      setReturning(false);
      refresh();
    },
  });
  const valid =
    !drafting &&
    !returning &&
    score !== '' &&
    Number(score) >= 0 &&
    Number(score) <= 100 &&
    Boolean(feedback.trim());
  if (submission.status === 'RETURNED')
    return (
      <p className="mt-6 rounded-[4px] bg-surface px-4 py-3 text-sm text-muted">
        已退回，等学生重交。
      </p>
    );

  return (
    <div className="card mt-6 px-4 py-4">
      {drafting && <p className="mb-3 text-sm text-muted">请先保存或取消正在写的点评。</p>}
      {!returning && (
        <>
          <p className="title text-base">总评</p>
          <div className="mt-3 flex items-end gap-3">
            <label className="w-28 text-sm font-semibold">
              分数（0–100）
              <input
                inputMode="numeric"
                value={score}
                onChange={(event) => setScore(event.target.value.replace(/\D/g, '').slice(0, 3))}
                className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-lg text-navy"
              />
            </label>
            {submission.status === 'GRADED' && (
              <p className="pb-3 text-sm text-muted">已评分，改了再保存会覆盖。</p>
            )}
          </div>
          <label className="mt-3 block text-sm font-semibold">
            总评
            <textarea
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="整体怎么样、下一步练什么"
              className="mt-1 block w-full resize-y rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
            />
          </label>
          {grade.isError && (
            <p className="mt-2 text-sm text-zhu-text">{teachingError(grade.error)}</p>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            {canReturn ? (
              <button
                type="button"
                disabled={drafting || grade.isPending || leaving}
                onClick={() => setReturning(true)}
                className="h-9 text-sm font-semibold text-muted underline underline-offset-4"
              >
                退回重交
              </button>
            ) : (
              <span />
            )}
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {flow && (
                <button
                  type="button"
                  disabled={!valid || grade.isPending || leaving}
                  onClick={() =>
                    grade.mutate('next', {
                      // 用替换而不是新开一页：连着批完，返回键仍回到来的地方，不用一份份退回去
                      onSuccess: () =>
                        startLeaving(async () => router.replace(await flow.resolveNext())),
                    })
                  }
                  className="btn btn-ghost disabled:opacity-50"
                >
                  {leaving
                    ? flow.nextId
                      ? '正在打开下一份…'
                      : '正在回到列表…'
                    : grade.isPending && grade.variables === 'next'
                      ? '保存中…'
                      : flow.nextId
                        ? '保存并批下一份'
                        : '保存并回到列表'}
                </button>
              )}
              <button
                type="button"
                disabled={!valid || grade.isPending || leaving}
                onClick={() => grade.mutate('save')}
                className="btn btn-flag disabled:opacity-50"
              >
                {grade.isPending && grade.variables === 'save' ? '保存中…' : '保存评分'}
              </button>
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
              onChange={(event) => setReason({ id: primary?.id, text: event.target.value })}
              rows={2}
              maxLength={500}
              className="mt-1 block w-full resize-none rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
            />
          </label>
          {giveBack.isError && (
            <p className="mt-2 text-sm text-zhu-text">{teachingError(giveBack.error)}</p>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReturning(false)}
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
                giveBack.isPending ||
                (useTiming && !verified)
              }
              onClick={() => giveBack.mutate()}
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
