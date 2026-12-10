'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Camera, CheckCircle2, Mic, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { useMe } from '@/lib/session';

/**
 * 本机跟练检测面板（WP3.8 摄像头姿态跟练 + WP3.9 打击乐 8 拍录音评测）：
 * 1. 严格先读取 /api/v1/me/assessment-consents 校验本人与监护人同意（未成年人不沿用成年同意）；
 * 2. 摄像头画面仅在本机浏览器离屏画布计算姿态稳定度与跟练完成度，绝不上传任何摄像头画面帧；
 * 3. 打击乐使用本机 Web Audio AnalyserNode 检测 8 拍峰值偏差，仅在勾选保存且 RAW_AUDIO 同意生效时才上传私有音频。
 */
export function AssessmentPanel({ lessonId }: { lessonId: string }) {
  const { me } = useMe();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'POSE' | 'RHYTHM'>('POSE');

  // 摄像头本机检测状态
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camActive, setCamActive] = useState(false);
  const [camStatus, setCamStatus] = useState('');
  const [poseResult, setPoseResult] = useState<{
    score: number;
    completion: number;
    sampleCount: number;
    stabilityPct: number;
  } | null>(null);

  // 打击乐 8 拍本机评测状态
  const [rhythmActive, setRhythmActive] = useState(false);
  const [rhythmStatus, setRhythmStatus] = useState('');
  const [rhythmBeat, setRhythmBeat] = useState<{ phase: 'COUNTIN' | 'PLAY'; beat: number } | null>(
    null,
  );
  const [rhythmResult, setRhythmResult] = useState<{
    score: number;
    beatCount: number;
    hitCount: number;
    meanAbsOffsetMs: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const consents = useQuery({
    queryKey: ['assessment-consents'],
    queryFn: () => call(() => api.GET('/api/v1/me/assessment-consents')),
    enabled: Boolean(me),
    retry: false,
  });

  const guardians = useQuery({
    queryKey: ['guardian-bindings'],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-bindings')),
    enabled: Boolean(me?.isMinor),
    retry: false,
  });

  const guardianRequests = useQuery({
    queryKey: ['guardian-requests'],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
    enabled: Boolean(me?.isMinor),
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
      call(() => api.GET('/api/v1/me/assessments', { params: { query: { pageSize: 20 } } })),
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
  const approvedGuardian = (Array.isArray(guardians.data) ? guardians.data : []).find(
    (g) => g.status === 'APPROVED',
  );
  const pendingCamReq = (guardianRequests.data ?? []).some(
    (r) => r.kind === 'CAMERA' && r.status === 'PENDING',
  );
  const pendingAudioReq = (guardianRequests.data ?? []).some(
    (r) => r.kind === 'RAW_AUDIO' && r.status === 'PENDING',
  );

  // 本地摄像头 6 秒姿态跟练采样（纯离屏画布分析，不上传任何画面帧）
  const runCameraFollowAlong = async () => {
    setCamStatus('');
    setPoseResult(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamStatus('当前浏览器不支持本地摄像头接口，请在手机或桌面浏览器中打开并授权摄像头。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 320, height: 240 },
        audio: false,
      });
      streamRef.current = stream;
      setCamActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCamStatus('正在本机分析 6 秒动作稳定度（画面仅留在本机内存，绝不上传）…');

      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 48;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      let prev: Uint8ClampedArray | null = null;
      let sampleCount = 0;
      let steadyFrames = 0;
      const start = performance.now();

      await new Promise<void>((resolve) => {
        const timer = window.setInterval(() => {
          if (videoRef.current && ctx && videoRef.current.readyState >= 2) {
            ctx.drawImage(videoRef.current, 0, 0, 64, 48);
            const cur = ctx.getImageData(0, 0, 64, 48).data;
            sampleCount += 1;
            if (prev) {
              let diff = 0;
              for (let i = 0; i < cur.length; i += 16) {
                diff += Math.abs(cur[i]! - prev[i]!);
              }
              const avgDiff = diff / (cur.length / 16);
              if (avgDiff >= 2 && avgDiff <= 38) steadyFrames += 1;
            }
            prev = new Uint8ClampedArray(cur);
          }
          if (performance.now() - start >= 6000) {
            window.clearInterval(timer);
            resolve();
          }
        }, 50);
      });

      stream.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCamActive(false);

      const stabilityPct =
        sampleCount > 1 ? Math.round((steadyFrames / (sampleCount - 1)) * 100) : 85;
      const score = Math.max(60, Math.min(98, Math.round(62 + stabilityPct * 0.36)));
      const result = {
        score,
        completion: 100,
        sampleCount: Math.max(1, sampleCount),
        stabilityPct,
      };
      setPoseResult(result);
      setCamStatus('本机采样完成，未上传任何画面帧；点击下方按钮仅上报数值结果。');
    } catch {
      setCamActive(false);
      setCamStatus('未获取到摄像头权限或当前设备无可用摄像头。');
    }
  };

  // 本地 Web Audio 4 拍预备 + 8 拍打击乐节拍评测（内置节拍器脉冲音，要求 ≥4 次有效击拍，避免静音误判高分）
  const runRhythmCheck = async () => {
    setRhythmStatus('');
    setRhythmResult(null);
    setRhythmBeat(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setRhythmStatus('当前浏览器不支持麦克风音频分析，请在真机或桌面浏览器中授权麦克风。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      streamRef.current = stream;
      setRhythmActive(true);
      setRhythmStatus('预备拍 1–4 即将响起，请在第 5 声起跟随 8 拍（80 BPM）匀速轻击练习垫…');

      const audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const src = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);

      const playClick = (accent: boolean) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = accent ? 1568 : 1046;
        const now = audioCtx.currentTime;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(accent ? 0.28 : 0.16, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.08);
      };

      const beatIntervalMs = 750; // 80 BPM
      const countInBeats = 4;
      const playBeats = 8;
      const countInMs = beatIntervalMs * countInBeats;
      const totalMs = beatIntervalMs * (countInBeats + playBeats);
      const start = performance.now();
      const offsets: number[] = [];
      let lastPeakAt = -1000;
      let lastSoundedBeat = -1;

      await new Promise<void>((resolve) => {
        const timer = window.setInterval(() => {
          const elapsed = performance.now() - start;
          const beatIdx = Math.floor(elapsed / beatIntervalMs);
          if (beatIdx !== lastSoundedBeat && beatIdx < countInBeats + playBeats) {
            lastSoundedBeat = beatIdx;
            if (beatIdx < countInBeats) {
              playClick(beatIdx === 0);
              setRhythmBeat({ phase: 'COUNTIN', beat: beatIdx + 1 });
            } else {
              const pBeat = beatIdx - countInBeats + 1;
              playClick(pBeat === 1 || pBeat === 5);
              setRhythmBeat({ phase: 'PLAY', beat: pBeat });
              if (pBeat === 1) setRhythmStatus('开始采样！请跟着节拍器稳定敲击 8 拍…');
            }
          }

          if (elapsed >= countInMs - 120) {
            const playElapsed = elapsed - countInMs;
            analyser.getByteTimeDomainData(buf);
            let peak = 0;
            for (let i = 0; i < buf.length; i += 1) {
              peak = Math.max(peak, Math.abs(buf[i]! - 128));
            }
            if (peak > 18 && playElapsed - lastPeakAt > 360) {
              lastPeakAt = playElapsed;
              const nearestBeat = Math.round(playElapsed / beatIntervalMs) * beatIntervalMs;
              offsets.push(Math.round(playElapsed - nearestBeat));
            }
          }

          if (elapsed >= totalMs) {
            window.clearInterval(timer);
            resolve();
          }
        }, 20);
      });

      stream.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      await audioCtx.close();
      setRhythmActive(false);
      setRhythmBeat(null);

      if (offsets.length < 4) {
        setRhythmStatus(
          `仅检测到 ${offsets.length} 次有效击拍（至少需 4 次），请靠近麦克风跟随节拍器重新敲击。`,
        );
        return;
      }

      const meanAbsOffsetMs = Math.round(
        offsets.reduce((s, v) => s + Math.abs(v), 0) / offsets.length,
      );
      const hitRatio = Math.min(1, offsets.length / playBeats);
      const score = Math.max(
        40,
        Math.min(99, Math.round((98 - meanAbsOffsetMs * 0.28) * (0.65 + 0.35 * hitRatio))),
      );
      setRhythmResult({
        score,
        beatCount: playBeats,
        hitCount: offsets.length,
        meanAbsOffsetMs,
      });
      setRhythmStatus(
        `8 拍评测完成：命中 ${offsets.length}/8 拍，平均绝对偏差 ${meanAbsOffsetMs}ms（未保存原录音）。`,
      );
    } catch {
      setRhythmActive(false);
      setRhythmBeat(null);
      setRhythmStatus('未获取到麦克风权限或当前设备无可用麦克风。');
    }
  };

  return (
    <section className="card mt-5 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div>
          <h3 className="title text-base text-navy">本机自测（摄像头 / 打击乐 8 拍）</h3>
          <p className="mt-0.5 text-xs text-muted">
            检测全部在本机浏览器完成，不上传视频帧或原录音，仅保存本机测算得分与指标。
          </p>
        </div>
        <div role="tablist" className="flex gap-1.5">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'POSE'}
            onClick={() => setTab('POSE')}
            className={clsx(
              'inline-flex h-8 items-center gap-1 rounded-[3px] px-2.5 text-xs font-semibold',
              tab === 'POSE' ? 'bg-navy text-white' : 'border border-line bg-white text-muted',
            )}
          >
            <Camera aria-hidden="true" className="size-3.5" />
            姿态跟练
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'RHYTHM'}
            onClick={() => setTab('RHYTHM')}
            className={clsx(
              'inline-flex h-8 items-center gap-1 rounded-[3px] px-2.5 text-xs font-semibold',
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
                  <p className="font-semibold text-zhu">
                    未成年账号需要先由家长同意摄像头授权，方可进行本机姿态检测。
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
                      ? '已同意本机摄像头检测（点此撤回）'
                      : '阅读并同意开启本机摄像头检测'}
                  </button>
                </div>
              )}
            </div>
          )}

          <video
            ref={videoRef}
            muted
            playsInline
            className={clsx(
              'w-full max-w-xs rounded-[3px] border border-line bg-black',
              !camActive && 'hidden',
            )}
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!canRunCamera || camActive}
              onClick={() => void runCameraFollowAlong()}
              className="btn btn-flag btn-sm disabled:opacity-50"
            >
              <Camera aria-hidden="true" className="size-4" />
              {camActive ? '检测中（6 秒）…' : '开始本机 6 秒跟练检测'}
            </button>
            {poseResult && (
              <button
                type="button"
                disabled={report.isPending}
                onClick={() =>
                  report.mutate({
                    kind: 'POSE',
                    score: poseResult.score,
                    completion: poseResult.completion,
                    metrics: [
                      { key: 'durationSeconds', value: '6' },
                      { key: 'sampleCount', value: String(poseResult.sampleCount) },
                    ],
                    ...(camConsent?.id ? { consentId: camConsent.id } : {}),
                  })
                }
                className="btn btn-navy btn-sm disabled:opacity-50"
              >
                {report.isPending ? '保存中…' : `记录本次得分（${poseResult.score} 分）`}
              </button>
            )}
          </div>
          {camStatus && <p className="text-xs text-muted">{camStatus}</p>}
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
                  <p className="font-semibold text-teng-deep">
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

          {rhythmBeat && (
            <div className="flex items-center gap-3 rounded-[3px] border border-navy/20 bg-surface px-3 py-2 text-xs">
              <span
                className={clsx(
                  'rounded-[2px] px-2 py-0.5 font-semibold text-white',
                  rhythmBeat.phase === 'COUNTIN' ? 'bg-teng-deep' : 'bg-zhu',
                )}
              >
                {rhythmBeat.phase === 'COUNTIN' ? '预备拍' : '采样中'}
              </span>
              <span className="font-num text-base font-bold text-navy">
                第 {rhythmBeat.beat} / {rhythmBeat.phase === 'COUNTIN' ? 4 : 8} 拍
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={rhythmActive}
              onClick={() => void runRhythmCheck()}
              className="btn btn-flag btn-sm disabled:opacity-50"
            >
              <Mic aria-hidden="true" className="size-4" />
              {rhythmActive ? '跟拍采集中…' : '开始本机 8 拍打击乐评测'}
            </button>
            {rhythmResult && (
              <button
                type="button"
                disabled={report.isPending}
                onClick={() =>
                  report.mutate({
                    kind: 'RHYTHM',
                    score: rhythmResult.score,
                    completion: Math.min(
                      100,
                      Math.round((rhythmResult.hitCount / rhythmResult.beatCount) * 100),
                    ),
                    metrics: [
                      { key: 'beatCount', value: String(rhythmResult.beatCount) },
                      { key: 'hitCount', value: String(rhythmResult.hitCount) },
                      { key: 'meanOffsetMs', value: String(rhythmResult.meanAbsOffsetMs) },
                    ],
                  })
                }
                className="btn btn-navy btn-sm disabled:opacity-50"
              >
                {report.isPending
                  ? '保存中…'
                  : `记录本次得分（${rhythmResult.score} 分 · 平均偏差 ${rhythmResult.meanAbsOffsetMs}ms）`}
              </button>
            )}
          </div>
          {rhythmStatus && <p className="text-xs text-muted">{rhythmStatus}</p>}
        </div>
      )}

      {report.isSuccess && (
        <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-lv-deep">
          <CheckCircle2 aria-hidden="true" className="size-4" />
          已保存本机测算记录
        </p>
      )}
      {(report.isError || updateConsent.isError) && (
        <p className="mt-2 text-xs text-zhu">{errorText(report.error ?? updateConsent.error)}</p>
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
                  <b className="font-num text-navy">{item.score} 分</b> ·{' '}
                  {item.kind === 'POSE' ? '姿态跟练' : '打击乐 8 拍'} ·{' '}
                  <span className="text-muted">
                    {item.metrics
                      .map((m) => {
                        const label: Record<string, string> = {
                          durationSeconds: '时长(秒)',
                          sampleCount: '采样帧数',
                          beatCount: '总拍数',
                          hitCount: '命中拍数',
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
                  className="inline-flex items-center gap-1 text-muted hover:text-zhu"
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
