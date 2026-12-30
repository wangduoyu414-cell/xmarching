'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import clsx from 'clsx';
import { type ReactNode, useCallback, useEffect, useRef, useState, useTransition } from 'react';
import type { ResponseData } from '@xmarching/api-types';
import { ErrorState, Skeleton } from '@/components/States';
import { useHomeworkAction } from '@/components/homework/HomeworkConnection';
import { ShapeLayer } from '@/components/review/ShapeLayer';
import { useMediaSource } from '@/components/review/useMediaSource';
import { api, call, idempotencyKey } from '@/lib/client';
import { requireTeachingAccount, teachingError } from '@/lib/teach';
import type { Homework, Submission } from '@/lib/homework';
import { homeworkAction } from '@/lib/homework-recovery';
import { mediaMs } from '@/lib/review-flow';
import {
  positionDecision,
  recheckFields,
  reconcileRecheck,
  type PositionDraft,
  type RecheckDraft,
} from '@/lib/review-recheck';
import { anchorActive } from '@/lib/shapes';
import {
  comparisonPoints,
  emptyTiming,
  followUpLabels,
  inClip,
  outcomeLabels,
  pointText,
  replayPositions,
  seconds,
  timedPoint,
} from '@/lib/review-timing';
import { FollowUpAction, ScoreInput } from './FollowUpAction';
import { PointInput, TimingInputs } from './TimingInputs';
import { useReviewMetadata } from './useReviewMetadata';

type Comparison = ResponseData<'/api/v1/homework-submissions/{id}/comparison', 'get'>;
type Alignment = NonNullable<Comparison['alignment']>;
type Props = {
  actorId: string;
  pair: Comparison;
  positionDraft?: PositionDraft;
  setPositionDraft: (value: PositionDraft | undefined) => void;
  draft?: RecheckDraft;
  setDraft: (value: RecheckDraft | undefined) => void;
  submission: Submission;
  homework: Homework;
  current: HTMLMediaElement | null;
  currentRevision: number;
  currentDuration?: number;
  children: ReactNode;
  notes: (showCurrent: () => void) => ReactNode;
  drafting: boolean;
  flow: { nextId: string | null; listHref: string; resolveNext: () => Promise<void> } | null;
};

/** 首交、重交各自求签名和定位，不能用重交的权限延长首交的可见期。 */
export function useReviewPair(id: string, actorId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['submission-comparison', id, actorId],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}/comparison', {
          params: { path: { id } },
          signal,
          cache: 'no-store',
        }),
      ),
    enabled,
    refetchOnReconnect: false,
    refetchInterval: (query) => {
      const until = query.state.data?.previous?.retainUntil;
      return until ? Math.min(5000, Math.max(1000, Date.parse(until) - Date.now() + 100)) : false;
    },
    gcTime: 0,
  });
}

function pauseAt(player: HTMLMediaElement | null, at?: number) {
  if (!player) return;
  player.pause();
  if (at != null && inClip(at, player.duration * 1000)) player.currentTime = at / 1000;
}

function playAtSpeed(player: HTMLMediaElement | null, speed: number) {
  if (player) player.playbackRate = speed;
}

export function ReviewComparison({
  actorId,
  pair,
  draft,
  setDraft,
  positionDraft,
  setPositionDraft,
  submission,
  homework,
  current,
  currentRevision,
  currentDuration,
  children,
  notes,
  drafting,
  flow,
}: Props) {
  const previous = pair.previousExpired ? undefined : pair.previous;
  const oldId = previous?.id;
  const primary = previous ? pair.primaryComment : undefined;
  const point = primary?.anchor;
  const canAlign = Boolean(previous && homework.kind !== 'CHECKIN');
  const steady = timedPoint(point, pair.originalTiming);
  const priorMedia = useQuery({
    queryKey: ['submission-media', oldId, actorId],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}/media', {
          params: { path: { id: oldId! } },
          signal,
        }),
      ),
    enabled: canAlign && previous?.mediaStatus === 'READY',
    staleTime: 4 * 60000,
  });
  const [prior, setPrior] = useState<HTMLMediaElement | null>(null);
  const metadata = useReviewMetadata();
  const { duration: oldDuration, failed: oldFailed, reset: resetMetadata } = metadata;
  const attach = useCallback(
    (node: HTMLMediaElement | null) => {
      setPrior(node);
      if (!node) resetMetadata();
    },
    [resetMetadata],
  );
  const [oldMs, setOldMs] = useState(0);
  const [aspect, setAspect] = useState(16 / 9);
  const oldReady =
    previous?.mediaStatus === 'READY' &&
    priorMedia.isSuccess &&
    Boolean(priorMedia.data.url || priorMedia.data.hlsUrl);
  useMediaSource(prior, oldReady ? priorMedia.data : undefined);
  const [oldSide, setOldSide] = useState(false);
  const position: PositionDraft =
    oldId && positionDraft?.previousId === oldId
      ? positionDraft
      : {
          previousId: oldId ?? '',
          mode: steady ? 'BEAT' : 'MANUAL',
          timing: emptyTiming,
          sameSection: false,
          originalSeconds: point ? seconds(point.startMs) : '',
          currentSeconds: '',
          skip: false,
        };
  const { mode, timing, sameSection, originalSeconds, currentSeconds, skip } = position;
  const [confirmation, setConfirmation] = useState<string>();
  const changePosition = (patch: Partial<PositionDraft>) => {
    setPositionDraft({ ...position, ...patch });
    setConfirmation(undefined);
  };
  const both =
    canAlign &&
    Boolean(prior && current) &&
    oldReady &&
    !oldFailed &&
    inClip(0, oldDuration) &&
    inClip(0, currentDuration);
  const candidate =
    both && !skip
      ? comparisonPoints({
          mode,
          point,
          originalTiming: pair.originalTiming,
          timing,
          sameSection,
          originalSeconds,
          currentSeconds,
          oldDuration,
          newDuration: currentDuration,
        })
      : null;
  const signature = JSON.stringify([
    oldId,
    previous?.version,
    submission.id,
    submission.version,
    metadata.revision,
    currentRevision,
    oldDuration,
    currentDuration,
    candidate,
  ]);
  const confirmed = Boolean(candidate && signature === confirmation);
  const decision = positionDecision(canAlign ? oldId : undefined, positionDraft, both, confirmed);
  const saved = submission.outcome ? pair.alignment : undefined;
  const points = both ? (submission.outcome ? saved : (candidate ?? undefined)) : undefined;
  const positions = replayPositions(
    points,
    point,
    pair.originalTiming,
    oldDuration,
    currentDuration,
  );
  const first = positions?.originalMs;
  const second = positions?.currentMs;
  const [blocked, setBlocked] = useState(false);
  const loaded = useRef(false);
  useEffect(() => {
    if (loaded.current || !both || !prior || !current) return;
    loaded.current = true;
    if (prior.paused) pauseAt(prior, saved ? first : point?.startMs);
    if (saved && current.paused) pauseAt(current, second);
  }, [both, prior, current, saved, point, first, second]);

  const locate = () => {
    if (!positions || !prior || !current) return;
    pauseAt(prior, first);
    pauseAt(current, second);
    if (!saved) {
      setPositionDraft(position);
      setConfirmation(signature);
    }
  };
  const switchSide = (old: boolean) => {
    pauseAt(prior, confirmed || saved ? first : undefined);
    pauseAt(current, confirmed || saved ? second : undefined);
    setOldSide(old);
  };
  const replay = (old: boolean) => {
    if (!positions || !prior || !current || drafting || !(saved || confirmed)) return;
    const player = old ? prior : current;
    const at = old ? positions.originalMs : positions.currentMs;
    if (!inClip(at, player.duration * 1000) || at >= player.duration * 1000) return;
    switchSide(old);
    playAtSpeed(player, current.playbackRate);
    setBlocked(false);
    void player.play().catch(() => setBlocked(true));
    requestAnimationFrame(() => player.scrollIntoView({ block: 'center' }));
  };
  const oldProps = {
    controls: true,
    preload: 'metadata',
    ...metadata.events,
    onLoadedMetadata: () => {
      if (!prior) return;
      metadata.loaded(prior);
      if (prior instanceof HTMLVideoElement && prior.videoHeight)
        setAspect(prior.videoWidth / prior.videoHeight);
    },
    onSeeked: () => setOldMs(mediaMs(prior?.currentTime ?? 0)),
    onTimeUpdate: () => setOldMs(mediaMs(prior?.currentTime ?? 0)),
  };
  const previousPanel = canAlign && (
    <div className={clsx('min-w-0', !oldSide && 'hidden lg:block')}>
      <p className="mb-2 hidden text-sm font-semibold text-muted lg:block">首交</p>
      {previous?.mediaStatus !== 'READY' ? (
        <p className="mx-4 text-sm text-muted lg:mx-0">首交素材暂时无法播放。</p>
      ) : priorMedia.isError ? (
        <ErrorState error={priorMedia.error} retry={() => void priorMedia.refetch()} />
      ) : priorMedia.isPending ? (
        <Skeleton rows={1} />
      ) : !oldReady ? (
        <p className="mx-4 text-sm text-muted lg:mx-0">首交素材不可用。</p>
      ) : homework.kind === 'VIDEO' ? (
        <div className="relative w-full bg-navy-deep" style={{ aspectRatio: aspect }}>
          <video
            key={metadata.playerKey}
            ref={attach}
            playsInline
            {...oldProps}
            aria-label="首交录像"
            className="absolute inset-0 size-full"
          />
          {point && anchorActive(point, oldMs) && (
            <ShapeLayer shapes={point.shapes ?? []} aspect={aspect} />
          )}
        </div>
      ) : (
        <div className="px-4 lg:px-0">
          <audio
            key={metadata.playerKey}
            ref={attach}
            {...oldProps}
            aria-label="首交录音"
            className="w-full"
          />
        </div>
      )}
      {oldFailed || oldDuration === 0 ? (
        <button
          type="button"
          className="mx-4 min-h-11 text-sm font-semibold text-navy underline lg:mx-0"
          disabled={priorMedia.isFetching}
          onClick={async () => {
            const next = await priorMedia.refetch();
            if (next.isSuccess) metadata.reload();
          }}
        >
          首交无法播放，重新获取
        </button>
      ) : (
        <div className="mx-4 mt-2 flex flex-wrap items-center gap-3 text-sm text-muted lg:mx-0">
          <span className="font-num">{seconds(oldMs)} 秒</span>
          {point && inClip(point.startMs, oldDuration) && (
            <button
              type="button"
              onClick={() => pauseAt(prior, point.startMs)}
              className="h-10 font-semibold text-navy underline"
            >
              回到主点评
            </button>
          )}
          <button
            type="button"
            className="h-10 font-semibold text-navy underline"
            onClick={() => {
              playAtSpeed(prior, 0.5);
            }}
          >
            半速
          </button>
          <button
            type="button"
            className="h-10 font-semibold text-navy underline"
            onClick={() => {
              playAtSpeed(prior, 1);
            }}
          >
            原速
          </button>
        </div>
      )}
    </div>
  );

  const manual = mode === 'MANUAL';
  const locked = Boolean(submission.outcome);
  const modeButton = (active: boolean) =>
    clsx(
      'min-h-11 rounded-[3px] px-3 text-sm font-semibold disabled:opacity-50',
      active ? 'bg-navy text-white' : 'bg-surface text-navy',
    );
  return (
    <div className="mt-4 space-y-4 lg:px-4">
      <section className="card-flat mx-4 break-words px-4 py-3 lg:mx-0">
        <h2 className="title text-base">上次先改{point && ' · ' + pointText(point)}</h2>
        {primary?.body && <p className="mt-1 whitespace-pre-line text-sm">{primary.body}</p>}
        {primary?.audioUrl && (
          <audio controls src={primary.audioUrl} preload="none" className="mt-2 h-10 w-full" />
        )}
        {pair.returnReason && pair.returnReason !== primary?.body && (
          <p className="mt-1 whitespace-pre-line text-sm">退回说明 · {pair.returnReason}</p>
        )}
        {submission.lessonPassedAt && (
          <p className="mt-2 text-sm text-muted">
            {previous?.lessonPassedAt &&
              '首交完成于 ' +
                new Date(previous.lessonPassedAt).toLocaleString('zh-CN', {
                  timeZone: 'Asia/Shanghai',
                }) +
                ' · '}
            重交完成于{' '}
            {new Date(submission.lessonPassedAt).toLocaleString('zh-CN', {
              timeZone: 'Asia/Shanghai',
            })}
            （北京时间）
          </p>
        )}
        {pair.previousExpired ? (
          <p className="mt-1 text-sm text-muted">
            首交原件已不可用，无法直接比较。可核对本次重交，必要时当面确认。
          </p>
        ) : (
          !primary && (
            <p className="mt-1 text-sm text-muted">
              没有可用的主点评。{canAlign && '请手动选两版的同一个动作。'}
            </p>
          )
        )}
        {steady && pair.originalTiming && (
          <p className="mt-1 text-sm text-muted">
            首交第 1 拍在 {seconds(pair.originalTiming.firstBeatMs)} 秒 · {pair.originalTiming.bpm}{' '}
            BPM
          </p>
        )}
      </section>
      {canAlign && (
        <div
          className="mx-4 grid grid-cols-2 gap-2 lg:hidden"
          role="group"
          aria-label="切换提交版本"
        >
          {(['首交', '重交'] as const).map((label, i) => (
            <button
              key={label}
              type="button"
              onClick={() => switchSide(i === 0)}
              disabled={drafting && i === 0}
              aria-pressed={oldSide === (i === 0)}
              className={modeButton(oldSide === (i === 0))}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className={clsx('grid grid-cols-1 gap-4', canAlign && 'lg:grid-cols-2')}>
        {previousPanel}
        <div className={clsx('min-w-0', canAlign && oldSide && 'hidden lg:block')}>
          {canAlign && <p className="mb-2 hidden text-sm font-semibold text-navy lg:block">重交</p>}
          {children}
        </div>
      </div>
      {canAlign && (
        <section className="card-flat mx-4 px-4 py-4 lg:mx-0">
          {!locked && (
            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label="两版定位方式"
            >
              {steady && (
                <button
                  type="button"
                  className={modeButton(!skip && !manual)}
                  aria-pressed={!skip && !manual}
                  onClick={() => {
                    changePosition({ mode: 'BEAT', skip: false });
                  }}
                >
                  按拍定位
                </button>
              )}
              <button
                type="button"
                className={modeButton(!skip && manual)}
                aria-pressed={!skip && manual}
                onClick={() => {
                  changePosition({ mode: 'MANUAL', skip: false });
                }}
              >
                手动定位
              </button>
              <button
                type="button"
                className={modeButton(skip)}
                aria-pressed={skip}
                onClick={() => {
                  changePosition({ skip: true });
                }}
              >
                不记录位置
              </button>
            </div>
          )}
          {!locked &&
            !skip &&
            (manual ? (
              <>
                <p className="mt-3 text-sm text-muted">
                  变速、删节或起拍不清时，分别暂停在同一动作。首交的标注只留在首交画面。
                </p>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <PointInput
                    label="首交位置"
                    player={() => prior}
                    value={originalSeconds}
                    disabled={!inClip(0, oldDuration)}
                    onChange={(value) => {
                      changePosition({ originalSeconds: value });
                    }}
                  />
                  <PointInput
                    label="重交位置"
                    player={() => current}
                    value={currentSeconds}
                    disabled={!inClip(0, currentDuration)}
                    onChange={(value) => {
                      changePosition({ currentSeconds: value });
                    }}
                  />
                </div>
              </>
            ) : (
              <>
                <label className="mt-3 flex items-start gap-2 break-words text-sm">
                  <input
                    type="checkbox"
                    checked={sameSection}
                    className="mt-0.5 size-5 shrink-0"
                    onChange={(event) => {
                      changePosition({ sameSection: event.target.checked });
                    }}
                  />
                  <span>
                    确认两次都是「{point?.set}」的第 {point?.count} 拍，段落完整且各自匀速。
                  </span>
                </label>
                <TimingInputs
                  value={timing}
                  version="重交"
                  player={() => current}
                  disabled={!inClip(0, currentDuration)}
                  onChange={(value) => {
                    changePosition({ timing: value });
                  }}
                />
                <p className="mt-2 text-sm text-muted">
                  填重交的实际速度（20–300 BPM）。落点改善与整段达速需分开判断。
                </p>
              </>
            ))}
          {points && first != null && second != null ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-navy">
                {points.mode === 'BEAT' ? '按拍' : '手动'} · 首交 {seconds(first)} 秒 → 重交{' '}
                {seconds(second)} 秒
                {points.mode === 'BEAT' &&
                  points.bpm != null &&
                  points.firstBeatMs != null &&
                  '（第 1 拍在 ' + seconds(points.firstBeatMs) + ' 秒 · ' + points.bpm + ' BPM）'}
              </p>
              <button
                type="button"
                disabled={drafting}
                className="btn btn-ghost disabled:opacity-50"
                onClick={locate}
              >
                {locked || confirmed ? '回到两版位置' : '定位并确认两版'}
              </button>
              {(locked || confirmed) && (
                <div role="group" aria-label="同速比对" className="w-full">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={drafting || first >= (oldDuration ?? 0)}
                      className={modeButton(false)}
                      onClick={() => replay(true)}
                    >
                      重放首交
                    </button>
                    <button
                      type="button"
                      disabled={drafting || second >= (currentDuration ?? 0)}
                      className={modeButton(false)}
                      onClick={() => replay(false)}
                    >
                      重放重交
                    </button>
                  </div>
                  <p className="mt-2 text-sm text-muted" role="status">
                    {blocked
                      ? '已定位，请点播放器上的播放键。'
                      : '分别从两处定位重放，沿用重交播放器的倍速。'}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">
              {locked
                ? saved
                  ? '载入素材后可回看已存位置。'
                  : '本次没有记录对照位置。'
                : skip
                  ? '本次只记录复核结论。'
                  : !both
                    ? '两段素材都能播放且有明确时长后，才可记录位置。'
                    : '请核对输入，两处位置都应在各自的素材时长内。'}
            </p>
          )}
        </section>
      )}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {notes(() => {
          prior?.pause();
          setOldSide(false);
        })}
        <Recheck
          actorId={actorId}
          submission={submission}
          draft={draft}
          setDraft={setDraft}
          flow={flow}
          drafting={drafting}
          alignment={decision === 'confirmed' && candidate ? candidate : undefined}
          needsDecision={decision === 'confirm'}
        />
      </div>
    </div>
  );
}

function Recheck({
  actorId,
  submission,
  draft,
  setDraft,
  flow,
  alignment,
  drafting,
  needsDecision,
}: Pick<Props, 'submission' | 'flow' | 'drafting' | 'actorId' | 'draft' | 'setDraft'> & {
  alignment?: Alignment;
  needsDecision: boolean;
}) {
  const queryClient = useQueryClient();
  const [leaving, startLeaving] = useTransition();
  const fields = draft ?? recheckFields(submission);
  const { outcome, feedback, score, base } = fields;
  const changed = base.version !== submission.version;
  const scoreAllowed = outcome && outcome !== 'UNDETERMINED';
  const lifetime = useHomeworkAction(!needsDecision && !changed && !submission.outcome);
  const recheck = useMutation({
    ...homeworkAction,
    mutationFn: async (_action: 'stay' | 'next') => {
      if (changed || submission.outcome || !outcome || needsDecision)
        throw new Error('复核资料已更新');
      const signal = lifetime.signal();
      await requireTeachingAccount(actorId);
      signal.throwIfAborted();
      const key = idempotencyKey();
      return call(() =>
        api.POST('/api/v1/homework-submissions/{id}/recheck', {
          signal,
          params: { path: { id: submission.id }, header: { 'Idempotency-Key': key } },
          body: {
            version: base.version,
            outcome,
            feedback: feedback.trim(),
            ...(scoreAllowed && score ? { grade: Number(score) } : {}),
            ...(alignment ? { alignment } : {}),
          },
        }),
      );
    },
    onError: async (error) => {
      if (error instanceof ApiError && [401, 403, 404, 409, 410].includes(error.status))
        await Promise.all(
          ['submission', 'submission-comparison'].map((key) =>
            queryClient.invalidateQueries({ queryKey: [key, submission.id, actorId] }),
          ),
        );
    },
    onSuccess: (record, action) => {
      if (!lifetime.active()) return;
      setDraft(undefined);
      queryClient.setQueryData(['submission', submission.id, actorId], {
        ...submission,
        ...record,
        grade: record.grade,
      });
      for (const key of [
        'submission',
        'submissions',
        'submission-comparison',
        'homework',
        'my-homework',
      ])
        void queryClient.invalidateQueries({ queryKey: [key] });
      if (action === 'next' && flow) startLeaving(flow.resolveNext);
    },
  });
  const edit = (patch: Partial<RecheckDraft>) => {
    recheck.reset();
    setDraft({ ...fields, ...patch });
  };
  const disabled =
    changed ||
    !outcome ||
    !feedback.trim() ||
    (scoreAllowed && Number(score) > 100) ||
    drafting ||
    recheck.isPending ||
    leaving ||
    needsDecision;
  return (
    <section className="card mx-4 h-fit min-w-0 break-words px-4 py-4 lg:mx-0">
      <h2 className="title text-base">重交复核</h2>
      <p className="mt-1 text-sm text-muted">已用完重交机会。复核不会再退回给学生。</p>
      {submission.outcome ? (
        <>
          <p className="mt-3 font-semibold text-navy">
            {outcomeLabels[submission.outcome]}
            {submission.followUp && ' · ' + followUpLabels[submission.followUp]}
            {submission.grade != null && ' · ' + submission.grade + ' 分'}
          </p>
          {submission.feedback && (
            <p className="mt-2 whitespace-pre-line text-sm">{submission.feedback}</p>
          )}
          {draft && changed && (
            <details className="mt-3 text-sm text-muted">
              <summary className="xm-disclosure cursor-pointer font-semibold text-navy">
                已完成复核，查看本页未交草稿
              </summary>
              <p className="mt-2 whitespace-pre-wrap">
                {outcome && outcomeLabels[outcome]} {score && scoreAllowed && score + ' 分'}{' '}
                {feedback}
              </p>
            </details>
          )}
          <FollowUpAction submission={submission} actorId={actorId} />
          {flow && (
            <button
              type="button"
              className="btn btn-ghost mt-3"
              disabled={drafting || leaving}
              onClick={() => startLeaving(flow.resolveNext)}
            >
              {flow.nextId ? '批下一份' : '回到列表'}
            </button>
          )}
        </>
      ) : (
        <>
          {changed && (
            <div className="mt-3 border-l-4 border-teng bg-teng-soft px-3 py-3 text-sm">
              <p role="alert" className="font-semibold text-navy">
                提交已更新，请核对最新结果和下方草稿。
              </p>
              <p className="mt-2 whitespace-pre-wrap">
                {submission.grade != null && submission.grade + ' 分 · '}
                {submission.feedback || '暂无总评'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    recheck.reset();
                    setDraft(undefined);
                  }}
                >
                  采用最新结果
                </button>
                <button
                  type="button"
                  className="btn btn-navy"
                  onClick={() => {
                    recheck.reset();
                    setDraft(reconcileRecheck(submission, fields));
                  }}
                >
                  保留我的修改
                </button>
              </div>
            </div>
          )}
          <fieldset disabled={changed || recheck.isPending || leaving} className="min-w-0">
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="复核结论">
              {(['IMPROVED', 'NEEDS_PRACTICE', 'UNDETERMINED'] as const).map((item) => (
                <button
                  type="button"
                  key={item}
                  aria-pressed={outcome === item}
                  onClick={() => edit({ outcome: item })}
                  className={clsx(
                    'min-h-11 rounded-[3px] px-3 text-sm font-semibold',
                    outcome === item ? 'bg-navy text-white' : 'bg-surface text-navy',
                  )}
                >
                  {outcomeLabels[item]}
                </button>
              ))}
            </div>
            {outcome && (
              <p className="mt-2 text-sm text-muted">
                {outcome === 'IMPROVED'
                  ? '记录本次改善。'
                  : outcome === 'NEEDS_PRACTICE'
                    ? '保存后加入待分排清单。'
                    : '保存后加入当面核对清单，现场确认后再评分。'}
              </p>
            )}
            {scoreAllowed && <ScoreInput score={score} onChange={(score) => edit({ score })} />}
            <label className="mt-3 block text-sm font-semibold">
              复核反馈（学生可见）
              <textarea
                maxLength={2000}
                rows={3}
                value={feedback}
                onChange={(event) => edit({ feedback: event.target.value })}
                placeholder="这次有什么变化，下一步练什么"
                className="mt-1 block w-full resize-y rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
              />
            </label>
          </fieldset>
          {drafting && <p className="mt-2 text-sm text-muted">先保存或取消正在写的点评。</p>}
          {needsDecision && (
            <p className="mt-2 text-sm text-muted">请先确认两版位置，或选择“不记录位置”。</p>
          )}
          {recheck.isError && !changed && (
            <p role="alert" className="mt-2 text-sm text-zhu-text">
              {teachingError(recheck.error)}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {flow && (
              <button
                type="button"
                disabled={disabled}
                className="btn btn-ghost disabled:opacity-50"
                onClick={() => recheck.mutate('next')}
              >
                {flow.nextId ? '保存并批下一份' : '保存并回到列表'}
              </button>
            )}
            <button
              type="button"
              disabled={disabled}
              className="btn btn-flag disabled:opacity-50"
              onClick={() => recheck.mutate('stay')}
            >
              {recheck.isPending ? '保存中…' : '保存复核'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
