'use client';
import { useEffect, useState } from 'react';
import { WorkExchange } from '@xmarching/community-ui/work-exchange';
import { activeWorkspace, makeWorkspace, type Workspace } from '@xmarching/community-ui/workspace';

type Props = {
  subject: string;
  target: string;
  kind: 'CHECKIN' | 'VIDEO' | 'AUDIO';
  notes: string;
  current: { title: string; instructions: string };
  onStart: () => void;
  load: (text: string, expiresAt: number) => void;
};
export function LessonAgent({ subject, target, kind, notes, current, onStart, load }: Props) {
  const [job, start] = useState<Workspace>();
  const [expired, expire] = useState(false);
  useEffect(() => {
    if (!job) return;
    const timer = setTimeout(
      () => {
        expire(true);
        start(undefined);
      },
      Math.max(0, Date.parse(job.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [job]);
  return (
    <div className="rounded-md border border-line p-3">
      <strong>交给本机 Agent 备课</strong>
      <p className="mt-1 text-muted">
        清单含课时标题、练习位置、作业类型、当前标题、要求和笔记。请先移除个人信息。名单和附件留在站内。
      </p>
      {expired && (
        <p className="text-zhu" role="alert">
          本批已过期，请重新生成。
        </p>
      )}
      {!job ? (
        <button
          type="button"
          className="btn btn-ghost mt-2"
          onClick={() => {
            expire(false);
            onStart();
            start(
              makeWorkspace(
                'lesson',
                'zh-CN',
                [
                  {
                    position: 'homework',
                    label: '练习要求',
                    kind: 'lesson',
                    version: 0,
                    subject,
                    target,
                    mode: kind,
                    notes,
                    ...current,
                  },
                ],
                Date.now(),
              ),
            );
          }}
        >
          生成备课清单
        </button>
      ) : (
        <>
          <p className="mt-2">
            批次 {job.batch.slice(0, 8)} · 有效至 {new Date(job.expiresAt).toLocaleTimeString()}
            。更换对象、修改笔记或正文后请重新生成。
          </p>
          <p>用 xmarching-workspace 整理。载入后先预览，核对后再填入作业。</p>
          <WorkExchange
            job={job}
            receive={(edits) => {
              const edit = edits[0];
              if (edit?.kind !== 'lesson') return;
              if (!activeWorkspace(job, Date.now())) {
                expire(true);
                start(undefined);
                return;
              }
              load(edit.value.title + '\n' + edit.value.instructions, Date.parse(job.expiresAt));
              start(undefined);
            }}
          />
          <button type="button" className="btn btn-ghost" onClick={() => start(undefined)}>
            结束本批备课
          </button>
        </>
      )}
    </div>
  );
}
