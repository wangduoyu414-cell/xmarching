import { isVideoLesson } from '@xmarching/timeline';
import { Alert, App, Button, Progress, Space } from 'antd';
import { useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type OSS from 'ali-oss';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { isRow, request, type Row } from './model';
import type { Schemas } from '@xmarching/api-types';

type VideoAuth = Schemas['VideoUploadAuthDto'];
type VideoAttempt = {
  fileName: string;
  size: number;
  mtime: number;
  checkpoint?: Omit<OSS.Checkpoint, 'file'>;
};
const decode = (v: string): Record<string, string> => JSON.parse(atob(v));

export function VideoPanel({
  work,
  base = 'works',
  permission = 'work:write',
  onPending,
}: {
  work: Row;
  /** 'works' for performance videos, 'lessons' for course videos */
  base?: 'works' | 'lessons';
  permission?: string;
  onPending?: (pending: boolean) => void;
}) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message, modal } = App.useApp(),
    cache = useQueryClient();
  const [pending, setPending] = useState(false),
    [progress, setProgress] = useState(0),
    [failure, setFailure] = useState(''),
    [status, setStatus] = useState('');
  const active = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const id = String(work.id),
    video = isRow(work.video) ? work.video : {};
  const attemptKey = (videoId: unknown) => ['video-attempt', base, id, videoId];
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (active.current) {
        active.current.abort();
        active.current = null;
        onPending?.(false);
      }
    };
  }, [base, id, onPending]);
  async function upload(file: File, replace: boolean, attempt?: VideoAttempt) {
    if (active.current || !mounted.current) return;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const args = { keys: { id }, signal };
    setPending(true);
    onPending?.(true);
    setProgress(0);
    setStatus('');
    setFailure('');
    let started: VideoAuth | undefined;
    let checkpoint: OSS.Checkpoint | undefined;
    let transferring = false;
    try {
      const current = await request<Row>('get', `${base}/{id}`, args);
      signal.throwIfAborted();
      if (base === 'lessons' && !isVideoLesson(current.kind))
        throw new Error(
          pick(['课时类型已改变，请刷新课程。', 'The lesson type has changed. Reload the course.']),
        );
      const existing = isRow(current.video) ? current.video : {};
      if (existing.videoId !== video.videoId)
        throw new Error(
          pick([
            '视频状态已更新，请查看后再选择文件。',
            'The video has changed. Review it before selecting a file.',
          ]),
        );
      const resume = !!existing.videoId && !replace;
      if (resume && existing.status !== 'UPLOADING')
        throw new Error(
          pick(['该视频已结束上传，请刷新状态。', 'Upload has finished. Refresh video status.']),
        );
      if (
        resume &&
        attempt &&
        (attempt.fileName !== file.name ||
          attempt.size !== file.size ||
          attempt.mtime !== file.lastModified)
      )
        throw new Error(pick(['续传请选择原文件。', 'Select the original file to resume.']));
      const auth = resume
        ? await request<VideoAuth>('post', `${base}/{id}/video/renew-upload-auth`, args)
        : await request<VideoAuth>('post', `${base}/{id}/video/upload-auth`, {
            ...args,
            body: { fileName: file.name, size: file.size, version: current.version },
          });
      signal.throwIfAborted();
      if (resume && auth.videoId !== existing.videoId)
        throw new Error(pick(['视频已更换', 'Video was replaced']));
      if (replace && existing.videoId)
        cache.removeQueries({ queryKey: attemptKey(existing.videoId), exact: true });
      started = auth;
      if (auth.provider === 'MOCK') {
        const refreshed = await request<Row>('post', `${base}/{id}/video/refresh`, args);
        if (
          !isRow(refreshed.video) ||
          refreshed.video.videoId !== auth.videoId ||
          refreshed.video.status !== 'READY'
        )
          throw new Error(
            pick([
              '未确认视频就绪，请刷新状态。',
              'Video readiness is unconfirmed. Refresh status.',
            ]),
          );
        setProgress(100);
        setStatus(
          pick([
            '已生成演示视频记录并同步就绪状态（未上传至外部云端）。',
            'Demo video record created and refreshed to ready.',
          ]),
        );
      } else if (auth.provider === 'ALIYUN') {
        if (attempt?.checkpoint)
          checkpoint = {
            ...attempt.checkpoint,
            file,
            doneParts: [...attempt.checkpoint.doneParts],
          };
        const { default: Client } = await import('ali-oss');
        signal.throwIfAborted();
        const address = decode(auth.uploadAddress),
          token = decode(auth.uploadAuth);
        if (
          checkpoint &&
          (checkpoint.fileSize !== file.size || checkpoint.name !== address.FileName)
        )
          throw new Error(
            pick([
              '续传记录已失效，请确认后替换视频。',
              'The upload checkpoint is invalid. Confirm a replacement.',
            ]),
          );
        const client = new Client({
          secure: true,
          bucket: address.Bucket,
          endpoint: address.Endpoint.replace(/^http:/, 'https:'),
          accessKeyId: token.AccessKeyId,
          accessKeySecret: token.AccessKeySecret,
          stsToken: token.SecurityToken,
          refreshSTSToken: async () => {
            const renewed = await request<VideoAuth>(
              'post',
              `${base}/{id}/video/renew-upload-auth`,
              args,
            );
            if (renewed.videoId !== auth.videoId)
              throw new Error(pick(['视频已更换', 'Video was replaced']));
            const t = decode(renewed.uploadAuth);
            return {
              accessKeyId: t.AccessKeyId,
              accessKeySecret: t.AccessKeySecret,
              stsToken: t.SecurityToken,
            };
          },
        });
        signal.addEventListener('abort', () => client.cancel(), { once: true });
        transferring = true;
        await client.multipartUpload(address.FileName, file, {
          checkpoint,
          parallel: 2,
          progress: async (fraction: number, next: OSS.Checkpoint) => {
            if (signal.aborted) return;
            if (next) checkpoint = next;
            setProgress(Math.round(fraction * 100));
          },
        });
        signal.throwIfAborted();
        setStatus(
          pick(['视频已上传，正在等待服务商转码。', 'Upload received. Waiting for transcoding.']),
        );
      } else throw new Error(pick(['无法识别的视频服务商', 'Unsupported video provider']));
      cache.removeQueries({ queryKey: attemptKey(auth.videoId), exact: true });
    } catch (e) {
      if (signal.aborted) return;
      if (started) {
        const saved: VideoAttempt = {
          fileName: file.name,
          size: file.size,
          mtime: file.lastModified,
          checkpoint: checkpoint && {
            name: checkpoint.name,
            fileSize: checkpoint.fileSize,
            partSize: checkpoint.partSize,
            uploadId: checkpoint.uploadId,
            doneParts: [...checkpoint.doneParts],
          },
        };
        cache.setQueryData(attemptKey(started.videoId), saved);
      }
      setFailure(
        transferring
          ? pick([
              '视频上传未完成，请检查连接后选择原文件续传。',
              'Upload incomplete. Check the connection and select the original file to resume.',
            ])
          : (e as Error).message,
      );
    } finally {
      if (!signal.aborted) await cache.invalidateQueries({ queryKey: ['desk'] });
      if (active.current === controller) {
        active.current = null;
        setPending(false);
        onPending?.(false);
      }
    }
  }
  function selectVideo(f: File, replace: boolean) {
    if (replace && video.videoId)
      modal.confirm({
        title:
          base === 'lessons'
            ? pick([
                '替换当前课时视频？转码期间将暂停播放。',
                'Replace this lesson video? Playback will pause during transcoding.',
              ])
            : pick(['替换此作品现有视频？', 'Replace the existing video?']),
        content: f.name,
        onOk: () => {
          void upload(f, true);
        },
      });
    else if (!replace) {
      const attempt = cache.getQueryData<VideoAttempt>(attemptKey(video.videoId));
      if (attempt) void upload(f, false, attempt);
      else
        modal.confirm({
          title: pick(['确认选择了原视频？', 'Confirm this is the original video']),
          content: pick([
            `本次没有可核验的本地断点，将从头上传「${f.name}」。更换文件请使用“替换视频”。`,
            `No local checkpoint is available. “${f.name}” will upload from the beginning. Use Replace video for a different file.`,
          ]),
          onOk: () => {
            void upload(f, false);
          },
        });
    } else void upload(f, true);
  }

  return (
    <Space wrap>
      {can(permission) && (
        <>
          {video.status === 'UPLOADING' && (
            <VideoFileInput
              label={pick(['续传原文件', 'Resume original upload'])}
              disabled={pending}
              onSelect={(file) => selectVideo(file, false)}
            />
          )}
          <VideoFileInput
            label={
              video.videoId ? pick(['替换视频', 'Replace video']) : pick(['添加视频', 'Add video'])
            }
            disabled={pending}
            onSelect={(file) => selectVideo(file, true)}
          />
          <Button
            disabled={pending || !video.videoId}
            onClick={async () => {
              try {
                const refreshed = await request<Row>('post', `${base}/{id}/video/refresh`, {
                  keys: { id },
                });
                if (isRow(refreshed.video) && refreshed.video.status !== 'UPLOADING') {
                  cache.removeQueries({ queryKey: attemptKey(video.videoId), exact: true });
                  setFailure('');
                  setStatus('');
                }
                await cache.invalidateQueries({ queryKey: ['desk'] });
              } catch (e) {
                message.error((e as Error).message);
              }
            }}
          >
            {pick(['刷新转码状态', 'Refresh status'])}
          </Button>
        </>
      )}
      {pending && (
        <div role="status">
          {pick([
            '视频处理中，请等待完成后再离开。',
            'Please stay until the video upload finishes.',
          ])}
          <Progress size="small" percent={progress} />
        </div>
      )}
      {failure && <Alert type="error" showIcon message={failure} />}
      <span role="status">{status}</span>
    </Space>
  );
}

function VideoFileInput({
  label,
  disabled,
  onSelect,
}: {
  label: string;
  disabled: boolean;
  onSelect: (file: File) => void;
}) {
  return (
    <label>
      {label}
      <input
        aria-label={label}
        type="file"
        accept="video/*"
        disabled={disabled}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) onSelect(file);
        }}
      />
    </label>
  );
}
