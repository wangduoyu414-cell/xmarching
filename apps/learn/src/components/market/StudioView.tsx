'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { parseTimelineV1, TimelineFormatError } from '@xmarching/timeline';
import { clsx } from 'clsx';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { EvidencePicker, type Uploaded } from '@/components/records/Evidence';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { type Creator, ITEM_STATUS, KIND, type MarketItem } from '@/lib/market';
import { money } from '@/lib/matching';
import { useMe } from '@/lib/session';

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
    queryKey: ['studio-creators'],
    queryFn: () =>
      call(() => api.GET('/api/v1/studio/creators', { params: { query: { pageSize: 20 } } })),
    enabled: Boolean(me),
  });
  const [creatorId, setCreatorId] = useState('');
  if (loading) return <Skeleton />;
  if (!me) return <LoginCard body="登录后上架你的队形、乐谱、训练计划。" />;
  const list = creators.data?.items ?? [];
  const creator = list.find((c) => c.id === creatorId) ?? list[0];
  return (
    <main className="pb-10">
      <AppBar title="创作中心" back="/me" />
      {creators.isPending ? (
        <Skeleton rows={2} />
      ) : creators.isError ? (
        <ErrorState error={creators.error} retry={() => void creators.refetch()} />
      ) : !creator ? (
        <OpenCreator />
      ) : (
        <>
          <section className="px-4 pt-4">
            {list.length > 1 && (
              <select
                value={creator.id}
                onChange={(e) => setCreatorId(e.target.value)}
                aria-label="创作者档案"
                className="mb-2 h-10 w-full rounded-[3px] bg-surface px-2"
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
          <div className="lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
            <Items creator={creator} />
            <Sales />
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

function Items({ creator }: { creator: Creator }) {
  const list = useQuery({
    queryKey: ['studio-items', creator.id],
    queryFn: () =>
      call(() => api.GET('/api/v1/studio/items', { params: { query: { pageSize: 50 } } })),
    select: (page) => page.items.filter((i) => i.creatorId === creator.id),
  });
  const [editing, setEditing] = useState<MarketItem | 'new' | null>(null);
  return (
    <section className="px-4 pt-5">
      <div className="flex items-center justify-between">
        <h2 className="title text-[1.0625rem]">作品</h2>
        {!editing && (
          <button type="button" onClick={() => setEditing('new')} className="btn btn-flag btn-sm">
            上架作品
          </button>
        )}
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
                          ? 'text-teng-deep'
                          : 'text-muted',
                    )}
                  >
                    {ITEM_STATUS[i.status]}
                  </span>
                </p>
                {i.reason && <p className="mt-1 text-xs text-zhu">审核意见：{i.reason}</p>}
                {(i.status === 'DRAFT' || i.status === 'OFFLINE') && (
                  <button
                    type="button"
                    onClick={() => setEditing(i)}
                    className="mt-1 text-xs font-semibold text-navy underline underline-offset-2"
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
                              ? 'text-teng-deep'
                              : 'text-muted',
                        )}
                      >
                        {ITEM_STATUS[i.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {(i.status === 'DRAFT' || i.status === 'OFFLINE') && (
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
      const saved = await call(() =>
        item
          ? api.PATCH('/api/v1/studio/items/{id}', {
              params: { path: { id: item.id }, header: { 'Idempotency-Key': idempotencyKey() } },
              body: { ...body, version: item.version },
            })
          : api.POST('/api/v1/studio/items', {
              params: { header: { 'Idempotency-Key': key.current } },
              body: { ...body, creatorId: creator.id },
            }),
      );
      if (!submit) return saved;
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
    title.trim().length >= 2 && description.trim() && files.length > 0 && Number(price) >= 0;
  const box = 'mt-1 block w-full rounded-[3px] bg-surface px-3 text-base font-normal';
  return (
    <div className="card mt-3 space-y-3 px-4 py-4 text-sm">
      <label className="block font-semibold">
        类别
        <select
          value={kind}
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
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          className={`${box} h-11`}
        />
      </label>
      <EvidencePicker
        files={files}
        onChange={setFiles}
        purpose="MARKET_ASSET"
        label="上传作品文件"
        max={20}
      />
      {(kind === 'TIMELINE_3D' || kind === 'DRILL') && <TimelinePreviewBox kind={kind} />}
      {save.isError && <p className="text-zhu">{errorText(save.error)}</p>}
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
        <button type="button" onClick={onDone} className="h-9 px-2 text-muted">
          取消
        </button>
      </div>
      <p className="text-xs text-muted">审核通过后上架；买家下载的文件会自动加上水印码。</p>
    </div>
  );
}

/** 创作者 3D 时间轴预演（XM_TIMELINE_V1 JSON 校验与实时三维预览） */
function TimelinePreviewBox({ kind }: { kind: MarketItem['kind'] }) {
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState('');
  const parsed = useMemo(() => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const json: unknown = JSON.parse(trimmed);
      return { ok: true as const, data: parseTimelineV1(json) };
    } catch (error) {
      if (error instanceof TimelineFormatError) return { ok: false as const, error: error.message };
      return {
        ok: false as const,
        error: error instanceof Error ? `JSON 解析失败：${error.message}` : 'JSON 格式有误',
      };
    }
  }, [raw]);

  return (
    <div className="rounded-[4px] border border-line bg-surface/50 px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
            3D 时间轴预演（XM_TIMELINE_V1）
            <span className="tag" style={{ ['--tag' as string]: 'var(--color-muted)' }}>
              仅预览
            </span>
          </p>
          <p className="text-xs text-muted">
            这里只做上架前的本地校验与预览，
            <strong className="font-semibold text-ink">不会随作品保存</strong>
            。作品文件请在上方上传（目前支持 PDF 拍点表、GLB 模型）。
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
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRaw(SAMPLE_TIMELINE_JSON)}
                className="text-xs font-semibold text-navy underline underline-offset-2"
              >
                载入示例 JSON
              </button>
              {raw && (
                <button
                  type="button"
                  onClick={() => setRaw('')}
                  className="text-xs text-muted hover:text-ink"
                >
                  清空
                </button>
              )}
            </div>
          </div>
          <textarea
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            rows={5}
            spellCheck={false}
            placeholder='{"format":"XM_TIMELINE_V1","bpm":100,"beatsPerBar":4,"totalBeats":16,...}'
            className="block w-full rounded-[3px] border border-line bg-paper px-3 py-2 font-mono text-xs text-ink"
          />
          {parsed && !parsed.ok && <p className="text-xs text-zhu">{parsed.error}</p>}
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

function Sales() {
  const sales = useQuery({
    queryKey: ['studio-sales'],
    queryFn: () =>
      call(() => api.GET('/api/v1/studio/sales', { params: { query: { pageSize: 20 } } })),
  });
  const settlements = useQuery({
    queryKey: ['studio-settlements'],
    queryFn: () =>
      call(() => api.GET('/api/v1/studio/settlements', { params: { query: { pageSize: 12 } } })),
  });
  return (
    <section className="px-4 pt-6 lg:pt-5">
      <h2 className="title text-[1.0625rem]">销售与结算</h2>
      {sales.data?.items.length ? (
        <div className="card-flat mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="hidden lg:table-header-group">
              <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
                <th className="px-4 py-2">售出作品</th>
                <th className="px-4 py-2 text-right">金额</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sales.data.items.map((s) => (
                <tr key={s.id}>
                  <td className="max-w-[14rem] truncate px-4 py-2.5">{s.title}</td>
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
      {settlements.data && settlements.data.items.length > 0 && (
        <div className="card-flat mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="hidden lg:table-header-group">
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
                    <p className="text-xs text-muted">
                      销售 {money(s.gross, s.currency)} · 费 {money(s.fees, s.currency)} · 退{' '}
                      {money(s.refunds, s.currency)} · 税 {money(s.taxWithheld, s.currency)}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 text-right font-num font-semibold text-navy">
                    {money(s.creatorAmount, s.currency)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs text-muted">
                    {s.status === 'PAID' ? '已打款' : s.status === 'APPROVED' ? '已确认' : '核算中'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
