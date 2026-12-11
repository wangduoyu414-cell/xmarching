'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Film, Music, RefreshCw, Sliders, Upload, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { uploadMedia } from '@/lib/homework';
import { useMe } from '@/lib/session';
import { useConfirm } from '@xmarching/community-ui';

const TRACK_STATUS: Record<string, string> = {
  SUBMITTED: '已提交',
  SELECTED: '已选用',
  REJECTED: '未选用',
  WITHDRAWN: '已撤回',
};

const MIX_STATUS: Record<string, string> = {
  QUEUED: '排队合成中',
  RUNNING: '正在合成',
  READY: '合成完成',
  FAILED: '合成失败',
  CANCELLED: '已失效',
};

/**
 * 云乐团多轨合奏模块（WP1.9 云乐团）：
 * - 队员确认团内合成录制授权后上传 CLOUD_BAND_MEDIA 分轨，可查看与撤回自己的分轨；
 * - 负责人/老师选用分轨、微调偏移（offsetMs）与音量（gain）、触发私密合奏成片并轮询状态；
 * - 所有音视频均直接走权限受控的 /{id}/media 接口播放，绝不通过通用文件签名公开传播。
 */
export function CloudBandPanel({ challengeId }: { challengeId: string }) {
  const confirm = useConfirm();
  const { me } = useMe();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [note, setNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadErr, setUploadErr] = useState('');
  const [durationSec, setDurationSec] = useState('15');
  const [edits, setEdits] = useState<Record<string, { offsetMs: string; gain: string }>>({});

  const tracks = useQuery({
    queryKey: ['cloud-band-tracks', challengeId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/cloud-band-tracks', {
          params: { query: { challengeId, pageSize: 50 } },
        }),
      ),
    enabled: Boolean(me),
  });

  const mixes = useQuery({
    queryKey: ['cloud-band-mixes', challengeId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/cloud-band-mixes', {
          params: { query: { challengeId, pageSize: 20 } },
        }),
      ),
    enabled: Boolean(me),
    retry: false,
    refetchInterval: (q) =>
      q.state.data?.items.some((m) => m.status === 'QUEUED' || m.status === 'RUNNING')
        ? 3000
        : false,
  });

  const isLeader = mixes.isSuccess;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['cloud-band-tracks', challengeId] });
    void queryClient.invalidateQueries({ queryKey: ['cloud-band-mixes', challengeId] });
  };

  const handleUpload = async (file: File) => {
    if (!rightsConfirmed) return;
    setUploading(true);
    setUploadPct(0);
    setUploadErr('');
    try {
      const fileId = await uploadMedia(
        file,
        file.name,
        (ratio) => setUploadPct(Math.round(ratio * 100)),
        'CLOUD_BAND_MEDIA',
      );
      await call(() =>
        api.POST('/api/v1/cloud-band-tracks', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            challengeId,
            fileId,
            rightsConfirmed: true,
            ...(note.trim() ? { note: note.trim() } : {}),
          },
        }),
      );
      setNote('');
      refresh();
    } catch (err) {
      setUploadErr(errorText(err));
    } finally {
      setUploading(false);
      setUploadPct(0);
    }
  };

  const withdraw = useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      call(() =>
        api.POST('/api/v1/cloud-band-tracks/{id}/withdraw', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version },
        }),
      ),
    onSuccess: refresh,
  });

  const patchTrack = useMutation({
    mutationFn: (input: {
      id: string;
      version: number;
      status?: 'SELECTED' | 'REJECTED';
      offsetMs?: number;
      gain?: number;
    }) =>
      call(() =>
        api.PATCH('/api/v1/cloud-band-tracks/{id}', {
          params: { path: { id: input.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            version: input.version,
            ...(input.status ? { status: input.status } : {}),
            ...(input.offsetMs !== undefined ? { offsetMs: input.offsetMs } : {}),
            ...(input.gain !== undefined ? { gain: input.gain } : {}),
          },
        }),
      ),
    onSuccess: refresh,
  });

  const createMix = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/cloud-band-mixes', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            challengeId,
            durationSeconds: Math.max(3, Math.min(60, Number(durationSec) || 15)),
          },
        }),
      ),
    onSuccess: refresh,
  });

  if (!me) return null;

  const trackList = tracks.data?.items ?? [];
  const mixList = mixes.data?.items ?? [];
  const selectedCount = trackList.filter((t) => t.status === 'SELECTED').length;

  return (
    <section className="mt-6 space-y-5">
      {/* 提交个人分轨 */}
      <div className="card space-y-3 p-4 text-sm">
        <h2 className="title flex items-center gap-2 text-base text-navy">
          <Music aria-hidden="true" className="size-4" />
          云乐团分轨提交
        </h2>
        <p className="text-xs leading-relaxed text-muted">
          单轨限 60
          秒以内，上传后仅供本团负责人合成团内合奏，不会自动公开。撤回分轨将自动作废旧合奏成片。
        </p>
        <p className="text-xs">
          <Link href="/device-check" className="font-semibold text-navy underline">
            录之前先做一次设备自检
          </Link>
        </p>
        <label className="flex items-start gap-2 rounded-[3px] bg-surface px-3 py-2.5 text-xs">
          <input
            type="checkbox"
            checked={rightsConfirmed}
            onChange={(e) => setRightsConfirmed(e.target.checked)}
            className="mt-0.5 size-4 shrink-0"
          />
          <span>
            我已确认本条录制素材的肖像与演奏授权，同意仅用于本乐团内部云乐团合成，不作公开商业用途。
          </span>
        </label>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={120}
          placeholder="备注声部或演奏说明（可选，例如：小鼓 1 声部）"
          className="block h-10 w-full rounded-[3px] border border-line bg-surface px-3 text-sm"
        />
        <input
          ref={fileInput}
          type="file"
          accept="video/*,audio/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleUpload(f);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          disabled={!rightsConfirmed || uploading}
          onClick={() => fileInput.current?.click()}
          className="btn btn-flag btn-sm disabled:opacity-50"
        >
          <Upload aria-hidden="true" className="size-4" />
          {uploading
            ? uploadPct > 0
              ? `上传中 ${uploadPct}%…`
              : '上传并提交中…'
            : '选择音视频上传分轨'}
        </button>
        {uploadErr && <p className="text-xs text-zhu">{uploadErr}</p>}
      </div>

      {/* 分轨列表与负责人对齐控台 */}
      <div className="card-flat space-y-3 p-4 text-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="title text-base text-navy">
            {isLeader
              ? `全团分轨与对齐（${trackList.length} 轨，已选 ${selectedCount}）`
              : '我提交的分轨'}
          </h3>
          <button
            type="button"
            onClick={refresh}
            className="inline-flex items-center gap-1 text-xs font-semibold text-navy hover:underline"
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            刷新
          </button>
        </div>

        {trackList.length ? (
          <ul className="space-y-3">
            {trackList.map((tr) => {
              const draft = edits[tr.id] ?? {
                offsetMs: String(tr.offsetMs),
                gain: String(tr.gain),
              };
              return (
                <li key={tr.id} className="rounded-[3px] border border-line bg-white p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-ink">{tr.displayName}</p>
                      {tr.note && <p className="text-xs text-muted">{tr.note}</p>}
                    </div>
                    <span
                      className={clsx(
                        'rounded-[3px] px-2 py-0.5 text-xs font-semibold',
                        tr.status === 'SELECTED'
                          ? 'bg-lv-soft text-lv-deep'
                          : tr.status === 'WITHDRAWN' || tr.status === 'REJECTED'
                            ? 'bg-surface text-muted'
                            : 'bg-teng-soft text-teng-text',
                      )}
                    >
                      {TRACK_STATUS[tr.status] ?? tr.status}
                    </span>
                  </div>

                  {tr.status !== 'WITHDRAWN' && (
                    <video
                      src={`/api/v1/cloud-band-tracks/${tr.id}/media`}
                      controls
                      preload="metadata"
                      playsInline
                      className="mt-2.5 max-h-48 w-full rounded-[3px] bg-navy-deep"
                    />
                  )}

                  <div className="mt-2.5 flex flex-wrap items-end gap-2 text-xs">
                    {isLeader && tr.status !== 'WITHDRAWN' && (
                      <>
                        <label className="w-24">
                          偏移(ms)
                          <input
                            type="number"
                            value={draft.offsetMs}
                            onChange={(e) =>
                              setEdits((p) => ({
                                ...p,
                                [tr.id]: { ...draft, offsetMs: e.target.value },
                              }))
                            }
                            className="mt-0.5 block h-8 w-full rounded-[3px] border border-line bg-surface px-2 font-num"
                          />
                        </label>
                        <label className="w-20">
                          增益(gain)
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="2"
                            value={draft.gain}
                            onChange={(e) =>
                              setEdits((p) => ({
                                ...p,
                                [tr.id]: { ...draft, gain: e.target.value },
                              }))
                            }
                            className="mt-0.5 block h-8 w-full rounded-[3px] border border-line bg-surface px-2 font-num"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={patchTrack.isPending}
                          onClick={() =>
                            patchTrack.mutate({
                              id: tr.id,
                              version: tr.version,
                              status: 'SELECTED',
                              offsetMs: Number(draft.offsetMs) || 0,
                              gain: Number(draft.gain) || 1,
                            })
                          }
                          className="btn btn-navy btn-sm h-8"
                        >
                          <Sliders aria-hidden="true" className="size-3.5" />
                          选用并保存参数
                        </button>
                        {tr.status === 'SELECTED' && (
                          <button
                            type="button"
                            disabled={patchTrack.isPending}
                            onClick={() =>
                              patchTrack.mutate({
                                id: tr.id,
                                version: tr.version,
                                status: 'REJECTED',
                              })
                            }
                            className="btn btn-ghost btn-sm h-8"
                          >
                            取消选用
                          </button>
                        )}
                      </>
                    )}

                    {tr.canWithdraw && tr.status !== 'WITHDRAWN' && (
                      <button
                        type="button"
                        disabled={withdraw.isPending}
                        onClick={async () => {
                          if (
                            await confirm({
                              title: '撤回这条分轨？',
                              body: '已合成的旧成片将自动作废。',
                              confirmText: '撤回分轨',
                              tone: 'danger',
                            })
                          ) {
                            withdraw.mutate({ id: tr.id, version: tr.version });
                          }
                        }}
                        className="inline-flex h-8 items-center gap-1 px-2 text-muted hover:text-zhu"
                      >
                        <XCircle aria-hidden="true" className="size-3.5" />
                        撤回分轨
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs text-muted">还没有提交分轨。</p>
        )}
        {(patchTrack.isError || withdraw.isError) && (
          <p className="text-xs text-zhu">{errorText(patchTrack.error ?? withdraw.error)}</p>
        )}
      </div>

      {/* 负责人合成与审看成片 */}
      {isLeader && (
        <div className="card space-y-3 p-4 text-sm">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="title flex items-center gap-1.5 text-base text-navy">
                <Film aria-hidden="true" className="size-4" />
                团内合奏成片（仅负责人可触发与审看）
              </h3>
              <p className="mt-0.5 text-xs text-muted">
                合奏成片默认团内私密保存，不作为公开节目发布。
              </p>
            </div>
            <div className="flex items-end gap-2">
              <label className="text-xs font-semibold">
                成片时长(秒)
                <input
                  type="number"
                  min={3}
                  max={60}
                  value={durationSec}
                  onChange={(e) => setDurationSec(e.target.value)}
                  className="mt-1 block h-9 w-24 rounded-[3px] border border-line bg-surface px-2 font-num font-normal"
                />
              </label>
              <button
                type="button"
                disabled={selectedCount === 0 || createMix.isPending}
                onClick={() => createMix.mutate()}
                className="btn btn-flag btn-sm h-9 disabled:opacity-50"
              >
                {createMix.isPending ? '提交中…' : `发起合成（${selectedCount} 轨）`}
              </button>
            </div>
          </div>
          {createMix.isError && <p className="text-xs text-zhu">{errorText(createMix.error)}</p>}

          {mixList.length > 0 && (
            <ul className="space-y-3 pt-1">
              {mixList.map((m) => (
                <li key={m.id} className="rounded-[3px] border border-line bg-surface/50 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink">
                      {m.trackCount} 轨合奏 · {m.durationSeconds} 秒
                    </span>
                    <span
                      className={clsx(
                        'font-semibold',
                        m.status === 'READY'
                          ? 'text-lv-deep'
                          : m.status === 'FAILED'
                            ? 'text-zhu'
                            : 'text-teng-text',
                      )}
                    >
                      {MIX_STATUS[m.status] ?? m.status}
                      {m.errorCode ? ` (${m.errorCode})` : ''}
                    </span>
                  </div>
                  {m.status === 'READY' && (
                    <video
                      src={`/api/v1/cloud-band-mixes/${m.id}/media`}
                      controls
                      preload="metadata"
                      playsInline
                      className="mt-2.5 max-h-64 w-full rounded-[3px] bg-navy-deep"
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
