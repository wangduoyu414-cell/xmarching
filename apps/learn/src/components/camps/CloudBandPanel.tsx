'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Film, Music, RefreshCw, Sliders, Upload, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import { submissionLifetime } from '@/lib/submission-attempt';
import { uploadMedia } from '@/lib/homework';
import { BandRecorder } from './BandRecorder';
import { BandAudition } from './BandAudition';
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
class BandSessionChanged extends Error {}

/**
 * 云乐团多轨合奏模块（WP1.9 云乐团）：
 * - 队员确认团内合成录制授权后上传 CLOUD_BAND_MEDIA 分轨，可查看与撤回自己的分轨；
 * - 负责人/老师选用分轨、微调偏移（offsetMs）与音量（gain）、触发私密合奏成片并轮询状态；
 * - 所有音视频均直接走权限受控的 /{id}/media 接口播放，绝不通过通用文件签名公开传播。
 */
export function CloudBandPanel({ challengeId, bpm }: { challengeId: string; bpm?: number }) {
  const { me } = useMe();
  if (!me) return null;
  return (
    <CloudBandWorkspace
      key={`${me.id}:${challengeId}`}
      me={me}
      challengeId={challengeId}
      bpm={bpm}
    />
  );
}

function CloudBandWorkspace({
  challengeId,
  bpm,
  me,
}: {
  challengeId: string;
  bpm?: number;
  me: Me;
}) {
  const confirm = useConfirm();
  const [lifetime] = useState(submissionLifetime);
  useEffect(() => {
    lifetime.start();
    return lifetime.stop;
  }, [lifetime]);
  const assertSession = async () => {
    if (!lifetime.active()) throw new BandSessionChanged();
    const current = await call(() => api.GET('/api/v1/me'));
    if (!lifetime.active() || current.id !== me.id) throw new BandSessionChanged();
  };
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [note, setNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadErr, setUploadErr] = useState('');
  const [durationSec, setDurationSec] = useState<string>();
  const [edits, setEdits] = useState<Record<string, { offsetMs: string; gain: string }>>({});

  const [trackPage, setTrackPage] = useState(1);
  const [mixPage, setMixPage] = useState(1);
  const access = useQuery({
    queryKey: ['cloud-band-access', challengeId, me?.id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/cloud-band-access/{id}', { params: { path: { id: challengeId } } }),
      ),
    enabled: Boolean(me),
    retry: false,
  });
  const isLeader = access.data?.canManage === true;
  const canView = access.data?.canViewMixes === true;
  const limit = access.data?.maxDurationSeconds ?? 60;
  const duration = durationSec ?? String(Math.min(15, limit));
  const seconds = Number(duration);
  const validDuration = Number.isInteger(seconds) && seconds >= 1 && seconds <= limit;
  const tracks = useQuery({
    queryKey: ['cloud-band-tracks', challengeId, me?.id, trackPage, isLeader],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/cloud-band-tracks', {
          params: { query: { challengeId, page: trackPage, pageSize: 50 } },
        }),
      ),
    enabled: access.isSuccess,
  });

  const mixes = useQuery({
    queryKey: ['cloud-band-mixes', challengeId, me?.id, mixPage, isLeader],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/cloud-band-mixes', {
          params: { query: { challengeId, page: mixPage, pageSize: 20 } },
        }),
      ),
    enabled: canView,
    retry: false,
    refetchInterval: (q) =>
      q.state.data?.items.some((m) => m.status === 'QUEUED' || m.status === 'RUNNING')
        ? 3000
        : false,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['cloud-band-access', challengeId] });
    void queryClient.invalidateQueries({ queryKey: ['cloud-band-tracks', challengeId] });
    void queryClient.invalidateQueries({ queryKey: ['cloud-band-mixes', challengeId] });
  };

  const handleUpload = async (file: File, suggestedOffsetMs?: number, part?: string) => {
    if (!rightsConfirmed || !access.data?.canSubmit || uploading) return false;
    if (!file.size || file.size > 30 * 1024 * 1024) {
      setUploadErr('请选择大小在 30 MB 以内的有效文件。');
      return false;
    }
    const trackNote = [part, note.trim()].filter(Boolean).join(' · ');
    setUploading(true);
    setUploadPct(0);
    setUploadErr('');
    try {
      const fileId = await uploadMedia(
        file,
        file.name,
        (ratio) => setUploadPct(Math.round(ratio * 100)),
        'CLOUD_BAND_MEDIA',
        undefined,
        assertSession,
      );
      await assertSession();
      await call(() =>
        api.POST('/api/v1/cloud-band-tracks', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            challengeId,
            fileId,
            rightsConfirmed: true,
            ...(trackNote ? { note: trackNote } : {}),
            suggestedOffsetMs,
          },
        }),
      );
      setNote('');
      setRightsConfirmed(false);
      setTrackPage(1);
      refresh();
      return true;
    } catch (err) {
      setUploadErr(
        err instanceof BandSessionChanged
          ? '登录账号或合奏范围已变化，请重新选择素材。'
          : errorText(err),
      );
      return false;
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
    onSuccess: (_, input) => {
      setEdits((prev) => {
        const next = { ...prev };
        delete next[input.id];
        return next;
      });
      refresh();
    },
  });

  const createMix = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/cloud-band-mixes', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            challengeId,
            durationSeconds: seconds,
          },
        }),
      ),
    onSuccess: () => {
      setMixPage(1);
      refresh();
    },
  });

  if (!me) return null;
  if (access.isPending)
    return (
      <p role="status" className="mt-4 text-sm">
        正在获取合奏权限…
      </p>
    );
  if (access.isError)
    return (
      <div className="mt-4 text-sm">
        {errorText(access.error)}{' '}
        <button type="button" className="underline" onClick={refresh}>
          重新加载
        </button>
      </div>
    );

  const trackList = tracks.data?.items ?? [];
  const mixList = mixes.data?.items ?? [];
  const selectedCount = access.data.selectedCount ?? 0;

  return (
    <section className="mt-6 space-y-5">
      {access.data.canSubmit && (
        <div className="card space-y-3 p-4 text-sm">
          <h2 className="title flex items-center gap-2 text-base text-navy">
            <Music aria-hidden="true" className="size-4" />
            云乐团分轨提交
          </h2>
          <p className="text-xs leading-relaxed text-muted">
            跟录和成片最长 {limit} 秒，单文件最多 30
            MB。成片仅负责人和被该成片选用的演奏者可看。撤回分轨会使相关成片失效。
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
            aria-label="分轨备注"
            placeholder="备注声部或演奏说明（可选，例如：小鼓 1 声部）"
            className="block h-10 w-full rounded-[3px] border border-line bg-surface px-3 text-sm"
          />
          <BandRecorder
            bpm={bpm}
            maxSeconds={limit}
            confirmed={rightsConfirmed}
            uploading={uploading}
            submit={handleUpload}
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
      )}

      {/* 分轨列表与负责人对齐控台 */}
      <div className="card-flat space-y-3 p-4 text-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="title text-base text-navy">
            {isLeader
              ? `全团分轨与对齐（${tracks.data?.total ?? 0} 轨，已选 ${selectedCount}）`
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

        {tracks.isPending ? (
          <p>加载分轨中…</p>
        ) : tracks.isError ? (
          <p role="alert">{errorText(tracks.error)}</p>
        ) : trackList.length ? (
          <ul className="space-y-3">
            {trackList.map((tr) => {
              const draft = edits[tr.id] ?? {
                offsetMs: String(tr.offsetMs),
                gain: String(tr.gain),
              };
              const offsetMs = Number(draft.offsetMs);
              const gain = Number(draft.gain);
              const validOffset =
                draft.offsetMs !== '' && Number.isInteger(offsetMs) && Math.abs(offsetMs) <= 5000;
              const validGain = draft.gain !== '' && gain >= 0 && gain <= 2;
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
                      controlsList="nodownload"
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
                        {tr.suggestedOffsetMs != null && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={patchTrack.isPending || offsetMs === tr.suggestedOffsetMs}
                            onClick={async () => {
                              if (
                                offsetMs !== 0 &&
                                !(await confirm({
                                  title: '用建议替换当前手调偏移？',
                                  body: `当前 ${draft.offsetMs} ms，建议 ${tr.suggestedOffsetMs} ms。填入后可先试听，保存才会生效。`,
                                  confirmText: '填入建议',
                                }))
                              )
                                return;
                              setEdits((previous) => ({
                                ...previous,
                                [tr.id]: { ...draft, offsetMs: String(tr.suggestedOffsetMs) },
                              }));
                            }}
                          >
                            {offsetMs === tr.suggestedOffsetMs ? '当前为建议值' : '填入建议'}{' '}
                            {tr.suggestedOffsetMs} ms
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={patchTrack.isPending || offsetMs === 0}
                          onClick={() =>
                            setEdits((previous) => ({
                              ...previous,
                              [tr.id]: { ...draft, offsetMs: '0' },
                            }))
                          }
                        >
                          还原原始偏移
                        </button>
                        <label className="w-24">
                          偏移（毫秒）
                          <input
                            type="number"
                            min={-5000}
                            max={5000}
                            aria-invalid={!validOffset}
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
                          音量倍数
                          <input
                            type="number"
                            step="any"
                            aria-invalid={!validGain}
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
                          disabled={patchTrack.isPending || !validOffset || !validGain}
                          onClick={() =>
                            patchTrack.mutate({
                              id: tr.id,
                              version: tr.version,
                              status: 'SELECTED',
                              offsetMs,
                              gain,
                            })
                          }
                          className="btn btn-navy btn-sm h-8"
                        >
                          <Sliders aria-hidden="true" className="size-3.5" />
                          选用并保存参数
                        </button>
                        {(!validOffset || !validGain) && (
                          <span className="basis-full text-flag" role="alert">
                            {!validOffset && '偏移请输入 −5000 到 5000 之间的整数。'}
                            {!validGain && '音量倍数请输入 0 到 2 之间的数。'}
                          </span>
                        )}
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
        <Pages
          page={trackPage}
          count={Math.ceil((tracks.data?.total ?? 0) / 50)}
          change={setTrackPage}
        />
        {isLeader && tracks.isSuccess && (
          <BandAudition tracks={trackList} bpm={bpm} edits={edits} />
        )}
        {(patchTrack.isError || withdraw.isError) && (
          <p className="text-xs text-zhu">{errorText(patchTrack.error ?? withdraw.error)}</p>
        )}
      </div>

      {!canView && (
        <p className="text-sm text-muted">负责人选用你的分轨并完成合成后，成片会出现在这里。</p>
      )}
      {canView && (
        <div className="card space-y-3 p-4 text-sm">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="title flex items-center gap-1.5 text-base text-navy">
                <Film aria-hidden="true" className="size-4" />
                {isLeader ? '团内合奏成片' : '有我参与的合奏成片'}
              </h3>
              <p className="mt-0.5 text-xs text-muted">
                {isLeader
                  ? '最多选用 ' +
                    access.data.maxTracks +
                    ' 轨，成片仅供负责人和本次演奏者在线观看。'
                  : '只显示含有本人有效音轨的成片，请勿转发。'}
              </p>
            </div>
            {isLeader && (
              <div className="flex items-end gap-2">
                <label className="text-xs font-semibold">
                  成片时长（秒）
                  <input
                    type="number"
                    min={1}
                    max={limit}
                    value={duration}
                    aria-invalid={!validDuration}
                    onChange={(e) => setDurationSec(e.target.value)}
                    className="mt-1 block h-9 w-24 rounded-[3px] border border-line bg-surface px-2 font-num font-normal"
                  />
                </label>
                <button
                  type="button"
                  disabled={
                    !validDuration ||
                    selectedCount === 0 ||
                    selectedCount > access.data.maxTracks ||
                    createMix.isPending
                  }
                  onClick={() => createMix.mutate()}
                  className="btn btn-flag btn-sm h-9 disabled:opacity-50"
                >
                  {createMix.isPending ? '提交中…' : `发起合成（${selectedCount} 轨）`}
                </button>
                {!validDuration && (
                  <span role="alert" className="text-xs text-flag">
                    时长请输入 1 到 {limit} 之间的整数。
                  </span>
                )}
              </div>
            )}
          </div>
          {mixes.isPending ? (
            <p>加载成片中…</p>
          ) : mixes.isError ? (
            <p role="alert">{errorText(mixes.error)}</p>
          ) : (
            !mixList.length && <p className="text-xs text-muted">负责人合成后会出现在这里。</p>
          )}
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
                      controlsList="nodownload"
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
          <Pages
            page={mixPage}
            count={Math.ceil((mixes.data?.total ?? 0) / 20)}
            change={setMixPage}
          />
        </div>
      )}
    </section>
  );
}

function Pages({
  page,
  count,
  change,
}: {
  page: number;
  count: number;
  change: (page: number) => void;
}) {
  if (count <= 1 && page === 1) return null;
  return (
    <div className="flex items-center justify-between text-xs">
      <button
        type="button"
        className="btn btn-sm disabled:opacity-50"
        disabled={page === 1}
        onClick={() => change(page - 1)}
      >
        上一页
      </button>
      <span>第 {page} 页</span>
      <button
        type="button"
        className="btn btn-sm disabled:opacity-50"
        disabled={page >= count}
        onClick={() => change(page + 1)}
      >
        下一页
      </button>
    </div>
  );
}
