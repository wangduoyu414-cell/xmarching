'use client';

import { useEffect, useRef, useState } from 'react';
import { activeWorkspace, makeWorkspace, type Workspace } from '@xmarching/community-ui/workspace';
import { WorkExchange } from '@xmarching/community-ui/work-exchange';

type Props = { current: string; version: number; apply: (text: string) => void };
export function FeedbackAgent({ current, version, apply }: Props) {
  const [brief, change] = useState('');
  const [task, start] = useState<{ job: Workspace; before: string }>();
  const [proposal, preview] = useState('');
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (proposal) previewRef.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [proposal]);
  const [expired, expire] = useState(false);
  useEffect(() => {
    if (!task) return;
    const timer = setTimeout(
      () => expire(true),
      Math.max(0, Date.parse(task.job.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [task]);
  function reset() {
    start(undefined);
    preview('');
    expire(false);
  }
  const changed = task && (task.before !== current || version !== task.job.items[0].version);
  return (
    <details className="mt-3 rounded-md border border-line px-3 text-sm">
      <summary className="cursor-pointer py-3 font-semibold text-navy">用本机助手整理评语</summary>
      <div className="space-y-3 pb-3">
        <p className="leading-6 text-muted">
          只发送下方练习要点。请省略姓名和联系方式。学员作业、分数和原评语留在本页。
        </p>
        <textarea
          className="block w-full rounded bg-surface p-3 text-base"
          aria-label="练习要点"
          rows={2}
          value={brief}
          maxLength={600}
          readOnly={!!task}
          onChange={(e) => change(e.target.value)}
          placeholder="例如，第二段转向节拍偏快，建议分段慢练"
        />
        {!task ? (
          <button
            type="button"
            className="min-h-11 rounded bg-navy px-4 text-white disabled:opacity-50"
            disabled={!brief.trim() || /[<>\p{Cc}\p{Cf}]/u.test(brief)}
            onClick={() => {
              const job = makeWorkspace(
                'feedback',
                'zh-CN',
                [
                  {
                    kind: 'text',
                    position: 'feedback-1',
                    label: '根据教师提供的练习要点，组织一条具体评语。不推断成绩。',
                    version,
                    max: 600,
                    text: brief.trim(),
                  },
                ],
                Date.now(),
              );
              start({ job, before: current });
            }}
          >
            生成评语清单
          </button>
        ) : (
          <>
            {expired || changed ? (
              <p role="status">{expired ? '清单已过期。' : '作业或原评语已变化。'}请重新生成。</p>
            ) : proposal ? (
              <div ref={previewRef} role="status" className="scroll-mb-24">
                <p className="font-semibold">建议评语</p>
                <p className="my-2 break-words leading-6">{proposal}</p>
                <button
                  type="button"
                  className="min-h-11 rounded bg-navy px-4 text-white"
                  onClick={() => {
                    if (changed || !activeWorkspace(task.job, Date.now())) return;
                    apply(proposal);
                    reset();
                  }}
                >
                  {current ? '替换总评草稿' : '填入总评草稿'}
                </button>
              </div>
            ) : (
              <WorkExchange
                job={task.job}
                receive={(edits) => {
                  const first = edits[0];
                  if (first.kind === 'text' && activeWorkspace(task.job, Date.now()))
                    preview(first.value);
                }}
              />
            )}
            <button type="button" className="min-h-11 px-3 underline" onClick={reset}>
              结束本批
            </button>
          </>
        )}
      </div>
    </details>
  );
}
