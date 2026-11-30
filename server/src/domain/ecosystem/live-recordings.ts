import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Env } from '../../config/env';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { TrtcRecording, recordingRobot } from '../../infra/trtc-recording';
import { TrtcApiError } from '../../infra/trtc-api';
import { encrypt, decrypt } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { lockConfiguration } from '../site/configuration';

export interface RecordingEvent {
  EventType?: number;
  EventInfo?: {
    RoomId?: unknown;
    UserId?: unknown;
    TaskId?: unknown;
    Payload?: { Status?: unknown; FileMessage?: unknown };
  };
}
/** Durable claims precede paid requests. Lost responses are reconciled, never blindly resubmitted. */
@Injectable()
export class LiveRecordings {
  readonly transport?: TrtcRecording;
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly media: Providers,
  ) {
    if (env.get('RTC_PROVIDER') === 'TRTC' && env.get('TRTC_COS_BUCKET'))
      this.transport = new TrtcRecording(env);
  }
  get enabled() {
    return !!this.transport && this.env.get('TRTC_RECORDING_MODE') === 'COS';
  }
  async sync(sessionId: string, hosts: string[]) {
    const room = await this.db.client.liveSession.findUnique({ where: { id: sessionId } });
    if (!room || !this.transport) return;
    const active =
      this.enabled &&
      room.status === 'LIVE' &&
      room.endAt > new Date() &&
      !!(await this.db.client.featureFlag.findUnique({ where: { key: 'live' } }))?.enabled;
    let row = await this.db.client.liveRecording.findUnique({ where: { sessionId } });
    if (active && room.courseId && hosts.length && !row) {
      const claim = await this.db.client.$transaction(async (tx) => {
        await lockConfiguration(tx);
        if (await tx.liveRecording.count({ where: { sessionId } })) return false;
        const current = await tx.liveSession.findUnique({ where: { id: sessionId } });
        if (
          !current ||
          current.status !== 'LIVE' ||
          current.endAt <= new Date() ||
          !(await tx.featureFlag.findUnique({ where: { key: 'live' } }))?.enabled
        )
          return false;
        await tx.liveRecording.create({ data: { sessionId, hostIds: hosts } });
        return true;
      });
      if (claim) {
        try {
          const taskId = await this.transport.start(sessionId, hosts);
          // A native callback may already have advanced this task while the request was in flight.
          await this.db.client.liveRecording.updateMany({
            where: { sessionId, status: 'STARTING' },
            data: { taskId, status: 'RECORDING' },
          });
        } catch (error) {
          const code = error instanceof TrtcApiError ? error.code : 'UPSTREAM_UNAVAILABLE';
          await this.db.client.liveRecording.updateMany({
            where: { sessionId, status: 'STARTING' },
            data: {
              status:
                code === 'UPSTREAM_UNAVAILABLE' || code.startsWith('InternalError')
                  ? 'UNCERTAIN'
                  : 'FAILED',
              errorCode: code,
            },
          });
        }
        row = await this.db.client.liveRecording.findUnique({ where: { sessionId } });
      }
    }
    if (!row) return;
    if (
      (!active || !hosts.length || (row.hostIds as string[]).some((h) => !hosts.includes(h))) &&
      row.taskId &&
      ['RECORDING', 'STOPPING'].includes(row.status)
    ) {
      await this.db.client.liveRecording.updateMany({
        where: { sessionId, status: 'RECORDING' },
        data: { status: 'STOPPING' },
      });
      await this.transport.stop(row.taskId);
      await this.db.client.liveRecording.updateMany({
        where: { sessionId, status: 'STOPPING' },
        data: { status: 'PROCESSING' },
      });
    }
    if (this.enabled) await this.importParts(sessionId, room.title);
  }
  async robotAllowed(sessionId: string, userId: string) {
    if (userId !== recordingRobot(sessionId)) return false;
    const row = await this.db.client.liveRecording.findUnique({ where: { sessionId } });
    const room = await this.db.client.liveSession.findUnique({ where: { id: sessionId } });
    return (
      this.enabled &&
      !!row &&
      ['STARTING', 'UNCERTAIN', 'RECORDING'].includes(row.status) &&
      room?.status === 'LIVE' &&
      room.endAt > new Date() &&
      !!(await this.db.client.featureFlag.findUnique({ where: { key: 'live' } }))?.enabled
    );
  }
  async accept(event: RecordingEvent) {
    const info = event.EventInfo,
      sessionId = info?.RoomId,
      taskId = info?.TaskId;
    if (
      typeof sessionId !== 'string' ||
      !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(sessionId) ||
      info?.UserId !== recordingRobot(sessionId) ||
      typeof taskId !== 'string' ||
      !/^[A-Za-z0-9_+=.-]{1,200}$/.test(taskId)
    )
      throw new BizException('VALIDATION_FAILED');
    await this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const row = await tx.liveRecording.findUnique({ where: { sessionId } });
      if (!row || (row.taskId && row.taskId !== taskId)) throw new BizException('FORBIDDEN');
      if (event.EventType === 301 && ['STARTING', 'UNCERTAIN'].includes(row.status)) {
        await tx.liveRecording.update({
          where: { sessionId },
          data: {
            taskId,
            status: info.Payload?.Status === 0 ? 'RECORDING' : 'FAILED',
            errorCode: info.Payload?.Status === 0 ? null : 'RECORDER_START_FAILED',
          },
        });
      }
      if (event.EventType !== 310 || ['TRANSFERRING', 'READY', 'FAILED'].includes(row.status))
        return;
      if (info.Payload?.Status !== 0) {
        await tx.liveRecording.update({
          where: { sessionId },
          data: { taskId, status: 'FAILED', errorCode: 'RECORDING_INCOMPLETE' },
        });
        return;
      }
      const files = info.Payload.FileMessage;
      if (!Array.isArray(files) || !files.length || files.length > 128)
        throw new BizException('VALIDATION_FAILED');
      const base = `live/${sessionId}/${taskId}/`;
      const parts = files
        .map(
          (f: {
            FileName?: unknown;
            MediaId?: unknown;
            UserId?: unknown;
            TrackType?: unknown;
            StartTimeStamp?: unknown;
            EndTimeStamp?: unknown;
          }) => {
            if (
              !f ||
              typeof f.FileName !== 'string' ||
              f.MediaId !== 'mix' ||
              f.UserId !== '' ||
              f.TrackType !== 'audio_video' ||
              typeof f.StartTimeStamp !== 'number' ||
              !Number.isFinite(f.StartTimeStamp) ||
              typeof f.EndTimeStamp !== 'number' ||
              !Number.isFinite(f.EndTimeStamp) ||
              f.EndTimeStamp <= f.StartTimeStamp
            )
              throw new BizException('VALIDATION_FAILED');
            const name = f.FileName.startsWith(base) ? f.FileName.slice(base.length) : f.FileName;
            if (!/^[A-Za-z0-9_.=+-]{1,240}\.mp4$/.test(name) || name.includes('..'))
              throw new BizException('VALIDATION_FAILED');
            return { key: base + name, start: f.StartTimeStamp };
          },
        )
        .sort((a, b) => a.start - b.start || a.key.localeCompare(b.key));
      if (new Set(parts.map((p) => p.key)).size !== parts.length)
        throw new BizException('VALIDATION_FAILED');
      await tx.liveRecordingPart.createMany({
        data: parts.map((p, sort) => ({ id: ulid(), sessionId, sort, storageKey: p.key })),
      });
      await tx.liveRecording.update({
        where: { sessionId },
        data: { taskId, status: 'TRANSFERRING', errorCode: null },
      });
    });
  }
  private async importParts(sessionId: string, title: string) {
    const parts = await this.db.client.liveRecordingPart.findMany({
      where: { sessionId, status: { in: ['PENDING', 'SUBMITTING', 'IMPORTING', 'UNCERTAIN'] } },
      orderBy: { sort: 'asc' },
    });
    for (const part of parts) {
      let jobId = part.jobId,
        sourceCipher = part.sourceCipher;
      if (part.status === 'PENDING') {
        const sourceUrl = this.transport!.sourceUrl(part.storageKey);
        sourceCipher = encrypt(sourceUrl, this.env);
        if (
          !(
            await this.db.client.liveRecordingPart.updateMany({
              where: { id: part.id, status: 'PENDING' },
              data: { status: 'SUBMITTING', sourceCipher },
            })
          ).count
        )
          continue;
        try {
          jobId = await this.media.vod.importMedia({
            sourceUrl,
            title: `${title} · ${part.sort + 1}`,
            requestId: part.id,
            templateGroupId: this.env.get('VOD_COURSE_TEMPLATE_GROUP_ID'),
          });
          await this.db.client.liveRecordingPart.update({
            where: { id: part.id },
            data: { status: 'IMPORTING', jobId },
          });
        } catch {
          await this.db.client.liveRecordingPart.updateMany({
            where: { id: part.id, status: 'SUBMITTING' },
            data: { status: 'UNCERTAIN' },
          });
          continue;
        }
      }
      // Upload-by-URL lookup recovers a lost response without another paid submission.
      if (!jobId && !sourceCipher) continue;
      const result = await this.media.vod.importedMedia(
        jobId ? { jobId } : { sourceUrl: decrypt(sourceCipher!, this.env) },
      );
      if (result.status === 'MISSING') continue;
      await this.db.client.liveRecordingPart.update({
        where: { id: part.id },
        data: {
          ...(result.jobId ? { jobId: result.jobId } : {}),
          ...(result.videoId ? { videoId: result.videoId } : {}),
          status:
            result.status === 'READY'
              ? 'READY'
              : result.status === 'FAILED'
                ? 'FAILED'
                : 'IMPORTING',
        },
      });
    }
    const all = await this.db.client.liveRecordingPart.findMany({ where: { sessionId } });
    if (all.length && all.every((p) => p.status === 'READY' && p.videoId))
      await this.db.client.liveRecording.update({
        where: { sessionId },
        data: { status: 'READY' },
      });
    else if (all.some((p) => p.status === 'FAILED'))
      await this.db.client.liveRecording.update({
        where: { sessionId },
        data: { status: 'FAILED', errorCode: 'VOD_IMPORT_FAILED' },
      });
  }
  async ready(sessionId: string) {
    const row = await this.db.client.liveRecording.findUnique({
      where: { sessionId },
      include: { parts: { orderBy: { sort: 'asc' } } },
    });
    return row?.status === 'READY' ? row.parts.flatMap((p) => (p.videoId ? [p.videoId] : [])) : [];
  }
}
