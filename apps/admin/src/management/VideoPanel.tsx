import { App, Button, Progress, Space } from 'antd';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type OSS from 'ali-oss';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { isRow, request, type Row } from './model';
import type { Schemas } from '@xmarching/api-types';

type VideoAuth = Schemas['VideoUploadAuthDto'];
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
    [status, setStatus] = useState('');
  const resumable = useRef<{
    videoId: string;
    fileName: string;
    size: number;
    mtime: number;
    checkpoint?: OSS.Checkpoint;
  } | null>(null);
  const id = String(work.id),
    video = isRow(work.video) ? work.video : {};
  async function upload(file: File, replace: boolean) {
    setPending(true);
    onPending?.(true);
    setProgress(0);
    setStatus('');
    try {
      const current = await request<Row>('get', `${base}/{id}`, { keys: { id } });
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
        resumable.current &&
        (resumable.current.fileName !== file.name ||
          resumable.current.size !== file.size ||
          resumable.current.mtime !== file.lastModified)
      )
        throw new Error(pick(['续传请选择原文件。', 'Select the original file to resume.']));
      const auth = resume
        ? await request<VideoAuth>('post', `${base}/{id}/video/renew-upload-auth`, { keys: { id } })
        : await request<VideoAuth>('post', `${base}/{id}/video/upload-auth`, {
            keys: { id },
            body: { fileName: file.name, size: file.size },
          });
      if (resume && auth.videoId !== existing.videoId)
        throw new Error(pick(['视频已更换', 'Video was replaced']));
      if (auth.provider === 'MOCK') {
        await request('post', `${base}/{id}/video/refresh`, { keys: { id } }).catch(() => {});
        setProgress(100);
        setStatus(
          pick([
            '已生成演示视频记录并同步就绪状态（未上传至外部云端）。',
            'Demo video record created and refreshed to ready.',
          ]),
        );
      } else if (auth.provider === 'ALIYUN') {
        if (resumable.current?.videoId !== auth.videoId)
          resumable.current = {
            videoId: auth.videoId,
            fileName: file.name,
            size: file.size,
            mtime: file.lastModified,
          };
        const { default: Client } = await import('ali-oss');
        const address = decode(auth.uploadAddress),
          token = decode(auth.uploadAuth);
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
              {
                keys: { id },
              },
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
        await client.multipartUpload(address.FileName, file, {
          checkpoint: resumable.current.checkpoint,
          progress: async (fraction: number, checkpoint: OSS.Checkpoint) => {
            if (resumable.current) resumable.current.checkpoint = checkpoint;
            setProgress(Math.round(fraction * 100));
          },
        });
        resumable.current = null;
        setStatus(
          pick(['视频已上传，正在等待服务商转码。', 'Upload received. Waiting for transcoding.']),
        );
      } else throw new Error(pick(['无法识别的视频服务商', 'Unsupported video provider']));
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setPending(false);
      onPending?.(false);
      await cache.invalidateQueries({ queryKey: ['desk'] });
    }
  }
  const picker = (replace: boolean, text: string) => (
    <label>
      {text}
      <input
        aria-label={text}
        type="file"
        accept="video/*"
        disabled={pending}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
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
              onOk: () => upload(f, true),
            });
          else void upload(f, replace);
        }}
      />
    </label>
  );
  return (
    <Space wrap>
      {can(permission) && (
        <>
          {video.status === 'UPLOADING' &&
            picker(false, pick(['续传原文件', 'Resume original upload']))}
          {picker(
            true,
            video.videoId ? pick(['替换视频', 'Replace video']) : pick(['添加视频', 'Add video']),
          )}
          <Button
            disabled={pending || !video.videoId}
            onClick={async () => {
              try {
                await request('post', `${base}/{id}/video/refresh`, { keys: { id } });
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
      {pending && <Progress size="small" percent={progress} />}
      <span role="status">{status}</span>
    </Space>
  );
}
