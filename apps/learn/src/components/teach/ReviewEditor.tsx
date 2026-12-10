'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Eraser, MessageSquarePlus, Undo2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { AppBar } from '@/components/AppBar';
import { AudioRecorder } from '@/components/homework/AudioRecorder';
import { DrawLayer, TOOL_LABEL, type Tool } from '@/components/review/DrawLayer';
import { ReviewList } from '@/components/review/ReviewPlayer';
import { ShapeLayer } from '@/components/review/ShapeLayer';
import { useMediaSource } from '@/components/review/useMediaSource';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { baseType, clock, HOMEWORK_KIND, SUBMISSION_STATUS, uploadMedia } from '@/lib/homework';
import {
  mediaMs,
  nextToReview,
  PLAYBACK_RATES,
  type PlaybackRate,
  savedRate,
  saveRate,
} from '@/lib/review-flow';
import { useMe } from '@/lib/session';
import { anchorActive, formatShape, type Shape } from '@/lib/shapes';

const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});
/** 每条点评的标注在画面上停留多久（学生端按这个时段显示） */
const HOLD_MS = 2000;

/**
 * 逐拍点评（WP2.11“老师逐拍点评：标注、语音”，验收“老师的标注在学生端对位显示”）。
 * 播到要说的地方点“在这里点评”：画面停住，在上面圈、画箭头或线，填拍号、文字、技能，也可以录一段语音。
 * 右边是已有的点评、总评和评分；第一次提交可以退回重交。
 */
export function ReviewEditor({ id }: { id: string }) {
  const { me, loading } = useMe();
  const queryClient = useQueryClient();
  const submission = useQuery({
    queryKey: ['submission', id],
    queryFn: () =>
      call(() => api.GET('/api/v1/homework-submissions/{id}', { params: { path: { id } } })),
    enabled: Boolean(me),
  });
  const homeworkId = submission.data?.homeworkId;
  const homework = useQuery({
    queryKey: ['homework', homeworkId],
    queryFn: () =>
      call(() => api.GET('/api/v1/homework/{id}', { params: { path: { id: homeworkId! } } })),
    enabled: Boolean(homeworkId),
  });
  const kind = homework.data?.kind;
  const ready = submission.data?.mediaStatus === 'READY' && kind !== 'CHECKIN';
  const media = useQuery({
    queryKey: ['submission-media', id],
    queryFn: () =>
      call(() => api.GET('/api/v1/homework-submissions/{id}/media', { params: { path: { id } } })),
    enabled: ready,
    staleTime: 5 * 60_000,
  });
  const reviews = useQuery({
    queryKey: ['submission-reviews', id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}/comments', {
          params: { path: { id }, query: { pageSize: 100 } },
        }),
      ),
    enabled: Boolean(me),
  });
  // 同一作业里还没点评的提交，用来找“下一份”。只取待点评的：服务端按交上来的时间倒序分页，
  // 不加筛选时超过一页会漏掉最早交的
  const queue = useQuery({
    queryKey: ['submissions', 'manage', 'homework', homeworkId, 'SUBMITTED'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/homework-submissions', {
          params: { query: { homeworkId: homeworkId!, status: 'SUBMITTED', pageSize: 100 } },
        }),
      ),
    enabled: Boolean(me && homeworkId),
  });

  // 播放
  const ref = useRef<HTMLMediaElement | null>(null);
  const [element, setElement] = useState<HTMLMediaElement | null>(null);
  const attach = (node: HTMLMediaElement | null) => {
    ref.current = node;
    setElement(node);
  };
  useMediaSource(element, media.data);
  const [ms, setMs] = useState(0);
  const [duration, setDuration] = useState(0);
  const [aspect, setAspect] = useState(16 / 9);
  const list = reviews.data?.items ?? [];
  const anchored = list.filter((r) => r.anchor);
  const visible = anchored
    .filter((r) => anchorActive(r.anchor!, ms))
    .flatMap((r) => r.anchor!.shapes ?? []);
  const seek = (at: number) => {
    const element = ref.current;
    if (!element) return;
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
  const begin = () => {
    const element = ref.current;
    element?.pause();
    setStartMs(mediaMs(element?.currentTime ?? 0));
  };

  const save = useMutation({
    mutationFn: async () => {
      const audioFileId = voice
        ? await uploadMedia(
            voice,
            `review.${baseType(voice.type).endsWith('webm') ? 'webm' : 'm4a'}`,
            () => {},
            'HOMEWORK_FEEDBACK',
          )
        : undefined;
      return call(() =>
        api.POST('/api/v1/homework-submissions/{id}/comments', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            body: body.trim(),
            ...(startMs !== null && kind !== 'CHECKIN'
              ? {
                  anchor: {
                    startMs,
                    endMs: startMs + HOLD_MS,
                    ...(count ? { count: Number(count) } : {}),
                    ...(setName.trim() ? { set: setName.trim() } : {}),
                    ...(shapes.length ? { shapes: shapes.map(formatShape) } : {}),
                  },
                }
              : {}),
            ...(tags.length ? { skillTags: tags } : {}),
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
  const canSave = Boolean(body.trim() || voice) && !save.isPending;

  const header = () =>
    s &&
    h && (
      <section className="px-4 pt-4">
        <p className="text-xs font-semibold text-faint">
          {HOMEWORK_KIND[h.kind]}作业 · {h.title}
        </p>
        <h1 className="title mt-1 text-[1.375rem] leading-snug">{s.userName ?? '学员'}</h1>
        <p className="mt-1 text-sm text-muted">
          {TIME.format(new Date(s.submittedAt))} 交的
          {s.attempt > 1 ? ' · 第 2 次提交（重交）' : ''} · {SUBMISSION_STATUS[s.status]}
        </p>
        {s.note && <p className="mt-2 text-sm">学生留言：{s.note}</p>}
      </section>
    );

  if (loading || submission.isPending) return <Skeleton rows={4} />;
  if (!me) return <LoginCard />;
  if (submission.isError)
    return <ErrorState error={submission.error} retry={() => void submission.refetch()} />;

  return (
    <main className="pb-10">
      <AppBar title="点评作业" back={homeworkId ? `/teach/homework/${homeworkId}` : '/teach'} />
      {header()}
      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:px-4">
        {/* 左：录像和标注 */}
        <div>
          {kind === 'CHECKIN' ? (
            <p className="mx-4 rounded-[4px] bg-surface px-4 py-3 text-sm text-muted lg:mx-0">
              打卡作业没有录像，直接写点评、评分。
            </p>
          ) : !ready ? (
            <p className="mx-4 rounded-[4px] bg-surface px-4 py-3 text-sm text-muted lg:mx-0">
              {s?.mediaStatus === 'FAILED'
                ? '录像处理失败，请让学生重交。'
                : s?.mediaStatus === 'EXPIRED'
                  ? '录像已过保存期，已删除。'
                  : '录像还在处理，几分钟后再来点评。'}
            </p>
          ) : media.isPending ? (
            <Skeleton rows={2} />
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
                onLoadedMetadata={() => {
                  const v = ref.current;
                  if (!v) return;
                  keepRate();
                  setDuration(v.duration * 1000);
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
                controls
                preload="metadata"
                className="w-full"
                onTimeUpdate={() => setMs(mediaMs(ref.current?.currentTime ?? 0))}
                onRateChange={syncRate}
                onLoadedMetadata={() => {
                  keepRate();
                  setDuration((ref.current?.duration ?? 0) * 1000);
                }}
              />
            </div>
          )}

          {ready && duration > 0 && Number.isFinite(duration) && (
            <div className="yard-ticks relative mx-4 mt-3 h-7 lg:mx-0" aria-label="点评位置">
              {anchored.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => seek(r.anchor!.startMs)}
                  aria-label={`跳到 ${clock(r.anchor!.startMs)} 的点评`}
                  className="absolute top-0 grid h-7 w-6 -translate-x-1/2 place-items-center"
                  style={{ left: `${Math.min(100, (r.anchor!.startMs / duration) * 100)}%` }}
                >
                  <span className="block h-5 w-1.5 rounded-full bg-navy" />
                </button>
              ))}
              <span
                aria-hidden="true"
                className="absolute top-0 h-7 w-0.5 bg-teng"
                style={{ left: `${Math.min(100, (ms / duration) * 100)}%` }}
              />
            </div>
          )}

          {ready && startMs === null && (
            <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 lg:mx-0">
              <button type="button" onClick={begin} className="btn btn-flag">
                <MessageSquarePlus aria-hidden="true" className="size-5" />在 {clock(ms)} 这里点评
              </button>
              <SpeedControl rate={rate} onChange={applyRate} />
            </div>
          )}
          {startMs !== null && kind === 'VIDEO' && (
            <div className="mx-4 mt-3 flex flex-wrap items-center gap-2 lg:mx-0">
              <span className="font-num text-sm font-semibold text-navy">{clock(startMs)}</span>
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

        {/* 右：写点评、已有点评、评分 */}
        <div className="px-4 lg:px-0">
          {(startMs !== null || kind === 'CHECKIN' || (kind && !ready)) && (
            <Composer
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
              error={save.isError ? errorText(save.error) : null}
              onSave={() => save.mutate()}
              onCancel={startMs !== null ? reset : undefined}
            />
          )}
          <h2 className="title mt-6 text-[1.0625rem] lg:mt-0">
            已有点评 <span className="font-num text-sm font-normal text-muted">{list.length}</span>
          </h2>
          {list.length ? (
            <div className="-mx-4">
              <ReviewList reviews={list} activeMs={ms} onSeek={ready ? seek : undefined} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">还没有点评。</p>
          )}
          {s && (
            <Verdict
              submissionId={id}
              submission={s}
              flow={
                homeworkId && queue.isSuccess
                  ? {
                      nextId: nextToReview(queue.data.items, s),
                      listHref: `/teach/homework/${homeworkId}`,
                    }
                  : null
              }
            />
          )}
        </div>
      </div>
    </main>
  );
}

type SetState<T> = (value: T) => void;

function Composer(props: {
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
          {props.startMs !== null ? `点评 ${clock(props.startMs)} 这一拍` : '写点评'}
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
                props.setCount(event.target.value.replace(/\D/g, '').slice(0, 3))
              }
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-base font-normal"
            />
          </label>
          <label className="text-sm font-semibold">
            SET（可不填）
            <input
              value={props.setName}
              onChange={(event) => props.setSetName(event.target.value.slice(0, 20))}
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-base font-normal"
            />
          </label>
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
            <AudioRecorder onRecorded={props.setVoice} />
          </div>
        )}
      </div>

      {props.error && <p className="mt-3 text-sm text-zhu">{props.error}</p>}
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
            'h-9 min-w-11 rounded-[3px] px-2 font-num text-sm font-semibold',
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
  submissionId,
  submission,
  flow,
}: {
  submissionId: string;
  submission: {
    status: string;
    version: number;
    grade?: number;
    feedback?: string;
    attempt: number;
  };
  flow: { nextId: string | null; listHref: string } | null;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [leaving, startLeaving] = useTransition();
  const [score, setScore] = useState(submission.grade != null ? String(submission.grade) : '');
  const [feedback, setFeedback] = useState(submission.feedback ?? '');
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState('');
  const refresh = () => {
    for (const key of ['submission', 'submissions', 'homework'])
      void queryClient.invalidateQueries({ queryKey: [key] });
  };
  // 参数只用来区分是哪个按钮发起的，好让那个按钮显示“保存中…”
  const grade = useMutation({
    mutationFn: (_by: 'save' | 'next') =>
      call(() =>
        api.POST('/api/v1/homework-submissions/{id}/grade', {
          params: { path: { id: submissionId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { grade: Number(score), feedback: feedback.trim(), version: submission.version },
        }),
      ),
    onSuccess: refresh,
  });
  const giveBack = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/homework-submissions/{id}/return', {
          params: { path: { id: submissionId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version: submission.version, reason: reason.trim() },
        }),
      ),
    onSuccess: () => {
      setReturning(false);
      refresh();
    },
  });
  const valid =
    score !== '' && Number(score) >= 0 && Number(score) <= 100 && Boolean(feedback.trim());
  if (submission.status === 'RETURNED')
    return (
      <p className="mt-6 rounded-[4px] bg-surface px-4 py-3 text-sm text-muted">
        已退回，等学生重交。
      </p>
    );

  return (
    <div className="card mt-6 px-4 py-4">
      <p className="title text-base">总评</p>
      <div className="mt-3 flex items-end gap-3">
        <label className="w-28 text-sm font-semibold">
          分数（0–100）
          <input
            inputMode="numeric"
            value={score}
            onChange={(event) => setScore(event.target.value.replace(/\D/g, '').slice(0, 3))}
            className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-lg font-normal"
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
      {grade.isError && <p className="mt-2 text-sm text-zhu">{errorText(grade.error)}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {submission.status === 'SUBMITTED' && submission.attempt === 1 && !returning ? (
          <button
            type="button"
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
                    startLeaving(() =>
                      router.replace(
                        flow.nextId
                          ? `/teach/submissions/${flow.nextId}`
                          : `${flow.listHref}?done=1`,
                      ),
                    ),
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
      {returning && (
        <div className="mt-4 border-t border-line pt-4">
          <label className="block text-sm font-semibold">
            退回原因（学生能看到，截止前可以重交一次）
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={2}
              maxLength={500}
              className="mt-1 block w-full resize-none rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
            />
          </label>
          {giveBack.isError && <p className="mt-2 text-sm text-zhu">{errorText(giveBack.error)}</p>}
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
              disabled={!reason.trim() || giveBack.isPending}
              onClick={() => giveBack.mutate()}
              className="btn btn-ghost disabled:opacity-50"
            >
              {giveBack.isPending ? '退回中…' : '退回'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
