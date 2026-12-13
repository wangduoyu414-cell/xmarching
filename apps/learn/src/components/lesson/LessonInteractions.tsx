'use client';

import {
  activeTextCueAt,
  nextQuizCue,
  type TimelineQuizCue,
  type TimelineV1,
} from '@xmarching/timeline';
import { clsx } from 'clsx';
import { Check, ChevronDown, Lightbulb, ListChecks, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { answerPosition, checkedAnswers, cueClock } from '@/lib/lesson-cues';

export type LessonInteractions = Pick<TimelineV1, 'textCues' | 'quizCues'>;
export type ReportLesson = (positionSec: number, answers?: number[]) => void;
const empty: LessonInteractions = { textCues: [], quizCues: [] };

function timestamp(ms: number) {
  const sec = Math.floor(ms / 1000);
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}

export function useLessonInteractions(
  cues: LessonInteractions = empty,
  positionMs: number,
  durationMs: number,
  onProgress: ReportLesson,
  quizOnly = false,
) {
  const { textCues, quizCues } = cues;
  const [checked, setChecked] = useState<Record<string, number>>({});
  // Keep a correct answer on screen for its explanation, even if another question shares the time.
  const [feedback, setFeedback] = useState<TimelineQuizCue>();
  const { answers, solved } = useMemo(() => checkedAnswers(quizCues, checked), [quizCues, checked]);
  const due = nextQuizCue(quizCues, quizOnly ? Infinity : cueClock(positionMs, durationMs), solved);
  const active = feedback ?? due;
  const report = useCallback((sec: number) => onProgress(sec, answers), [onProgress, answers]);
  const markers = useMemo(
    () => [...textCues, ...quizCues].sort((a, b) => a.atMs - b.atMs),
    [textCues, quizCues],
  );
  function submit(q: TimelineQuizCue, picked: number) {
    const updated = { ...checked, [q.id]: picked };
    setChecked(updated);
    if (picked === q.correctIndex) setFeedback(q);
    const result = checkedAnswers(quizCues, updated);
    onProgress(
      answerPosition(positionMs, durationMs, quizOnly, result.solved.size === quizCues.length),
      result.answers,
    );
  }
  function clearFeedback() {
    setFeedback(undefined);
  }
  function retry(q: TimelineQuizCue) {
    clearFeedback();
    setChecked((previous) => ({ ...previous, [q.id]: -1 }));
  }
  return {
    markers,
    durationMs,
    positionMs,
    quizOnly,
    quizCues,
    textCues,
    solved,
    due,
    active,
    report,
    submit,
    clearFeedback,
    retry,
    checked: active ? checked[active.id] : undefined,
  };
}

type Practice = ReturnType<typeof useLessonInteractions>;

export function CueMarkers({ practice }: { practice: Practice }) {
  if (!practice.durationMs) return null;
  return practice.markers.map((cue) => (
    <span
      key={cue.id}
      className={clsx(
        'absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 ring-1 ring-navy-deep',
        'question' in cue ? 'rotate-45 bg-teng' : 'rounded-full bg-white',
      )}
      style={{ left: Math.min(100, (cue.atMs / practice.durationMs) * 100) + '%' }}
    />
  ));
}

export function InteractionPanel({
  practice,
  onSeek,
  onResume,
  labelAt = timestamp,
  disabled = false,
}: {
  practice: Practice;
  onSeek?: (ms: number) => void;
  onResume?: () => void;
  labelAt?: (ms: number) => string;
  disabled?: boolean;
}) {
  const {
    markers,
    textCues,
    quizCues,
    positionMs,
    active,
    checked,
    solved,
    due,
    quizOnly,
    durationMs,
  } = practice;
  const [listOpen, setListOpen] = useState(false);
  if (!markers.length) return null;
  const text = activeTextCueAt(textCues, Math.round(positionMs));
  const finished = positionMs >= durationMs;
  return (
    <section
      className="shrink-0 border-t border-line bg-white text-sm text-ink [overflow-wrap:anywhere]"
      aria-label="随堂练习"
    >
      {quizOnly ? (
        textCues.map((cue) => (
          <p key={cue.id} className="bg-teng-soft px-4 py-2">
            {cue.text}
          </p>
        ))
      ) : (
        <div role="status">
          {text && (
            <p className="flex gap-2 bg-teng-soft px-4 py-2 text-[0.9375rem] leading-relaxed text-navy">
              <Lightbulb className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                {text.label && text.text !== text.label && <strong>{text.label} · </strong>}
                {text.text}
              </span>
            </p>
          )}
        </div>
      )}
      {active && !disabled && (
        <Question
          key={active.id}
          cue={active}
          checked={checked}
          step={quizCues.indexOf(active) + 1}
          total={quizCues.length}
          time={
            quizOnly
              ? undefined
              : (active.atMs + 1000 < positionMs ? '补答 ' : '') + labelAt(active.atMs)
          }
          onCheck={(picked) => practice.submit(active, picked)}
          onReplay={
            onSeek && active.atMs > 0
              ? () => {
                  practice.clearFeedback();
                  onSeek(Math.max(0, active.atMs - 5000));
                  onResume?.();
                }
              : undefined
          }
          action={due ? '下一题' : quizOnly || finished ? '查看结果' : '继续播放'}
          onContinue={() => {
            practice.clearFeedback();
            if (!due && !finished) onResume?.();
          }}
        />
      )}
      <details className="group/cues" onToggle={(event) => setListOpen(event.currentTarget.open)}>
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-2 px-4 text-navy hover:bg-paper [&::-webkit-details-marker]:hidden">
          <ListChecks className="size-4" aria-hidden />
          <span className="font-semibold">
            {quizOnly ? '随堂自测' : '练习点'} · {markers.length}
          </span>
          {quizCues.length > 0 && (
            <span className="text-caption text-muted">
              答对 {solved.size} / {quizCues.length}
            </span>
          )}
          <ChevronDown className="ml-auto size-4 group-open/cues:rotate-180" aria-hidden />
        </summary>
        <ol className="max-h-60 divide-y divide-line overflow-y-auto border-t border-line">
          {listOpen &&
            markers.map((cue) => {
              const quiz = 'question' in cue;
              const done = solved.has(cue.id);
              const content = (
                <>
                  {onSeek && (
                    <span className="shrink-0 font-num font-semibold text-navy tabular-nums">
                      {labelAt(cue.atMs)}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">{quiz ? cue.question : cue.text}</span>
                  {quiz && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-lv-deep">
                      {done && <Check aria-hidden className="size-4" />}
                      {done ? '再练' : !onSeek ? '待答' : '答题'}
                    </span>
                  )}
                </>
              );
              return (
                <li key={cue.id}>
                  <button
                    type="button"
                    disabled={disabled || (!onSeek && !done)}
                    className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left enabled:hover:bg-surface focus-visible:-outline-offset-2"
                    onClick={() => {
                      if (quiz && done) practice.retry(cue);
                      else practice.clearFeedback();
                      onSeek?.(cue.atMs);
                    }}
                  >
                    {content}
                  </button>
                </li>
              );
            })}
        </ol>
      </details>
    </section>
  );
}

function Question({
  cue,
  checked,
  step,
  total,
  time,
  onCheck,
  onContinue,
  action,
  onReplay,
}: {
  cue: TimelineQuizCue;
  checked?: number;
  step: number;
  total: number;
  time?: string;
  onCheck: (picked: number) => void;
  onContinue: () => void;
  action: string;
  onReplay?: () => void;
}) {
  const [picked, setPicked] = useState<number>();
  const section = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = section.current;
    if (element && element.getBoundingClientRect().bottom > window.innerHeight)
      element.scrollIntoView({ block: 'nearest' });
  }, []);
  const correct = checked === cue.correctIndex;
  const choice = picked ?? (checked != null && checked >= 0 ? checked : undefined);
  const reviewed = checked != null && checked >= 0 && checked === choice;
  return (
    <div ref={section} className="border-b border-line px-4 py-3">
      <p className="text-caption font-semibold text-muted">
        {cue.label} · {step}/{total}
        {time && ' · ' + time}
      </p>
      <p role="status" className="mt-1 font-semibold text-navy">
        {cue.question}
      </p>
      <div className="mt-3 grid max-h-60 gap-2 overflow-y-auto @min-[32rem]:grid-cols-2">
        {cue.options.map((option, i) => (
          <button
            key={i}
            type="button"
            disabled={correct}
            aria-pressed={choice === i}
            onClick={() => setPicked(i)}
            className="min-h-11 rounded-btn border border-line px-3 py-2 text-left enabled:hover:border-navy focus-visible:-outline-offset-2 aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white"
          >
            {i < 26 ? String.fromCharCode(65 + i) : i + 1}. {option}
          </button>
        ))}
      </div>
      {reviewed && (
        <p role="status" className="mt-3 text-sm leading-relaxed">
          <strong className={correct ? 'text-lv-deep' : 'text-zhu-text'}>
            {correct ? '回答正确' : '再想想，请重新选择'}
          </strong>
          {cue.explanation && ' · ' + cue.explanation}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {correct ? (
          <button type="button" className="btn btn-flag" onClick={onContinue}>
            {action}
          </button>
        ) : (
          <button
            type="button"
            disabled={choice == null || reviewed}
            onClick={() => {
              if (choice == null) return;
              onCheck(choice);
              setPicked(undefined);
            }}
            className="btn btn-flag disabled:opacity-50"
          >
            核对答案
          </button>
        )}
        {onReplay && (
          <button type="button" className="btn btn-ghost" onClick={onReplay}>
            <RotateCcw className="size-4" aria-hidden />
            回看这一段
          </button>
        )}
      </div>
    </div>
  );
}

/** Legacy cue-only lessons have no beat sheet or stage. */
export function CueLesson({
  cues,
  durationSec,
  onProgress,
}: {
  cues: LessonInteractions;
  durationSec: number;
  onProgress: ReportLesson;
}) {
  const practice = useLessonInteractions(cues, 0, durationSec * 1000, onProgress, true);
  return (
    <div className="@container overflow-hidden bg-white shadow-card lg:rounded-card">
      <p className="bg-navy px-4 py-3 text-sm font-semibold text-white">
        {cues.quizCues.length ? '随堂自测 · 答对全部题目后完成本课' : '跟练提示'}
      </p>
      <InteractionPanel practice={practice} />
      {!cues.quizCues.length && (
        <button type="button" className="btn btn-navy m-4" onClick={() => onProgress(durationSec)}>
          完成练习
        </button>
      )}
    </div>
  );
}
