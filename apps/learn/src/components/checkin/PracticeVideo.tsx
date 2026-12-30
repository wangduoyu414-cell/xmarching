'use client';

import { useMediaSource } from '@/components/review/useMediaSource';
import { previewFile } from '@/lib/media-budget';

import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { PlayCircle, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Section } from '@/components/States';
import { api, call, errorText } from '@/lib/client';
import {
  type CheckIn,
  type Scope,
  checkInErrorText,
  dayLabel,
  inScope,
  useCheckIn,
} from '@/lib/checkin';
import { baseType, MAX_VIDEO_BYTES, UploadError, uploadMedia } from '@/lib/homework';
import { submissionLifetime } from '@/lib/submission-attempt';

const types = ['video/mp4', 'video/quicktime', 'video/webm'];

export function PracticeVideo({
  userId,
  scope,
  scopes,
  today,
  onCheckedIn,
  onUploading,
}: {
  userId: string;
  scope?: Scope;
  scopes: Scope[];
  today: string;
  onCheckedIn: (row: CheckIn) => void;
  onUploading: (pending: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const uploaded = useRef<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState(0);
  const [lifetime] = useState(submissionLifetime);
  useEffect(() => {
    lifetime.start();
    return lifetime.stop;
  }, [lifetime]);
  const preview = useRef<HTMLVideoElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const video = preview.current;
    if (!file || !video) return;
    const release = previewFile(video, file);
    actions.current?.scrollIntoView({ block: 'nearest' });
    return release;
  }, [file]);
  const checkIn = useCheckIn(onCheckedIn);
  const upload = useMutation({
    onMutate: () => onUploading(true),
    mutationFn: async (video: File) => {
      const assertUser = async () => {
        if (!lifetime.active()) throw new Error();
        const current = await call(() => api.GET('/api/v1/me', { cache: 'no-store' }));
        if (!lifetime.active() || current.id !== userId)
          throw new Error('登录账号已变化，请刷新后重试。');
      };
      uploaded.current ??= await uploadMedia(
        video,
        video.name,
        setProgress,
        'PRACTICE_VIDEO',
        undefined,
        assertUser,
      );
      await assertUser();
      return checkIn.mutateAsync({
        method: 'MANUAL',
        completion: 100,
        date: today,
        practiceVideoId: uploaded.current,
        ...(scope?.type === 'TEAM' ? { teamId: scope.id } : {}),
        ...(scope?.type === 'CAMP' ? { campId: scope.id } : {}),
      });
    },
    onSuccess: () => {
      uploaded.current = null;
      setFile(null);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'FILE_NOT_READY') uploaded.current = null;
    },
    onSettled: () => {
      setProgress(0);
      onUploading(false);
    },
  });
  function select(next: File | null) {
    upload.reset();
    uploaded.current = null;
    const problem = !next
      ? ''
      : !next.size || !types.includes(baseType(next.type))
        ? '请选择 MP4、MOV 或 WebM 格式的演奏视频。'
        : next.size > MAX_VIDEO_BYTES
          ? '视频超过 1 GB，请裁剪或压缩后重新选择。'
          : '';
    setMessage(problem);
    setFile(problem ? null : next);
  }
  return (
    <Section title="自我提升训练" more={<span className="text-sm text-muted">视频仅本人可见</span>}>
      <div className="card-flat px-4 py-4">
        <p className="break-words text-[0.9375rem] font-semibold">
          打卡范围 · {scope?.name ?? '自学'}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          支持 MP4、MOV、WebM，<span className="whitespace-nowrap">清晰度不限。</span>
          <span className="whitespace-nowrap">每段不超过 1 GB。</span>
        </p>
        <input
          type="file"
          ref={input}
          hidden
          accept={types.join(',')}
          aria-label="选择演奏视频"
          disabled={upload.isPending}
          onChange={(event) => {
            const next = event.target.files?.[0];
            event.target.value = '';
            if (next) select(next);
          }}
        />
        {file && (
          <div className="mt-3 max-w-lg">
            <video
              ref={preview}
              controls
              playsInline
              preload="metadata"
              className="h-[min(36dvh,18rem)] w-full rounded-[4px] bg-navy-deep"
              aria-label="演奏视频预览"
            />
            <p className="mt-1 truncate text-sm text-muted">
              {file.name} · {(file.size / 1024 ** 2).toFixed(1)} MB
            </p>
          </div>
        )}
        <div
          ref={actions}
          className="mt-4 flex scroll-mb-28 flex-wrap items-center gap-3 lg:scroll-mb-4"
        >
          {!file ? (
            <button type="button" className="btn btn-ghost" onClick={() => input.current?.click()}>
              <Video aria-hidden="true" className="size-5" />
              选择演奏视频
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={upload.isPending}
                className="btn btn-navy"
                onClick={() => upload.mutate(file)}
              >
                {upload.isPending
                  ? progress >= 1 || checkIn.isPending
                    ? '正在保存…'
                    : '上传中 ' + Math.round(progress * 100) + '%'
                  : '上传并打卡'}
              </button>
              <button
                type="button"
                disabled={upload.isPending}
                className="btn btn-ghost"
                onClick={() => select(null)}
              >
                移除视频
              </button>
            </>
          )}
        </div>
        {upload.isPending && (
          <div
            role="progressbar"
            aria-label="视频上传进度"
            aria-valuenow={Math.round(progress * 100)}
            className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface"
          >
            <div
              className="h-full bg-navy transition-[width]"
              style={{ width: Math.round(progress * 100) + '%' }}
            />
          </div>
        )}
        {(message || upload.isError) && (
          <p role="alert" className="mt-2 text-sm text-zhu-text">
            {message ||
              (upload.error instanceof UploadError
                ? '上传中断，请检查网络后重试。'
                : checkInErrorText(upload.error))}
          </p>
        )}
        <PracticeHistory userId={userId} scopes={scopes} />
      </div>
    </Section>
  );
}

function PracticeHistory({ userId, scopes }: { userId: string; scopes: Scope[] }) {
  const history = useInfiniteQuery({
    queryKey: ['check-ins', 'practice', userId],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      call(() =>
        api.GET('/api/v1/me/check-ins', {
          params: { query: { practiceOnly: 'true', page: pageParam, pageSize: 5 } },
          signal,
          cache: 'no-store',
        }),
      ),
    getNextPageParam: (page) =>
      page.page * page.pageSize < page.total ? page.page + 1 : undefined,
  });
  const play = useMutation({
    mutationFn: (fileId: string) =>
      call(() =>
        api.GET('/api/v1/files/{fileId}/url', {
          params: { path: { fileId } },
          cache: 'no-store',
        }),
      ),
  });
  if (history.isError)
    return (
      <button
        type="button"
        className="mt-3 text-sm underline"
        onClick={() => void history.refetch()}
      >
        练习记录加载失败，重新加载
      </button>
    );
  if (!history.data?.pages[0]?.total) return null;
  return (
    <div className="mt-4 border-t border-line pt-3">
      <h3 className="text-sm font-semibold">我的演奏视频</h3>
      {history.data.pages
        .flatMap((page) => page.items)
        .map((row) => {
          const label =
            scopes.find((s) => inScope(row, s))?.name ??
            (row.teamId ? '乐团' : inScope(row, undefined) ? '自学' : '学习营');
          return row.practiceVideoIds?.map((id, index, ids) => (
            <div key={id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-2 text-left text-sm text-navy"
                aria-expanded={play.variables === id && play.isSuccess}
                onClick={() =>
                  play.variables === id && play.isSuccess ? play.reset() : play.mutate(id)
                }
              >
                <PlayCircle className="size-5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 py-1">
                  <span className="font-semibold">
                    {dayLabel(row.date)}
                    {ids.length > 1 && ' · 第 ' + (ids.length - index) + ' 段'}
                  </span>
                  <span className="block truncate text-caption text-muted sm:ml-3 sm:inline">
                    {label}
                  </span>
                </span>
                {play.variables === id && play.isPending
                  ? '加载中…'
                  : play.variables === id && play.isSuccess
                    ? '收起'
                    : '回看'}
              </button>
              {play.variables === id && play.isSuccess && <PracticePlayback url={play.data.url} />}
              {play.variables === id && play.isError && (
                <p role="alert" className="text-sm text-zhu-text">
                  {errorText(play.error)}
                </p>
              )}
            </div>
          ));
        })}
      {history.hasNextPage && (
        <button
          type="button"
          disabled={history.isFetchingNextPage}
          className="btn btn-ghost mt-2"
          onClick={() => void history.fetchNextPage()}
        >
          查看更早的记录
        </button>
      )}
    </div>
  );
}

function PracticePlayback({ url }: { url: string }) {
  const [element, setElement] = useState<HTMLVideoElement | null>(null);
  const [failed, setFailed] = useState(false);
  useMediaSource(element, { url });
  return (
    <>
      <video
        ref={setElement}
        controls
        playsInline
        preload="metadata"
        aria-label="回看演奏视频"
        onError={() => setFailed(true)}
        onLoadedMetadata={() => setFailed(false)}
        className="max-h-[50dvh] w-full rounded-[4px] bg-navy-deep"
      />
      {failed && (
        <p role="alert" className="mt-2 text-sm text-zhu-text">
          视频暂时无法播放，请收起后重新打开。
        </p>
      )}
    </>
  );
}
