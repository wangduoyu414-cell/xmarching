'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { FileQuestion, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { EvidencePicker, type Uploaded } from '@/components/records/Evidence';
import { ErrorState, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import type { MyEvent } from '@/lib/events';
import { useMe } from '@/lib/session';

const INQUIRY_STATUS: Record<string, { label: string; cls: string }> = {
  SUBMITTED: { label: '已提交，待受理', cls: 'text-teng-text' },
  ACCEPTED: { label: '已受理，核查中', cls: 'text-navy' },
  ANSWERED: { label: '已答复', cls: 'text-lv-deep' },
  CLOSED: { label: '已结案', cls: 'text-muted' },
  REJECTED: { label: '未受理', cls: 'text-zhu' },
};

const DATE_FMT = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Shanghai',
});

/**
 * 成绩问询（WP3.6 / FR-57）：
 * 已认证领队针对已确认报名的赛事提交私密成绩问询，并查看组委会私密答复。
 * 私密原问询与个别答复不会公开，只有整季结束经人工审核后才公开匿名汇总。
 */
export function InquiriesPanel({ events }: { events: MyEvent[] }) {
  const { me } = useMe();
  const queryClient = useQueryClient();
  const [openForm, setOpenForm] = useState(false);
  const confirmedEvents = events.filter((e) => e.registration.status === 'CONFIRMED');
  const [selectedKey, setSelectedKey] = useState(() =>
    confirmedEvents[0] ? `${confirmedEvents[0].id}:${confirmedEvents[0].team.id}` : '',
  );
  const [item, setItem] = useState('');
  const [question, setQuestion] = useState('');
  const [files, setFiles] = useState<Uploaded[]>([]);
  const submitKey = useRef(idempotencyKey());

  const inquiries = useQuery({
    queryKey: ['my-inquiries'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/inquiries', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });

  const activeEvent =
    confirmedEvents.find((e) => `${e.id}:${e.team.id}` === selectedKey) ?? confirmedEvents[0];

  const submit = useMutation({
    mutationFn: () => {
      if (!activeEvent) throw new Error('请选择一场已确认报名的赛事');
      return call(() =>
        api.POST('/api/v1/events/{id}/inquiries', {
          params: {
            path: { id: activeEvent.id },
            header: { 'Idempotency-Key': submitKey.current },
          },
          body: {
            teamId: activeEvent.team.id,
            registrationId: activeEvent.registration.id,
            item: item.trim(),
            question: question.trim(),
            evidenceFileIds: files.map((f) => f.id),
          },
        }),
      );
    },
    onSuccess: () => {
      setItem('');
      setQuestion('');
      setFiles([]);
      submitKey.current = idempotencyKey();
      setOpenForm(false);
      void queryClient.invalidateQueries({ queryKey: ['my-inquiries'] });
    },
  });

  const rows = inquiries.data?.items ?? [];

  return (
    <section className="px-4 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="title flex items-center gap-1.5 text-[1.0625rem]">
            <FileQuestion aria-hidden="true" className="size-4 text-navy" />
            成绩问询（认证领队）
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            原问询仅本团符合条件的认证领队和获授权的组委会人员可见。提交后可在这里查看答复期限和回复。
          </p>
        </div>
        {confirmedEvents.length > 0 && (
          <button
            type="button"
            onClick={() => setOpenForm((v) => !v)}
            className="btn btn-ghost btn-sm"
          >
            <Plus aria-hidden="true" className="size-4" />
            {openForm ? '收起表单' : '发起成绩问询'}
          </button>
        )}
      </div>

      {openForm && activeEvent && (
        <div className="card mt-3 space-y-3 p-4 text-sm">
          <label className="block font-semibold">
            对应赛事与乐团
            <select
              value={`${activeEvent.id}:${activeEvent.team.id}`}
              onChange={(e) => setSelectedKey(e.target.value)}
              className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-2 font-normal"
            >
              {confirmedEvents.map((e) => (
                <option key={`${e.id}:${e.team.id}`} value={`${e.id}:${e.team.id}`}>
                  {e.name} · {e.team.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-semibold">
            问询分项 / 事项
            <input
              value={item}
              onChange={(e) => setItem(e.target.value)}
              maxLength={100}
              placeholder="例如：行进视觉分项扣分核对 / 计时确认"
              className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-3 font-normal"
            />
          </label>
          <label className="block font-semibold">
            具体说明
            <textarea
              rows={4}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={2000}
              placeholder="请写明事实依据、时间点或规则条款，便于裁判长与组委会核实。"
              className="mt-1 block w-full rounded-[3px] border border-line bg-surface px-3 py-2 font-normal"
            />
          </label>
          <EvidencePicker
            files={files}
            onChange={setFiles}
            purpose="VERIFICATION_EVIDENCE"
            label="补充证明材料（可选，图片或 PDF）"
            max={5}
          />
          {submit.isError && <p className="text-zhu">{errorText(submit.error)}</p>}
          <button
            type="button"
            disabled={item.trim().length < 2 || question.trim().length < 4 || submit.isPending}
            onClick={() => submit.mutate()}
            className="btn btn-flag btn-sm disabled:opacity-50"
          >
            {submit.isPending ? '提交中…' : '提交私密问询'}
          </button>
        </div>
      )}

      {inquiries.isPending ? (
        <div className="mt-3">
          <Skeleton rows={1} />
        </div>
      ) : inquiries.isError ? (
        <div className="mt-3">
          <ErrorState error={inquiries.error} retry={() => void inquiries.refetch()} />
        </div>
      ) : rows.length > 0 ? (
        <ul className="mt-3 space-y-2.5">
          {rows.map((inq) => {
            const st = INQUIRY_STATUS[inq.status] ?? { label: inq.status, cls: 'text-muted' };
            return (
              <li key={inq.id} className="card-flat p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-semibold text-ink">{inq.item}</p>
                  <span className={clsx('shrink-0 text-xs font-semibold', st.cls)}>{st.label}</span>
                </div>
                <p className="mt-1.5 whitespace-pre-line text-muted">{inq.question}</p>
                <p className="mt-1.5 font-num text-xs text-faint">
                  提交于 {DATE_FMT.format(new Date(inq.createdAt))} · 答复期限（北京时间）{' '}
                  {DATE_FMT.format(new Date(inq.answerDueAt))}
                </p>
                {inq.answer && (
                  <div className="mt-3 rounded-[3px] border-l-2 border-navy bg-surface px-3 py-2.5">
                    <p className="text-xs font-semibold text-navy">
                      组委会答复
                      {inq.answeredAt ? ` · ${DATE_FMT.format(new Date(inq.answeredAt))}` : ''}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-sm text-ink">{inq.answer}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-muted">
          还没有发起过成绩问询。认证领队在赛事问询窗口内可由此提交。
        </p>
      )}
    </section>
  );
}
