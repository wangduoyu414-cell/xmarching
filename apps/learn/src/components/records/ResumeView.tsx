'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { Copy, Download, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import {
  allowed,
  DAY,
  RESUME_SECTIONS,
  type Resume,
  type ResumeItem,
  sectionOfKind,
  VISIBILITIES,
  VISIBILITY,
  type Visibility,
} from '@/lib/records';
import { useMe } from '@/lib/session';
import { useConfirm } from '@xmarching/community-ui';

/**
 * 我的履历（09 §3.8、§4.8）：自动汇集的记录，每条带来源，可以逐条选谁能看；
 * 导出海报或 PDF，带核验二维码。越敢让人带走，人越愿意留下——但核验只能在这里做。
 */
export function ResumeView() {
  const { me, loading } = useMe();
  const resume = useQuery({
    queryKey: ['resume'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/resume', { params: { query: { lang: 'zh-CN' } } })),
    enabled: Boolean(me),
  });

  return (
    <main className="pb-10">
      <AppBar title="我的履历" back="/me" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后查看自动汇集的履历：乐团经历、参演、署名、证书。" />
      ) : resume.isPending ? (
        <Skeleton rows={4} />
      ) : resume.isError ? (
        <ErrorState error={resume.error} retry={() => void resume.refetch()} />
      ) : !resume.data.items.length ? (
        <Empty
          title="履历还是空的"
          body="加入乐团、上完课程、参演、确认署名以后，记录会自动汇集到这里，每条都带来源。"
        />
      ) : (
        <>
          <p className="px-4 pt-4 text-sm leading-relaxed text-muted">
            记录自动汇集，每条都能点开来源。默认只有自己看得到，可以逐条放开
            {resume.data.maxVisibility === 'PUBLIC'
              ? '。'
              : `；你的账号最多能放开到“${VISIBILITY[resume.data.maxVisibility]}”。`}
          </p>
          <Sections resume={resume.data} />
          <ExportPanel resume={resume.data} />
          <Exports />
        </>
      )}
    </main>
  );
}

function Sections({ resume }: { resume: Resume }) {
  const groups = new Map<string, ResumeItem[]>();
  for (const item of [...resume.items].sort((a, b) => b.year - a.year)) {
    const title = sectionOfKind(item.kind);
    groups.set(title, [...(groups.get(title) ?? []), item]);
  }
  const order = [...RESUME_SECTIONS.map((s) => s.title), '其他'].filter((t) => groups.has(t));
  return (
    <>
      {order.map((title) => (
        <section key={title} className="mt-5 px-4">
          <h2 className="title text-[1.0625rem]">{title}</h2>
          <ul className="card-flat mt-2 divide-y divide-line">
            {groups.get(title)!.map((item) => (
              <Entry key={item.key} item={item} max={resume.maxVisibility} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Entry({ item, max }: { item: ResumeItem; max: Visibility }) {
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: (visibility: Visibility) =>
      call(() =>
        api.PATCH('/api/v1/me/resume/items/{key}', {
          params: { path: { key: item.key }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { visibility, version: item.version },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['resume'] }),
  });
  return (
    <li className="px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{item.title}</p>
          <p className="mt-0.5 text-xs text-muted">
            <span className="font-num">
              {item.year}
              {item.toYear && item.toYear !== item.year ? `–${item.toYear}` : ''}
            </span>
            {item.role && ` · ${item.role}`}
            {' · 来源：'}
            {/* 来源可能在官网也可能在学堂，路径带前缀，用整页链接 */}
            <a href={item.source.path} className="text-navy underline underline-offset-2">
              {item.source.label}
            </a>
          </p>
        </div>
        <select
          value={item.visibility}
          disabled={change.isPending}
          aria-label={`“${item.title}”谁能看`}
          onChange={(event) => change.mutate(event.target.value as Visibility)}
          className="h-9 shrink-0 rounded-[3px] bg-surface px-2 text-sm"
        >
          {VISIBILITIES.filter((v) => allowed(v, max) || v === item.visibility).map((v) => (
            <option key={v} value={v}>
              {VISIBILITY[v]}
            </option>
          ))}
        </select>
      </div>
      {change.isError && (
        <p className="mt-1 text-xs text-zhu">
          {change.error instanceof ApiError && change.error.code === 'POLICY_DENIED'
            ? '公开要先有公开的人物页：先认领自己的人物页并设为公开。'
            : errorText(change.error)}
        </p>
      )}
    </li>
  );
}

type Format = 'PDF' | 'POSTER';

/** 导出：PDF 可以放全部条目，海报最多 10 条；核验页公开与否取决于条目和人物页 */
function ExportPanel({ resume }: { resume: Resume }) {
  const queryClient = useQueryClient();
  const [format, setFormat] = useState<Format>('PDF');
  const [picked, setPicked] = useState<string[]>(() => resume.items.map((i) => i.key));
  const [open, setOpen] = useState(false);
  const chosen = resume.items.filter((i) => picked.includes(i.key));
  const canPublic =
    resume.maxVisibility === 'PUBLIC' &&
    chosen.length > 0 &&
    chosen.every((i) => i.visibility === 'PUBLIC');
  const [publicVerify, setPublicVerify] = useState(false);
  const create = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/me/resume/exports', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            itemKeys: picked,
            format,
            visibility: publicVerify && canPublic ? 'PUBLIC' : 'PRIVATE',
            lang: 'zh-CN',
          },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['resume-exports'] }),
  });
  const tooMany = format === 'POSTER' && picked.length > 10;

  return (
    <section className="mt-6 px-4">
      <div className="card px-4 py-4">
        <h2 className="title text-[1.0625rem]">导出履历卡</h2>
        <p className="mt-1 text-sm text-muted">
          带核验二维码：别人扫码能看到这些记录当前是否仍然有效。
        </p>
        <div className="mt-3 flex gap-2">
          {(
            [
              ['PDF', 'PDF'],
              ['POSTER', '海报（最多 10 条）'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={format === key}
              onClick={() => {
                setFormat(key);
                if (key === 'POSTER') setPicked((p) => p.slice(0, 10));
              }}
              className={clsx(
                'h-9 rounded-[3px] px-3 text-sm font-semibold',
                format === key
                  ? 'bg-navy text-white'
                  : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-3 text-sm font-semibold text-navy underline underline-offset-4"
        >
          选条目（已选 {picked.length} 条）
        </button>
        {open && (
          <ul className="mt-2 space-y-1">
            {resume.items.map((item) => (
              <li key={item.key}>
                <label className="flex min-h-9 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={picked.includes(item.key)}
                    onChange={(event) =>
                      setPicked((p) =>
                        event.target.checked ? [...p, item.key] : p.filter((k) => k !== item.key),
                      )
                    }
                    className="size-4"
                  />
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  <span className="shrink-0 text-xs text-faint">{VISIBILITY[item.visibility]}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <fieldset className="mt-3 space-y-1.5 text-sm">
          <legend className="sr-only">核验页显示什么</legend>
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="verify"
              checked={!publicVerify || !canPublic}
              onChange={() => setPublicVerify(false)}
              className="mt-1"
            />
            <span>核验页只证明这些记录当前有效，不显示你的个人信息</span>
          </label>
          <label className={clsx('flex items-start gap-2', !canPublic && 'text-faint')}>
            <input
              type="radio"
              name="verify"
              disabled={!canPublic}
              checked={publicVerify && canPublic}
              onChange={() => setPublicVerify(true)}
              className="mt-1"
            />
            <span>
              核验页链到我的公开人物页
              {!canPublic && '（所选条目都设为“公开”、人物页公开后才能选）'}
            </span>
          </label>
        </fieldset>
        {tooMany && <p className="mt-2 text-sm text-zhu">海报最多放 10 条，请少选几条。</p>}
        {create.isError && <p className="mt-2 text-sm text-zhu">{errorText(create.error)}</p>}
        <button
          type="button"
          disabled={!picked.length || tooMany || create.isPending}
          onClick={() => create.mutate()}
          className="btn btn-flag mt-3 disabled:opacity-50"
        >
          {create.isPending ? '生成中…' : '生成'}
        </button>
        {create.data && <ExportResult item={create.data} />}
      </div>
    </section>
  );
}

function ExportResult({ item }: { item: { downloadPath: string; verifyUrl: string } }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3 rounded-[4px] bg-surface px-3 py-3 text-sm">
      <p className="flex items-center gap-1.5 font-semibold text-lv-deep">
        <ShieldCheck aria-hidden="true" className="size-4" />
        已生成
      </p>
      <p className="mt-1 break-all text-xs text-muted">核验链接：{item.verifyUrl}</p>
      <div className="mt-2 flex flex-wrap gap-3">
        <a
          href={item.downloadPath}
          className="inline-flex items-center gap-1 font-semibold text-navy"
        >
          <Download aria-hidden="true" className="size-4" />
          下载
        </a>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(item.verifyUrl).then(() => setCopied(true));
          }}
          className="inline-flex items-center gap-1 font-semibold text-navy"
        >
          <Copy aria-hidden="true" className="size-4" />
          {copied ? '已复制' : '复制核验链接'}
        </button>
      </div>
    </div>
  );
}

/** 导出记录：随时可以收回，收回后核验页显示失效 */
function Exports() {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['resume-exports'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/resume/exports', { params: { query: { pageSize: 20 } } })),
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      call(() =>
        api.POST('/api/v1/me/resume/exports/{id}/revoke', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['resume-exports'] }),
  });
  if (!list.data?.items.length) return null;
  return (
    <section className="mt-6 px-4">
      <h2 className="title text-[1.0625rem]">导出记录</h2>
      <ul className="card-flat mt-2 divide-y divide-line">
        {list.data.items.map((x) => (
          <li key={x.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <span className="min-w-0">
              <span className="font-semibold">{x.format === 'PDF' ? 'PDF' : '海报'}</span>
              <span className="ml-2 text-xs text-muted">
                {DAY.format(new Date(x.createdAt))} · {x.valid ? '核验有效' : '已收回'}
              </span>
            </span>
            {x.valid && (
              <span className="flex shrink-0 gap-3">
                <a href={x.downloadPath} className="font-semibold text-navy">
                  下载
                </a>
                <button
                  type="button"
                  disabled={revoke.isPending}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: '收回这张履历卡？',
                        body: '收回后，扫这张履历卡的核验码会显示“已失效”。',
                        confirmText: '收回',
                        tone: 'danger',
                      })
                    )
                      revoke.mutate(x.id);
                  }}
                  className="text-muted"
                >
                  收回
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {revoke.isError && <p className="mt-2 text-sm text-zhu">{errorText(revoke.error)}</p>}
    </section>
  );
}
