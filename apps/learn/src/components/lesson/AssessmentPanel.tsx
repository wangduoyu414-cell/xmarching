'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Camera, CheckCircle2, Mic, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { approvedGuardian as findGuardian } from '@/lib/guardians';
import type { PracticeDemo } from '@/lib/practice';
import { MirrorPractice } from './MirrorPractice';
import { RhythmPractice } from './RhythmPractice';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { useMe } from '@/lib/session';

export function AssessmentPanel({
  lessonId,
  lessonSec,
  demo,
  container,
}: {
  lessonId: string;
  lessonSec?: number;
  demo: PracticeDemo;
  container: HTMLDivElement | null;
}) {
  const { me } = useMe();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'POSE' | 'RHYTHM'>('POSE');

  const consents = useQuery({
    queryKey: ['assessment-consents'],
    queryFn: () => call(() => api.GET('/api/v1/me/assessment-consents')),
    enabled: Boolean(me),
    retry: false,
  });

  const guardians = useQuery({
    queryKey: ['guardian-bindings'],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-bindings')),
    enabled: Boolean(me && consents.data?.some((c) => c.guardianRequired)),
    retry: false,
  });

  const guardianRequests = useQuery({
    queryKey: ['guardian-requests'],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
    enabled: Boolean(me && consents.data?.some((c) => c.guardianRequired)),
    retry: false,
  });

  const askGuardian = useMutation({
    mutationFn: ({
      kind,
      guardianUserId,
    }: {
      kind: 'CAMERA' | 'RAW_AUDIO';
      guardianUserId: string;
    }) =>
      call(() =>
        api.POST('/api/v1/me/guardian-requests', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { kind, guardianUserId },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['guardian-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['assessment-consents'] });
    },
  });

  const history = useQuery({
    queryKey: ['my-assessments', lessonId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/assessments', { params: { query: { lessonId, pageSize: 5 } } }),
      ),
    select: (page) => page.items.filter((a) => a.lessonId === lessonId),
    enabled: Boolean(me),
    retry: false,
  });

  const updateConsent = useMutation({
    mutationFn: ({
      kind,
      accepted,
      version,
    }: {
      kind: 'CAMERA' | 'RAW_AUDIO';
      accepted: boolean;
      version: number;
    }) =>
      call(() =>
        api.PATCH('/api/v1/me/assessment-consents', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { kind, accepted, version },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['assessment-consents'] }),
  });

  const report = useMutation({
    mutationFn: (body: {
      kind: 'POSE' | 'RHYTHM';
      score: number;
      completion: number;
      metrics: { key: string; value: string }[];
      consentId?: string;
    }) =>
      call(() =>
        api.POST('/api/v1/assessments', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { lessonId, ...body },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['my-assessments', lessonId] }),
  });

  const remove = useMutation({
    mutationFn: (id: string) =>
      call(() =>
        api.DELETE('/api/v1/me/assessments/{id}', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['my-assessments', lessonId] }),
  });

  if (!me) return null;

  const camConsent = consents.data?.find((c) => c.kind === 'CAMERA');
  const audioConsent = consents.data?.find((c) => c.kind === 'RAW_AUDIO');

  const camBlockedMinor = Boolean(camConsent?.guardianRequired && !camConsent.guardianApproved);
  const canRunCamera = Boolean(camConsent?.enabled && camConsent.accepted && !camBlockedMinor);
  const audioBlockedMinor = Boolean(
    audioConsent?.guardianRequired && !audioConsent.guardianApproved,
  );
  const approvedGuardian = findGuardian(guardians.data, me.id);
  const pendingCamReq = (guardianRequests.data ?? []).some(
    (r) => r.kind === 'CAMERA' && r.status === 'PENDING',
  );
  const pendingAudioReq = (guardianRequests.data ?? []).some(
    (r) => r.kind === 'RAW_AUDIO' && r.status === 'PENDING',
  );

  const controls = {
    onSave: report.mutate,
    saved: report.isSuccess,
    saving: report.isPending,
    onReset: report.reset,
  };
  return (
    <section className="card mt-5 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div>
          <h3 className="title text-base text-navy">本机自测（摄像头 / 打击乐 8 拍）</h3>
          <p className="mt-0.5 text-xs text-muted">
            画面和声音只在本机处理。点击保存后仅提交练习数值。
          </p>
        </div>
        <div role="tablist" className="flex gap-1.5">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'POSE'}
            disabled={report.isPending}
            onClick={() => {
              if (tab !== 'POSE') report.reset();
              setTab('POSE');
            }}
            className={clsx(
              'inline-flex min-h-11 items-center gap-1 rounded-[3px] px-3 text-sm font-semibold',
              tab === 'POSE' ? 'bg-navy text-white' : 'border border-line bg-white text-muted',
            )}
          >
            <Camera aria-hidden="true" className="size-3.5" />
            跟练镜
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'RHYTHM'}
            disabled={report.isPending}
            onClick={() => {
              if (tab !== 'RHYTHM') report.reset();
              setTab('RHYTHM');
            }}
            className={clsx(
              'inline-flex min-h-11 items-center gap-1 rounded-[3px] px-3 text-sm font-semibold',
              tab === 'RHYTHM' ? 'bg-navy text-white' : 'border border-line bg-white text-muted',
            )}
          >
            <Mic aria-hidden="true" className="size-3.5" />
            打击乐 8 拍
          </button>
        </div>
      </div>

      {tab === 'POSE' && (
        <div className="mt-3 space-y-3">
          {camConsent && (
            <div className="rounded-[3px] bg-surface px-3 py-2.5 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-navy">
                <ShieldCheck aria-hidden="true" className="size-4" />
                摄像头隐私与知情同意（v{camConsent.noticeVersion}）
              </p>
              <p className="mt-1 leading-relaxed text-muted">{camConsent.notice}</p>
              {camBlockedMinor ? (
                <div className="mt-1.5 space-y-2">
                  <p className="font-semibold text-zhu-text">
                    未成年账号需要先由家长同意摄像头授权，才能使用跟练镜。
                  </p>
                  {pendingCamReq ? (
                    <p className="text-muted">已向家长发出授权申请，请家长在“我的孩子”中同意。</p>
                  ) : approvedGuardian ? (
                    <button
                      type="button"
                      disabled={askGuardian.isPending}
                      onClick={() =>
                        askGuardian.mutate({
                          kind: 'CAMERA',
                          guardianUserId: approvedGuardian.guardianUserId,
                        })
                      }
                      className="btn btn-navy btn-sm"
                    >
                      {askGuardian.isPending ? '发送申请中…' : '向家长申请开启摄像头授权'}
                    </button>
                  ) : (
                    <p className="text-muted">请先在“我的”页面邀请家长绑定后再申请授权。</p>
                  )}
                </div>
              ) : !camConsent.enabled ? (
                <p className="mt-1.5 text-muted">当前站点/乐团策略暂未开放摄像头跟练授权。</p>
              ) : (
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={updateConsent.isPending}
                    onClick={() =>
                      updateConsent.mutate({
                        kind: 'CAMERA',
                        accepted: !camConsent.accepted,
                        version: camConsent.version,
                      })
                    }
                    className={clsx('btn btn-sm', camConsent.accepted ? 'btn-ghost' : 'btn-navy')}
                  >
                    {camConsent.accepted
                      ? '已同意本机跟练镜（点此撤回）'
                      : '阅读并同意开启本机跟练镜'}
                  </button>
                </div>
              )}
            </div>
          )}

          {canRunCamera && !updateConsent.isPending && !consents.isError && (
            <MirrorPractice
              {...controls}
              key={camConsent?.id}
              demo={demo}
              lessonSec={lessonSec}
              container={container}
              consentId={camConsent?.id}
            />
          )}
        </div>
      )}

      {tab === 'RHYTHM' && (
        <div className="mt-3 space-y-3">
          {audioConsent && (
            <div className="rounded-[3px] bg-surface px-3 py-2.5 text-xs">
              <p className="font-semibold text-navy">
                录音隐私说明（v{audioConsent.noticeVersion}）
              </p>
              <p className="mt-1 leading-relaxed text-muted">{audioConsent.notice}</p>
              {audioBlockedMinor ? (
                <div className="mt-1.5 space-y-2">
                  <p className="font-semibold text-teng-text">
                    未成年账号未获家长开启原始录音权限时，仅上报节拍数值，不保存原录音。
                  </p>
                  {pendingAudioReq ? (
                    <p className="text-muted">已向家长发出录音授权申请，等待家长同意。</p>
                  ) : approvedGuardian ? (
                    <button
                      type="button"
                      disabled={askGuardian.isPending}
                      onClick={() =>
                        askGuardian.mutate({
                          kind: 'RAW_AUDIO',
                          guardianUserId: approvedGuardian.guardianUserId,
                        })
                      }
                      className="btn btn-ghost btn-sm"
                    >
                      {askGuardian.isPending ? '发送申请中…' : '向家长申请开启录音授权'}
                    </button>
                  ) : null}
                </div>
              ) : !audioConsent.enabled ? (
                <p className="mt-1.5 text-muted">
                  当前策略默认不保存原始录音，仅在本机分析并上报节拍数值。
                </p>
              ) : (
                <button
                  type="button"
                  disabled={updateConsent.isPending}
                  onClick={() =>
                    updateConsent.mutate({
                      kind: 'RAW_AUDIO',
                      accepted: !audioConsent.accepted,
                      version: audioConsent.version,
                    })
                  }
                  className="btn btn-ghost btn-sm mt-2"
                >
                  {audioConsent.accepted
                    ? '已允许保存私有练习录音（点此撤回）'
                    : '可选：授权保存私有练习录音'}
                </button>
              )}
            </div>
          )}

          {consents.isSuccess && (
            <RhythmPractice
              {...controls}
              key={demo.bpm ?? 80}
              tempo={demo.bpm}
              practiceBpm={demo.practiceBpm}
              playing={demo.playing}
            />
          )}
        </div>
      )}

      {report.isSuccess && (
        <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-lv-deep">
          <CheckCircle2 aria-hidden="true" className="size-4" />
          已保存本机测算记录
        </p>
      )}
      {consents.isPending && <p>正在读取授权状态…</p>}
      {consents.isError && (
        <button type="button" className="btn btn-ghost" onClick={() => void consents.refetch()}>
          读取授权失败，点此重试
        </button>
      )}
      {(report.isError || updateConsent.isError || askGuardian.isError || remove.isError) && (
        <p className="mt-2 text-xs text-zhu-text">
          {errorText(report.error ?? updateConsent.error ?? askGuardian.error ?? remove.error)}
        </p>
      )}

      {(history.data?.length ?? 0) > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-xs font-semibold text-muted">本课本机自测记录</p>
          <ul className="mt-2 divide-y divide-line">
            {history.data!.slice(0, 5).map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
              >
                <span>
                  <b className="font-num text-navy">
                    {item.kind === 'POSE'
                      ? item.metrics.some((m) => m.key === 'sampleCount')
                        ? '旧版跟练记录'
                        : '跟练镜 · ' + (item.completion ?? item.score) + '%'
                      : (item.kind === 'RHYTHM' ? '打击乐 8 拍' : '音准') +
                        ' · ' +
                        item.score +
                        ' 分'}
                  </b>{' '}
                  ·{' '}
                  <span className="text-muted">
                    {item.metrics
                      .map((m) => {
                        const label: Record<string, string> = {
                          durationSeconds: '时长(秒)',
                          sampleCount: '采样帧数',
                          beatCount: '总拍数',
                          bpm: '每分钟拍数',
                          maxErrorMs: '最大偏差(ms)',
                          meanAbsoluteErrorMs: '平均绝对偏差(ms)',
                          meanOffsetMs: '平均偏差(ms)',
                        };
                        return `${label[m.key] ?? m.key} ${m.value}`;
                      })
                      .join(' · ')}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(item.id)}
                  className="inline-flex items-center gap-1 text-muted hover:text-zhu-text"
                >
                  <Trash2 aria-hidden="true" className="size-3.5" />
                  删除
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
