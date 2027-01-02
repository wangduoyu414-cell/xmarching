'use client';
import { useState, useEffect, useRef } from 'react';
import { ChevronDown, ClipboardPenLine, Undo2 } from 'lucide-react';
import { LessonAgent } from './LessonAgent';

interface Props {
  contextKey: string;
  subject: string;
  target: string;
  kind: 'CHECKIN' | 'VIDEO' | 'AUDIO';
  current: { title: string; instructions: string };
  apply: (title: string, instructions: string) => void;
}
export function LessonPreparation({ contextKey, subject, target, kind, current, apply }: Props) {
  const [notes, setNotes] = useState('');
  const [manual, setManual] = useState(false);
  const [proposal, propose] = useState<{
    key: string;
    text: string;
    filled: boolean;
    expiresAt: number;
  }>();
  const inputs = JSON.stringify([contextKey, subject, target, kind, notes, manual]);
  const taskKey = JSON.stringify([inputs, current.title, current.instructions]);
  const [invalidated, invalidate] = useState('');
  if (proposal && proposal.key !== (proposal.filled ? inputs : taskKey)) {
    if (!proposal.filled) invalidate('备课内容已修改，上一批建议已失效。请重新生成清单。');
    propose(undefined);
  }
  const suggested = proposal?.text;
  const pending = !!proposal && !proposal.filled;
  const actions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (proposal?.filled) actions.current?.scrollIntoView({ block: 'nearest' });
  }, [proposal]);
  const [previous, remember] = useState<{
    before: Props['current'];
    after: Props['current'];
    preserve?: 'title' | 'instructions';
  }>();
  const [notice, inform] = useState('');
  useEffect(() => {
    if (!proposal || proposal.filled) return;
    const timeout = setTimeout(
      () => {
        propose(undefined);
        invalidate('本批建议已过期，请重新生成清单。');
      },
      Math.max(0, proposal.expiresAt - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [proposal]);
  const [first, ...rest] = (suggested ?? notes).trim().split(/\r?\n/);
  const point = first || subject;
  const title = manual || suggested ? first : [subject, first].filter(Boolean).join(' · ');
  const practice =
    kind === 'CHECKIN'
      ? '完成练习后打卡，记录最需要复练的一处。'
      : kind === 'AUDIO'
        ? '录下完整练习，保持节拍清晰。'
        : '先慢速分解，再连贯练习。录像时保持全身入镜。';
  const instructions =
    manual || suggested
      ? rest.join('\n').trim()
      : [
          target && '练习位置　' + target,
          point && '练习重点　' + point,
          rest.join('\n').trim(),
          practice,
        ]
          .filter(Boolean)
          .join('\n');
  const editedTitle =
    !pending &&
    !!previous &&
    (previous.preserve === 'title' || current.title !== previous.after.title);
  const editedInstructions =
    !pending &&
    !!previous &&
    (previous.preserve === 'instructions' || current.instructions !== previous.after.instructions);
  const next = proposal?.filled
    ? current
    : {
        title: editedTitle ? current.title : title.trim(),
        instructions: editedInstructions ? current.instructions : instructions,
      };
  const valid =
    next.title.length <= 200 &&
    next.instructions.length <= 2000 &&
    next.title.trim() &&
    next.instructions.trim();
  const unchanged = current.title === next.title && current.instructions === next.instructions;
  const kept =
    editedTitle && editedInstructions
      ? '标题和要求'
      : editedTitle
        ? '标题'
        : editedInstructions
          ? '要求'
          : '';
  const occupied = Boolean(current.title.trim() || current.instructions.trim());
  const bothOccupied = !!current.title.trim() && !!current.instructions.trim();
  const preserve =
    (!previous || pending) && occupied && !bothOccupied
      ? current.title.trim()
        ? 'title'
        : 'instructions'
      : undefined;
  function fill(keep?: 'title' | 'instructions') {
    if (proposal) {
      if (proposal.filled) return;
      if (Date.now() >= proposal.expiresAt) {
        propose(undefined);
        invalidate('本批建议已过期，请重新生成清单。');
        return;
      }
      propose({ ...proposal, filled: true, key: inputs });
    }
    const after = {
      title: keep === 'title' ? current.title : next.title,
      instructions: keep === 'instructions' ? current.instructions : next.instructions,
    };
    remember({
      before: current,
      after: {
        title: editedTitle && previous ? previous.after.title : after.title,
        instructions:
          editedInstructions && previous ? previous.after.instructions : after.instructions,
      },
      preserve: keep ?? (pending ? undefined : previous?.preserve),
    });
    invalidate('');
    apply(after.title, after.instructions);
    inform('已填入下方表单，尚未布置给学生。');
  }
  return (
    <details className="card-flat group min-w-0 px-4">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 py-3 font-semibold text-navy [&::-webkit-details-marker]:hidden">
        <ClipboardPenLine className="size-5 shrink-0" aria-hidden="true" />
        <span className="grow">
          <span className="block">备课助手 · 整理练习要求</span>
          <span className="block text-sm font-normal text-muted">
            {pending
              ? '建议待核对 · 尚未回填'
              : previous
                ? editedTitle && editedInstructions
                  ? '两项已手改 · 尚未布置'
                  : editedTitle
                    ? '已填要求，保留标题 · 尚未布置'
                    : editedInstructions
                      ? '已填标题，保留要求 · 尚未布置'
                      : '已填入 · 尚未布置'
                : notes.trim()
                  ? '笔记在本页 · 尚未布置'
                  : '从笔记整理或使用已有稿件'}
          </span>
        </span>
        <ChevronDown
          className="size-4 shrink-0 group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-150"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-3 border-t border-line py-4 text-sm">
        <p className="text-muted">只填标题和要求，名单、时间、配图和录制设置保持不变。</p>
        <label className="flex min-h-10 items-center gap-2">
          <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />
          直接使用已写好的备课稿
        </label>
        <textarea
          aria-label="备课笔记"
          placeholder={
            manual ? '第一行写标题，其余各行写作业要求' : '第一行写练习重点，其余各行补充提示'
          }
          value={notes}
          maxLength={2201}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          className="block w-full resize-y rounded-[3px] bg-surface px-3 py-2 text-base"
        />
        {invalidated && (
          <p className="text-zhu" role="alert">
            {invalidated}
          </p>
        )}
        {process.env.NEXT_PUBLIC_AGENT_WORKSPACE === 'true' &&
          (suggested ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong role="status">
                {proposal?.filled ? '已回填，原笔记保留' : 'Agent 建议已载入，原笔记保留'}
              </strong>
              <button type="button" className="btn btn-ghost" onClick={() => propose(undefined)}>
                {proposal?.filled ? '返回笔记或新建清单' : '放弃建议'}
              </button>
            </div>
          ) : (
            <LessonAgent
              key={taskKey}
              current={current}
              subject={subject}
              target={target}
              kind={kind}
              notes={notes}
              onStart={() => invalidate('')}
              load={(text, expiresAt) => {
                inform('');
                propose({ key: taskKey, text, expiresAt, filled: false });
              }}
            />
          ))}
        <div className="space-y-2 break-words border-l-2 border-teng bg-surface px-3 py-2">
          <p className="text-xs font-semibold text-muted">
            {proposal?.filled
              ? '表单当前内容'
              : suggested
                ? 'Agent 建议 · 回填后预览'
                : manual
                  ? '回填后预览'
                  : '笔记与练习模板预览'}
          </p>
          <p>
            <span className="mr-2 text-xs text-muted">{editedTitle ? '保留标题' : '标题'}</span>
            <b>{next.title || '待填写标题'}</b>
          </p>
          {manual || suggested || editedInstructions ? (
            <p className="whitespace-pre-wrap">
              <span className="mr-2 text-xs text-muted">
                {editedInstructions ? '保留要求' : '要求'}
              </span>
              {next.instructions || '待填写要求'}
            </p>
          ) : (
            <>
              <p className="whitespace-pre-wrap">
                {instructions.slice(0, -practice.length).trim()}
              </p>
              <p className="text-muted">
                <span className="mr-2">模板补充</span>
                {practice}
              </p>
            </>
          )}
        </div>
        {(next.title.length > 200 || next.instructions.length > 2000) && (
          <p className="text-zhu">标题最多 200 字，要求最多 2000 字。请缩短后再回填。</p>
        )}
        {(!previous || pending) && occupied && (
          <p className="text-muted">
            {pending ? '可只填一项，另一项保留原稿。' : '表单已有内容。'}
            填入两项会替换原内容，可撤销本次填入。
          </p>
        )}
        {!valid && manual && !editedInstructions && !next.instructions.trim() && (
          <p className="text-muted">请在第二行起填写练习要求。</p>
        )}
        {kept ? (
          <p role="status" className="text-navy">
            {previous?.preserve ? '已保留原有' : '已保留你在表单中改过的'}
            {kept}。
            {editedTitle && editedInstructions
              ? '两项都已手改。需要再次替换时，先确认采用当前稿。'
              : editedTitle
                ? '回填和撤销只影响练习要求。'
                : '回填和撤销只影响标题。'}
          </p>
        ) : notice ? (
          <p role="status" className="text-navy">
            {notice}
          </p>
        ) : null}
        <div ref={actions} className="flex scroll-mb-20 flex-wrap gap-2">
          {!proposal?.filled && (preserve === 'instructions' || (pending && bothOccupied)) && (
            <button
              type="button"
              className={bothOccupied ? 'btn btn-ghost' : 'btn btn-navy'}
              disabled={!valid || current.title === next.title}
              onClick={() => fill('instructions')}
            >
              只填标题
            </button>
          )}
          {!proposal?.filled && (preserve === 'title' || (pending && bothOccupied)) && (
            <button
              type="button"
              className={bothOccupied ? 'btn btn-ghost' : 'btn btn-navy'}
              disabled={!valid || current.instructions === next.instructions}
              onClick={() => fill('title')}
            >
              只填练习要求
            </button>
          )}
          {!proposal?.filled && !(editedTitle && editedInstructions) && (
            <button
              type="button"
              className={preserve ? 'btn btn-ghost' : 'btn btn-navy'}
              disabled={!valid || unchanged}
              onClick={() => fill()}
            >
              {editedTitle ? '只填练习要求' : editedInstructions ? '只填标题' : '填入标题和要求'}
            </button>
          )}
          {editedTitle && editedInstructions && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                propose(undefined);
                remember(undefined);
                invalidate('');
                inform('已采用当前稿，下一次回填可替换标题和要求。');
              }}
            >
              采用当前稿
            </button>
          )}
          {previous && !pending && !(editedTitle && editedInstructions) && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                apply(
                  editedTitle ? current.title : previous.before.title,
                  editedInstructions ? current.instructions : previous.before.instructions,
                );
                inform(
                  kept
                    ? '已撤销回填，保留' + (previous.preserve ? '原有' : '手改的') + kept + '。'
                    : '已撤销回填，原内容已恢复。',
                );
                propose(undefined);
                remember(undefined);
                invalidate('');
              }}
            >
              <Undo2 aria-hidden="true" className="size-4" />
              撤销回填
            </button>
          )}
        </div>
      </div>
    </details>
  );
}
