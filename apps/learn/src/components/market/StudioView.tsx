'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { parseTimelineV1, TimelineFormatError } from '@xmarching/timeline';
import { clsx } from 'clsx';
import { CircleCheck, FilePlus2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { collectPages } from '@/lib/homework-pages';
import { AppBar } from '@/components/AppBar';
import { EvidencePicker, type Uploaded } from '@/components/records/Evidence';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { uploadMedia } from '@/lib/homework';
import { type Creator, ITEM_STATUS, KIND, type MarketItem } from '@/lib/market';
import { money } from '@/lib/matching';
import { useMe } from '@/lib/session';
import {
  TIMELINE_FILE_MAX_BYTES,
  canPublishTimeline,
  timelineFileName,
  timelineFileText,
  timelineSaveError,
} from '@/lib/timeline-file';

const Timeline3DPlayer = dynamic(
  () => import('@/components/lesson/Timeline3DPlayer').then((m) => m.Timeline3DPlayer),
  { ssr: false, loading: () => <Skeleton rows={2} /> },
);

const SAMPLE_TIMELINE_JSON = JSON.stringify(
  {
    lesson: 'studio-sample-drill',
    bpm: 100,
    meter: '4/4',
    avatar: 'drummer-01',
    field: { width: 24, depth: 16, unit: 'm' },
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 8 },
      { id: 'C', count: 16 },
    ],
    segments: [
      {
        from: 0,
        to: 8,
        type: 'exercise',
        id: 'march_in_place',
        cue: { 'zh-CN': '前八拍保持步幅与队形间距' },
        camera: [{ at: 0, preset: 'front' }],
      },
      {
        from: 8,
        to: 16,
        type: 'exercise',
        id: 'march_in_place',
        cue: { 'zh-CN': '后八拍向中线收拢并在第 16 拍定格' },
        camera: [{ at: 8, preset: 'top' }],
      },
    ],
    tracks: {
      performers: [
        {
          id: 'p1',
          section: 'PERCUSSION',
          positions: { A: [-4, 2], B: [-2, -1], C: [0, -2] },
          actions: [{ from: 0, to: 16, clip: 'march_in_place' }],
        },
        {
          id: 'p2',
          section: 'BRASS',
          positions: { A: [4, 2], B: [2, -1], C: [2, -2] },
          actions: [{ from: 0, to: 16, clip: 'march_in_place' }],
        },
        {
          id: 'p3',
          section: 'GUARD',
          positions: { A: [-6, -2], B: [-4, 1], C: [-2, 2] },
          actions: [{ from: 0, to: 16, clip: 'march_in_place' }],
        },
      ],
      narration: [
        { from: 0, to: 8, text: { 'zh-CN': '前八拍保持步幅与队形间距。' } },
        { from: 8, to: 16, text: { 'zh-CN': '后八拍向中线收拢并在第 16 拍定格。' } },
      ],
    },
  },
  null,
  2,
);

/**
 * 创作中心（09 §2.1 `/learn/studio`）：以个人（已认领的人物页）或机构名义开通创作者档案，
 * 上架作品先审核；看销售和月度结算。收款和税务信息在后台核对后才能结算。
 */
export function StudioView() {
  const { me, loading } = useMe();
  const creators = useQuery({
    queryKey: ['studio-creators', me?.id],
    queryFn: ({ signal }) =>
      collectPages(
        (page) =>
          call(() =>
            api.GET('/api/v1/studio/creators', {
              params: { query: { page, pageSize: 100 } },
              signal,
            }),
          ),
        signal,
      ),
    enabled: Boolean(me),
  });
  const [creatorId, setCreatorId] = useState('');
  const [editing, setEditing] = useState<MarketItem | 'new' | null>(null);
  if (loading) return <Skeleton />;
  if (!me) return <LoginCard body="登录后上架你的队形、乐谱、训练计划。" />;
  const list = creators.data?.items ?? [];
  const creator = creatorId ? list.find((c) => c.id === creatorId) : list[0];
  if (!creatorId && creator) setCreatorId(creator.id);
  return (
    <main className="academy-columns pb-10 [overflow-wrap:anywhere]">
      <AppBar title="创作中心" back="/me" />
      {creators.isPending ? (
        <Skeleton rows={2} />
      ) : creators.isError ? (
        <ErrorState error={creators.error} retry={() => void creators.refetch()} />
      ) : !creator ? (
        creatorId ? (
          <section className="mx-4 mt-4 space-y-2">
            <p role="alert">原创作者档案已不可用，请重新选择。</p>
            {list.map((row) => (
              <button
                key={row.id}
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setEditing(null);
                  setCreatorId(row.id);
                }}
              >
                {row.displayName}
              </button>
            ))}
            {!list.length && <OpenCreator />}
          </section>
        ) : (
          <OpenCreator />
        )
      ) : (
        <>
          <section className="px-4 pt-4">
            {list.length > 1 && (
              <select
                value={creator.id}
                disabled={Boolean(editing)}
                onChange={(e) => setCreatorId(e.target.value)}
                aria-label="创作者档案"
                className="mb-2 h-11 w-full rounded-btn border border-line bg-white px-2 disabled:bg-surface"
              >
                {list.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName}
                  </option>
                ))}
              </select>
            )}
            <p className="title text-[1.25rem]">{creator.displayName}</p>
            <p className="mt-0.5 text-sm text-muted">
              {creator.ownerType === 'ORG' ? '机构' : '个人'}
              {creator.verified && ' · 已认证'}
              {creator.status === 'SUSPENDED' && ' · 已暂停'}
              {!creator.payoutReady && ' · 收款信息待完善'}
              {!creator.hasTaxInfo && ' · 税务信息待完善'}
            </p>
          </section>
          {editing && list.length > 1 && (
            <p role="status" className="mx-4 mt-1 text-sm text-teng-text">
              请先保存或取消编辑，再切换创作者档案。
            </p>
          )}
          <nav className="academy-index" aria-label="创作中心分区">
            <a href="#studio-items">当前档案作品</a>
            <a href="#studio-sales">账号销售与结算</a>
          </nav>
          <div className="lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
            <Items key={creator.id} creator={creator} editing={editing} setEditing={setEditing} />
            <Sales userId={me.id} creators={list} />
          </div>
        </>
      )}
    </main>
  );
}

/** 开通创作者档案：个人要先认领自己的人物页；机构从“我的机构”里选 */
function OpenCreator() {
  const queryClient = useQueryClient();
  const person = useQuery({
    queryKey: ['me-person'],
    queryFn: () => call(() => api.GET('/api/v1/me/person')),
    retry: false,
  });
  const orgs = useQuery({
    queryKey: ['my-orgs'],
    queryFn: () => call(() => api.GET('/api/v1/me/org-memberships')),
  });
  const [name, setName] = useState('');
  const open = useMutation({
    mutationFn: (owner: { type: 'PERSON' | 'ORG'; id: string; name: string }) =>
      call(() =>
        api.POST('/api/v1/studio/creators', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            ownerType: owner.type,
            ownerId: owner.id,
            displayName: (name.trim() || owner.name).slice(0, 40),
          },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['studio-creators'] }),
  });
  const owners = [
    ...(person.data
      ? [{ type: 'PERSON' as const, id: person.data.id, name: person.data.displayName }]
      : []),
    ...(orgs.data ?? [])
      .filter((o) => o.role !== 'STAFF')
      .map((o) => ({ type: 'ORG' as const, id: o.orgId, name: o.name })),
  ];
  return (
    <section className="px-4 pt-4">
      <Empty
        title="还没有创作者档案"
        body="开通后可以上架队形、3D 时间轴、坐标表、乐谱、课程包和训练计划，审核通过后在作品市场出售。"
      />
      {owners.length ? (
        <div className="card px-4 py-4 text-sm">
          <label className="block font-semibold">
            对外显示的名字（可不填，默认用人物页或机构名）
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            {owners.map((o) => (
              <button
                key={o.id}
                type="button"
                disabled={open.isPending}
                onClick={() => open.mutate(o)}
                className="btn btn-flag btn-sm"
              >
                以{o.type === 'ORG' ? '机构' : '个人'}“{o.name}”开通
              </button>
            ))}
          </div>
          {open.isError &&
            (open.error instanceof ApiError &&
            (open.error.details as { reason?: string } | undefined)?.reason ===
              'CREATOR_VERIFICATION_REQUIRED' ? (
              <p className="mt-2 text-zhu">
                开通创作者档案要先通过认证：个人申请老师、专家、编导等认证，机构需要机构执照认证。
                <Link
                  href="/me/certs"
                  className="ml-1 font-semibold text-navy underline underline-offset-2"
                >
                  去申请认证
                </Link>
              </p>
            ) : (
              <p className="mt-2 text-zhu">{errorText(open.error)}</p>
            ))}
        </div>
      ) : (
        <p className="text-sm text-muted">
          个人开通要先认领自己的人物页（官网人物页“这是你吗”），机构开通要是机构的负责人或管理员。
        </p>
      )}
    </section>
  );
}

function Items({
  creator,
  editing,
  setEditing,
}: {
  creator: Creator;
  editing: MarketItem | 'new' | null;
  setEditing: (value: MarketItem | 'new' | null) => void;
}) {
  const list = useQuery({
    queryKey: ['studio-items', creator.id],
    queryFn: ({ signal }) =>
      collectPages(
        (page) =>
          call(() =>
            api.GET('/api/v1/studio/items', { params: { query: { page, pageSize: 100 } }, signal }),
          ),
        signal,
      ),
    select: (page) => page.items.filter((i) => i.creatorId === creator.id),
  });
  return (
    <section id="studio-items" tabIndex={-1} className="scroll-mt-16 px-4 pt-5 lg:scroll-mt-32">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="title text-[1.0625rem]">作品</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/studio/drill" className="btn btn-ghost btn-sm">
            打开队形编辑器
          </Link>
          {!editing && (
            <button type="button" onClick={() => setEditing('new')} className="btn btn-flag btn-sm">
              上架作品
            </button>
          )}
        </div>
      </div>
      {editing && (
        <ItemForm
          creator={creator}
          item={editing === 'new' ? null : editing}
          onDone={() => setEditing(null)}
        />
      )}
      {list.isPending ? (
        <Skeleton rows={1} />
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => void list.refetch()} />
      ) : list.data?.length ? (
        <>
          <ul className="mt-2 space-y-2 lg:hidden">
            {list.data.map((i) => (
              <li key={i.id} className="card-flat px-4 py-3 text-sm">
                <p className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block font-semibold">{i.title}</span>
                    <span className="text-xs text-muted">
                      {KIND[i.kind]} · {money(i.price, i.currency)} · {i.fileCount} 个文件
                    </span>
                  </span>
                  <span
                    className={clsx(
                      'shrink-0 text-xs font-semibold',
                      i.status === 'PUBLISHED'
                        ? 'text-lv-deep'
                        : i.status === 'PENDING_REVIEW'
                          ? 'text-teng-text'
                          : 'text-muted',
                    )}
                  >
                    {ITEM_STATUS[i.status]}
                  </span>
                </p>
                {i.reason && <p className="mt-1 text-xs text-zhu">审核意见：{i.reason}</p>}
                {!editing && (i.status === 'DRAFT' || i.status === 'OFFLINE') && (
                  <button
                    type="button"
                    onClick={() => setEditing(i)}
                    className="mt-1 min-h-11 text-sm font-semibold text-navy underline underline-offset-2"
                  >
                    编辑
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="card-flat mt-3 hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
                  <th className="px-4 py-2.5">作品</th>
                  <th className="px-3 py-2.5">类别</th>
                  <th className="px-3 py-2.5">定价</th>
                  <th className="px-3 py-2.5">状态</th>
                  <th className="px-4 py-2.5 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.data.map((i) => (
                  <tr key={i.id} className="hover:bg-surface/35">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">{i.title}</p>
                      <p className="text-xs text-muted">{i.fileCount} 个文件</p>
                      {i.reason && <p className="mt-0.5 text-xs text-zhu">审核意见：{i.reason}</p>}
                    </td>
                    <td className="px-3 py-3 text-xs text-muted">{KIND[i.kind]}</td>
                    <td className="px-3 py-3 font-num font-semibold text-navy">
                      {money(i.price, i.currency)}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={clsx(
                          'text-xs font-semibold',
                          i.status === 'PUBLISHED'
                            ? 'text-lv-deep'
                            : i.status === 'PENDING_REVIEW'
                              ? 'text-teng-text'
                              : 'text-muted',
                        )}
                      >
                        {ITEM_STATUS[i.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!editing && (i.status === 'DRAFT' || i.status === 'OFFLINE') && (
                        <button
                          type="button"
                          onClick={() => setEditing(i)}
                          className="text-xs font-semibold text-navy underline underline-offset-2"
                        >
                          编辑
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        !editing && <p className="mt-2 text-sm text-muted">还没有作品。</p>
      )}
    </section>
  );
}

/** 一件作品最多带几个文件（“上传作品文件”和“存为作品文件”共用） */
const MAX_ITEM_FILES = 20;

function ItemForm({
  creator,
  item,
  onDone,
}: {
  creator: Creator;
  item: MarketItem | null;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const key = useRef(idempotencyKey());
  const [draft, setDraft] = useState<MarketItem | null>(item);
  const [busy, setBusy] = useState<'attachment' | 'timeline' | null>(null);
  const [submittedDraft, setSubmittedDraft] = useState(false);
  const [kind, setKind] = useState<MarketItem['kind']>(item?.kind ?? 'TRAINING_PLAN');
  const [title, setTitle] = useState(item?.title ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [price, setPrice] = useState(item ? String(item.price / 100) : '');
  const [files, setFiles] = useState<Uploaded[]>(
    (item?.fileIds ?? []).map((id, i) => ({ id, name: `文件 ${i + 1}` })),
  );
  const done = () => {
    void queryClient.invalidateQueries({ queryKey: ['studio-items', creator.id] });
    onDone();
  };
  const save = useMutation({
    mutationFn: async (submit: boolean) => {
      const body = {
        kind,
        title: title.trim(),
        description: description.trim(),
        fileIds: files.map((f) => f.id),
        price: Math.round(Number(price || 0) * 100),
        currency: 'CNY',
      };
      setSubmittedDraft(false);
      const saved = await call(() =>
        draft
          ? api.PATCH('/api/v1/studio/items/{id}', {
              params: { path: { id: draft.id }, header: { 'Idempotency-Key': idempotencyKey() } },
              body: { ...body, version: draft.version },
            })
          : api.POST('/api/v1/studio/items', {
              params: { header: { 'Idempotency-Key': key.current } },
              body: { ...body, creatorId: creator.id },
            }),
      );
      if (!submit) return saved;
      setDraft(saved);
      setSubmittedDraft(true);
      return call(() =>
        api.POST('/api/v1/studio/items/{id}/submit', {
          params: { path: { id: saved.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version: saved.version },
        }),
      );
    },
    onSuccess: done,
  });
  const valid =
    !busy &&
    title.trim().length >= 2 &&
    description.trim() &&
    files.length > 0 &&
    /^\d+(?:\.\d{1,2})?$/.test(price) &&
    Number.isSafeInteger(Math.round(Number(price) * 100));
  const box = 'mt-1 block w-full rounded-[3px] bg-surface px-3 text-base font-normal';
  return (
    <div
      className="card mt-3 space-y-3 px-4 py-4 text-sm"
      inert={save.isPending}
      aria-busy={save.isPending}
    >
      <label className="block font-semibold">
        类别
        <select
          value={kind}
          disabled={Boolean(busy)}
          onChange={(e) => setKind(e.target.value as MarketItem['kind'])}
          className={`${box} h-11`}
        >
          {(Object.keys(KIND) as MarketItem['kind'][]).map((k) => (
            <option key={k} value={k}>
              {KIND[k]}
            </option>
          ))}
        </select>
      </label>
      <label className="block font-semibold">
        标题
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          className={`${box} h-11`}
        />
      </label>
      <label className="block font-semibold">
        介绍
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder="适合什么规模和水平的乐团、包含哪些文件、怎么用。"
          className={`${box} py-2`}
        />
      </label>
      <label className="block font-semibold">
        价格（元，每支乐团每个赛季）
        <input
          type="number"
          min={0}
          step={0.01}
          placeholder="免费请填写 0"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          className={`${box} h-11`}
        />
      </label>
      {price && !/^\d+(?:\.\d{1,2})?$/.test(price) && (
        <p className="text-sm text-zhu-text">金额须为非负数，最多两位小数。</p>
      )}
      <div inert={busy === 'timeline'}>
        <EvidencePicker
          onBusy={(value) => setBusy(value ? 'attachment' : null)}
          files={files}
          onChange={setFiles}
          purpose="MARKET_ASSET"
          label="上传作品文件"
          max={MAX_ITEM_FILES}
        />
      </div>
      {draft && kind === 'TIMELINE_3D' && (
        <p className="text-sm">
          <Link
            href={`/studio/drill?work=${draft.id}`}
            className="font-semibold text-navy underline underline-offset-2"
          >
            用队形编辑器编辑这件作品
          </Link>
          <span className="text-muted">（在编辑器里存文件会直接挂到这件作品上）</span>
        </p>
      )}
      {(kind === 'TIMELINE_3D' || kind === 'DRILL') && (
        <div inert={busy === 'attachment'}>
          <TimelinePreviewBox
            onBusy={(value) => setBusy(value ? 'timeline' : null)}
            kind={kind}
            title={title}
            files={files}
            onAdd={(file) => setFiles((prev) => [...prev, file])}
          />
        </div>
      )}
      {save.isError && (
        <p role="alert" className="text-zhu-text">
          {submittedDraft && '草稿已保存，提交审核结果待核对。'}
          {errorText(save.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!valid || save.isPending}
          onClick={() => save.mutate(true)}
          className="btn btn-flag btn-sm"
        >
          提交审核
        </button>
        <button
          type="button"
          disabled={!valid || save.isPending}
          onClick={() => save.mutate(false)}
          className="btn btn-ghost btn-sm"
        >
          存草稿
        </button>
        <button
          type="button"
          disabled={Boolean(busy) || save.isPending}
          onClick={onDone}
          className="min-h-11 px-2 text-muted"
        >
          取消
        </button>
      </div>
      <p className="text-xs text-muted">审核通过后上架；买家下载的文件会自动加上水印码。</p>
    </div>
  );
}

/**
 * 创作者 3D 时间轴预演（XM_TIMELINE_V1 JSON 校验与实时三维预览）。
 * 校验通过后可“存为作品文件”（B7-F）：和“上传作品文件”走同一个上传函数，服务端会再校验一遍；
 * 同一内容只传一次，从文件列表里去掉后再点，直接把传过的文件放回去。
 */
function TimelinePreviewBox({
  onBusy,
  kind,
  title,
  files,
  onAdd,
}: {
  kind: MarketItem['kind'];
  title: string;
  files: Uploaded[];
  onAdd: (file: Uploaded) => void;
  onBusy: (value: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState('');
  const [loadError, setLoadError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState<{ text: string; message: string } | null>(null);
  /** 已经传过的内容 → 对应的作品文件 */
  const [uploaded, setUploaded] = useState<ReadonlyMap<string, Uploaded>>(() => new Map());
  const parsed = useMemo(() => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const json: unknown = JSON.parse(trimmed);
      if (!canPublishTimeline(json))
        return {
          ok: false as const,
          error: '已购授权文件仅供指定乐团在授权赛季使用，不能作为新作品上传。',
        };
      return { ok: true as const, data: parseTimelineV1(json), text: timelineFileText(json) };
    } catch (error) {
      if (error instanceof TimelineFormatError) return { ok: false as const, error: error.message };
      return {
        ok: false as const,
        error: error instanceof Error ? `JSON 解析失败：${error.message}` : 'JSON 格式有误',
      };
    }
  }, [raw]);
  const known = parsed?.ok ? uploaded.get(parsed.text) : undefined;
  const savedFile = known && files.some((f) => f.id === known.id) ? known : null;
  const full = files.length >= MAX_ITEM_FILES;

  async function save(text: string) {
    const again = uploaded.get(text);
    if (again) {
      if (!files.some((f) => f.id === again.id)) onAdd(again);
      return;
    }
    const name = timelineFileName(title);
    const file = new File([text], name, { type: 'application/json' });
    if (file.size > TIMELINE_FILE_MAX_BYTES) {
      setFailure({ text, message: '时间轴超过 2 MB，精简后再存。' });
      return;
    }
    setFailure(null);
    onBusy(true);
    setProgress(0);
    try {
      const id = await uploadMedia(file, name, setProgress, 'MARKET_ASSET');
      const saved = { id, name };
      setUploaded((prev) => new Map(prev).set(text, saved));
      onAdd(saved);
    } catch (error) {
      setFailure({ text, message: timelineSaveError(error) });
    } finally {
      onBusy(false);
      setProgress(null);
    }
  }

  /** 内容换了，“文件太大”的提示就不再适用 */
  function edit(text: string) {
    setLoadError('');
    setRaw(text);
  }

  async function load(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > TIMELINE_FILE_MAX_BYTES) {
      setLoadError('时间轴文件不能超过 2 MB。');
      return;
    }
    edit(await file.text());
  }

  return (
    <div className="rounded-[4px] border border-line bg-surface/50 px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
            3D 时间轴预演（XM_TIMELINE_V1）
            <span className="tag" style={{ ['--tag' as string]: 'var(--color-muted)' }}>
              本机校验
            </span>
          </p>
          <p className="text-xs text-muted">
            这里在本机校验和预览，
            <strong className="font-semibold text-ink">校验通过后可存为作品文件</strong>
            ，和上方上传的 PDF 拍点表、GLB 模型一起随作品保存。
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="btn btn-ghost btn-sm shrink-0"
        >
          {open ? '收起预演' : '展开 3D 预演'}
        </button>
      </div>
      {open && (
        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted">支持 XM_TIMELINE_V1 队形与示范员关键帧</span>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => edit(SAMPLE_TIMELINE_JSON)}
                className="text-xs font-semibold text-navy underline underline-offset-2"
              >
                载入示例 JSON
              </button>
              <label className="cursor-pointer text-xs font-semibold text-navy underline underline-offset-2">
                从文件载入
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(event) => void load(event.currentTarget)}
                  className="sr-only"
                />
              </label>
              {raw && (
                <button
                  type="button"
                  onClick={() => edit('')}
                  className="text-xs text-muted hover:text-ink"
                >
                  清空
                </button>
              )}
            </div>
          </div>
          <textarea
            value={raw}
            onChange={(e) => edit(e.target.value)}
            rows={5}
            spellCheck={false}
            placeholder='{"format":"XM_TIMELINE_V1","bpm":100,"beatsPerBar":4,"totalBeats":16,...}'
            className="block w-full rounded-[3px] border border-line bg-paper px-3 py-2 font-mono text-xs text-ink"
          />
          {loadError && <p className="text-xs text-zhu">{loadError}</p>}
          {parsed && !parsed.ok && <p className="text-xs text-zhu">{parsed.error}</p>}
          {parsed && parsed.ok && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              {savedFile ? (
                <p className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-lv-deep">
                  <CircleCheck aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate">已存为作品文件：{savedFile.name}</span>
                </p>
              ) : (
                <>
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-lv-deep">
                    <CircleCheck aria-hidden="true" className="size-4" />
                    校验通过
                  </p>
                  <button
                    type="button"
                    disabled={progress !== null || full}
                    onClick={() => void save(parsed.text)}
                    className="btn btn-ghost btn-sm"
                  >
                    <FilePlus2 aria-hidden="true" className="size-4" />
                    {progress === null ? '存为作品文件' : `上传中 ${Math.round(progress * 100)}%`}
                  </button>
                </>
              )}
              {!savedFile && full && (
                <p className="w-full text-xs text-muted">
                  作品文件已经有 {MAX_ITEM_FILES} 个，先在上面去掉一个再存。
                </p>
              )}
              {failure?.text === parsed.text && (
                <p role="alert" className="w-full text-xs text-zhu">
                  {failure.message}
                </p>
              )}
            </div>
          )}
          {parsed && parsed.ok && (
            <div className="overflow-hidden rounded-[4px] border border-line bg-paper">
              <Timeline3DPlayer
                timeline={parsed.data}
                mode={
                  kind === 'TIMELINE_3D' && parsed.data.performers.length <= 1
                    ? 'AVATAR_3D'
                    : 'DRILL_3D'
                }
                onProgress={() => {}}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Sales({ userId, creators }: { userId: string; creators: Creator[] }) {
  const [salesPage, setSalesPage] = useState(1);
  const [settlementPage, setSettlementPage] = useState(1);
  const sales = useQuery({
    queryKey: ['studio-sales', userId, salesPage],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/studio/sales', { params: { query: { page: salesPage, pageSize: 20 } } }),
      ),
  });
  const settlements = useQuery({
    queryKey: ['studio-settlements', userId, settlementPage],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/studio/settlements', {
          params: { query: { page: settlementPage, pageSize: 12 } },
        }),
      ),
  });
  return (
    <section
      id="studio-sales"
      tabIndex={-1}
      className="scroll-mt-16 px-4 pt-6 lg:scroll-mt-32 lg:pt-5"
    >
      <h2 className="title text-[1.0625rem]">销售与结算</h2>
      <p className="mt-1 text-sm text-muted">本账号下所有创作者档案</p>
      {sales.isError ? (
        <ErrorState error={sales.error} retry={() => void sales.refetch()} />
      ) : sales.isPending ? (
        <Skeleton rows={1} />
      ) : sales.data.items.length ? (
        <div className="card-flat mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
                <th className="px-4 py-2">售出作品</th>
                <th className="px-4 py-2 text-right">金额</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sales.data.items.map((s) => (
                <tr key={s.id}>
                  <td className="max-w-[14rem] px-4 py-2.5">{s.title}</td>
                  <td className="px-4 py-2.5 text-right font-num font-semibold text-navy">
                    {money(s.amount, s.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted">还没有销售。</p>
      )}
      {sales.isSuccess && (
        <StudioPager label="销售记录" result={sales.data} select={setSalesPage} />
      )}
      {settlements.isError ? (
        <ErrorState error={settlements.error} retry={() => void settlements.refetch()} />
      ) : settlements.isPending ? (
        <Skeleton rows={1} />
      ) : !settlements.data.items.length ? (
        <p className="mt-3 text-sm text-muted">暂无结算记录。</p>
      ) : (
        <div className="card-flat mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
                <th className="px-4 py-2">结算期</th>
                <th className="px-3 py-2 text-right">到手</th>
                <th className="px-4 py-2 text-right">状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {settlements.data.items.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2.5">
                    <p className="font-semibold">{s.period}</p>
                    {creators.length > 1 && (
                      <p className="text-xs text-muted">
                        {creators.find((creator) => creator.id === s.creatorId)?.displayName}
                      </p>
                    )}
                    <p className="text-xs text-muted">
                      销售 {money(s.gross, s.currency)} · 费 {money(s.fees, s.currency)} · 退{' '}
                      {money(s.refunds, s.currency)} · 税 {money(s.taxWithheld, s.currency)}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 text-right font-num font-semibold text-navy">
                    {money(s.creatorAmount, s.currency)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs text-muted">
                    {
                      {
                        PAID: s.provider === 'NATIVE' ? '已结算' : '已打款',
                        APPROVED: '已确认',
                        PROCESSING: '处理中',
                        UNCERTAIN: '待核实',
                        DRAFT: '核算中',
                      }[s.status]
                    }
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {settlements.isSuccess && (
        <StudioPager label="结算记录" result={settlements.data} select={setSettlementPage} />
      )}
    </section>
  );
}

function StudioPager({
  label,
  result,
  select,
}: {
  label: string;
  result: { page: number; pageSize: number; total: number };
  select: (page: number) => void;
}) {
  const { page, pageSize, total } = result;
  const last = Math.max(1, Math.ceil(total / pageSize));
  if (last === 1 && page === 1) return null;
  return (
    <nav
      aria-label={label + '翻页'}
      className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-navy"
    >
      <button
        className="min-h-11 font-semibold disabled:text-faint"
        type="button"
        disabled={page <= 1}
        onClick={() => select(page - 1)}
      >
        上一页
      </button>
      <span role="status" className="text-muted tabular-nums">
        {page} / {last} 页 · 共 {total} 条
      </span>
      <button
        className="min-h-11 font-semibold disabled:text-faint"
        type="button"
        disabled={page >= last}
        onClick={() => select(page + 1)}
      >
        下一页
      </button>
    </nav>
  );
}
