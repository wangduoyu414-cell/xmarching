import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { CheckCircleOutlined, FilePdfOutlined, UploadOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { useImageCrop } from '@xmarching/image-editor';
import { Button, Pagination, Popconfirm, Progress, Select, Tag } from 'antd';
import { call, client } from '../api';
import { completeUpload, uploadFile } from '../content/content';
import { imageAccept } from '../content/ImageUpload';
import { useResourceActivity } from './ResourceLeave';
import { useI18n, type Bilingual } from '../i18n';
import { AssetThumbnail } from './AssetThumbnail';
import { AssetNames } from './AssetNames';
import { nameable } from './asset-names';
import {
  assetEntry,
  attemptEntries,
  byteLabel,
  pauseAfterFailure,
  queueStats,
  savedAsset,
  uploadFailure,
  type AssetEntry,
  type AssetPurpose,
  type UploadIssue,
  type UploadPhase,
} from './asset-queue';
import './assets.css';

const pageSize = 6;
const uploadTimeout = 180_000;
const purposes: Record<AssetPurpose, Bilingual> = {
  CONTENT_IMAGE: ['内容图片', 'Content image'],
  BANNER_IMAGE: ['轮播图片', 'Banner image'],
  QR_CODE: ['客服二维码', 'QR code'],
  DOCUMENT: ['文档', 'Document'],
};
const labels: Record<UploadPhase, Bilingual> = {
  ready: ['待上传', 'Queued'],
  invalid: ['需修正', 'Invalid'],
  signing: ['检查权限与大小', 'Checking limits'],
  sending: ['传输中', 'Uploading'],
  verifying: ['核验中', 'Verifying'],
  failed: ['未完成', 'Incomplete'],
  done: ['已入库', 'Saved'],
};
const issues: Record<UploadIssue, Bilingual> = {
  empty: ['文件为空，请更换文件。', 'The file is empty. Replace it.'],
  name: ['请使用 1 至 255 个字符的文件名。', 'Use a name with 1 to 255 characters.'],
  type: [
    '文件格式或内容不符合当前用途，请更换文件。',
    'Replace this file with a supported type for this purpose.',
  ],
  size: [
    '文件超过当前用途的大小限制，请缩小后再试。',
    'This file exceeds the size limit. Reduce it before retrying.',
  ],
  access: ['上传权限已变化，请核对登录状态和权限。', 'Check your sign-in and upload permissions.'],
  storage: [
    '文件存储服务拒绝了本次上传，已暂停。重试时会重新申请上传凭证。',
    'Storage rejected this upload. Uploads paused. Retrying will request a new upload permit.',
  ],
  cancelled: ['已中止当前上传，可重试此项。', 'Upload cancelled. You can retry this file.'],
  timeout: [
    '上传超时，已暂停。请检查连接后重试。',
    'Upload timed out. Check the connection and retry.',
  ],
  network: ['上传未完成，请检查连接后重试。', 'Check the connection and retry.'],
  limited: ['上传过于频繁，已暂停。请稍后重试。', 'Uploads paused. Wait a moment before retrying.'],
  uncertain: [
    '尚未收到入库确认。重试会先核对这份文件。',
    'No confirmation received. Retrying will check this file first.',
  ],
};

function FilePreview({ entry }: { entry: AssetEntry }) {
  if ('savedId' in entry.file) return <CheckCircleOutlined />;
  if (entry.file.type === 'application/pdf') return <FilePdfOutlined />;
  return entry.phase === 'invalid' ? null : <AssetThumbnail source={entry.file} alt="" />;
}

async function verifyAgain(fileId: string, file: File, purpose: AssetPurpose, signal: AbortSignal) {
  const isSaved = async () => {
    for (let page = 1; ; page++) {
      signal.throwIfAborted();
      const result = await call(
        () =>
          client.GET('/api/admin/v1/files', {
            signal,
            cache: 'no-store',
            params: { query: { q: file.name, purpose, page, pageSize: 100 } },
          }),
        signal,
      );
      if (result.items.some((saved) => saved.id === fileId && saved.status === 'READY'))
        return true;
      if (!result.items.length || page * 100 >= result.total) return false;
    }
  };
  if (await isSaved()) return fileId;
  try {
    return (await completeUpload(fileId, signal)).id;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'FILE_NOT_READY' && (await isSaved()))
      return fileId;
    throw error;
  }
}

function useAssetTransfer(
  purpose: AssetPurpose,
  setEntries: Dispatch<SetStateAction<AssetEntry[]>>,
  setPage: Dispatch<SetStateAction<number>>,
) {
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const locked = useRef(false);
  const stop = useRef(false);
  const transferController = useRef<AbortController | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      stop.current = true;
      transferController.current?.abort();
    };
  }, []);
  const update = (key: number, patch: Partial<AssetEntry>) => {
    if (live.current)
      setEntries((current) =>
        current.map((entry) => (entry.key === key ? { ...entry, ...patch } : entry)),
      );
  };
  const upload = (batch: AssetEntry[], retry: boolean) => {
    const queue = new Map(attemptEntries(batch, retry).map((item) => [item.key, item]));
    if (locked.current || !queue.size) return;
    const pages = new Map(batch.map((entry, i) => [entry.key, Math.floor(i / pageSize) + 1]));
    const invalid = batch.find((item) => item.phase === 'invalid');
    return transfer(queue, pages, invalid && pages.get(invalid.key));
  };
  const transfer = async (
    queue: Map<number, AssetEntry & { file: File }>,
    pages: Map<number, number>,
    invalidPage?: number,
  ) => {
    locked.current = true;
    stop.current = false;
    setStopping(false);
    setBusy(true);
    let changed = false;
    let firstFailure: number | undefined;
    try {
      for (const entry of queue.values()) {
        if (stop.current || !live.current) break;
        const { key, file } = entry;
        queue.delete(key);
        const currentPage = pages.get(key) ?? 1;
        if (live.current) setPage(currentPage);
        let { verificationId, resume } = entry;
        const controller = new AbortController();
        const { signal } = controller;
        transferController.current = controller;
        const timeout = window.setTimeout(
          () => controller.abort(new DOMException('Upload timed out', 'TimeoutError')),
          uploadTimeout,
        );
        update(key, { phase: verificationId ? 'verifying' : 'signing', issue: undefined });
        try {
          const savedId = verificationId
            ? await verifyAgain(verificationId, file, purpose, signal)
            : (
                await uploadFile(file, purpose, {
                  signal,
                  resume,
                  sending: (policy) => {
                    resume = policy;
                    update(key, { phase: 'sending' });
                  },
                  verifying: (id) => {
                    resume = undefined;
                    verificationId = id;
                    update(key, { phase: 'verifying', resume: undefined });
                  },
                })
              ).id;
          changed = true;
          update(key, savedAsset(entry, savedId));
        } catch (error) {
          firstFailure ??= currentPage;
          const failure = uploadFailure(error, signal, verificationId, resume);
          update(key, failure);
          if (pauseAfterFailure(failure.issue, signal)) break;
        } finally {
          window.clearTimeout(timeout);
          transferController.current = null;
        }
      }
      if (changed && live.current)
        void Promise.all([
          cache.invalidateQueries({ queryKey: ['desk', 'files'] }),
          cache.invalidateQueries({ queryKey: ['desk-asset-options', purpose] }),
        ]);
    } finally {
      locked.current = false;
      if (live.current) {
        if (firstFailure) setPage(firstFailure);
        else if (invalidPage) setPage(invalidPage);
        setBusy(false);
        setStopping(false);
      }
    }
  };
  function pause(cancelCurrent: boolean) {
    stop.current = true;
    setStopping(true);
    if (cancelCurrent) transferController.current?.abort();
  }
  return { busy, stopping, locked, live, upload, update, pause };
}

export function AssetUploads() {
  const { pick, locale } = useI18n();
  const [purpose, setPurpose] = useState<AssetPurpose>('CONTENT_IMAGE');
  const [entries, setEntries] = useState<AssetEntry[]>([]);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const { busy, stopping, locked, live, upload, update, pause } = useAssetTransfer(
    purpose,
    setEntries,
    setPage,
  );
  const nextKey = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const replace = useRef<HTMLInputElement>(null);
  const replacement = useRef<number | null>(null);
  const crop = useImageCrop(locale, 'admin');
  const { done, failed, invalid, total, processed, ready } = queueStats(entries);
  const pending = total > done;
  const shownPage = Math.min(page, Math.ceil(total / pageSize)) || 1;
  const visible = entries.slice((shownPage - 1) * pageSize, shownPage * pageSize);
  const accept = purpose === 'DOCUMENT' ? '.pdf' : imageAccept(purpose);
  useResourceActivity(busy || editing ? 'busy' : pending ? 'dirty' : 'idle');
  const edit = async (entry: AssetEntry, uploadImmediately: boolean) => {
    if (locked.current || editing || 'savedId' in entry.file) return;
    setEditing(true);
    try {
      const changed = await crop.editFile(entry.file, {
        qr: purpose === 'QR_CODE',
        labels: uploadImmediately
          ? {
              title: pick(['上传公开图片', 'Upload public image']),
              original: pick(['上传原图', 'Upload original']),
              apply: pick(['裁剪并上传', 'Crop & upload']),
            }
          : undefined,
      });
      if (changed && live.current) return assetEntry(entry.key, changed, purpose);
    } finally {
      if (live.current) setEditing(false);
    }
  };
  const choose = async (files: File[]) => {
    if (!files.length || busy || editing) return;
    const additions = files.map((file) => assetEntry(++nextKey.current, file, purpose));
    if (!pending && additions.length === 1 && additions[0].phase === 'ready') {
      const entry = purpose === 'DOCUMENT' ? additions[0] : await edit(additions[0], true);
      if (!entry || !live.current) return;
      setEntries([entry]);
      await upload([entry], false);
      return;
    }
    setPage(pending ? Math.floor(entries.length / pageSize) + 1 : 1);
    setEntries(pending ? [...entries, ...additions] : additions);
  };
  const lockedUI = busy || editing;
  return (
    <section className="asset-upload">
      {crop.dialog}
      <div className="asset-upload-actions">
        <Select
          disabled={lockedUI || pending}
          aria-label={pick(['文件用途', 'File purpose'])}
          value={purpose}
          onChange={(value) => {
            setEntries([]);
            setPurpose(value);
          }}
          options={Object.entries(purposes).map(([value, name]) => ({ value, label: pick(name) }))}
        />
        <Button
          type="primary"
          icon={<UploadOutlined />}
          disabled={lockedUI}
          onClick={() => input.current?.click()}
        >
          {pending ? pick(['继续添加', 'Add files']) : pick(['上传素材', 'Upload files'])}
        </Button>
        <input
          hidden
          aria-label={pick(['选择上传素材', 'Choose files'])}
          ref={input}
          multiple
          accept={accept}
          type="file"
          disabled={lockedUI}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            void choose(files);
          }}
        />
        {entries.some((entry) => entry.issue && !entry.verificationId) && (
          <input
            hidden
            aria-label={pick(['选择替换文件', 'Choose replacement'])}
            ref={replace}
            accept={accept}
            type="file"
            disabled={lockedUI}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file && replacement.current !== null && !lockedUI) {
                const selected = assetEntry(replacement.current, file, purpose);
                update(selected.key, selected);
              }
            }}
          />
        )}
        {!lockedUI && nameable(entries) && (
          <AssetNames purpose={purpose} entries={entries} onChange={setEntries} />
        )}
        <span className="admin-meta">
          {purpose === 'DOCUMENT'
            ? pick([
                '可多选公开 PDF，请勿上传私密资料。',
                'Choose one or more public PDFs. Exclude private material.',
              ])
            : pick([
                '可多选公开图片，上传前可逐张裁切。',
                'Select public images together. Crop each before upload if needed.',
              ])}
        </span>
      </div>
      {total > 0 && (
        <div className="asset-queue">
          <div className="asset-queue-head">
            <strong role="status">
              {pick([
                `已入库 ${done} / ${total} · 待上传 ${ready} · 需修正 ${invalid} · 未完成 ${failed}`,
                `${done} of ${total} saved · ${ready} queued · ${invalid} invalid · ${failed} incomplete`,
              ])}
            </strong>
            {busy ? (
              <>
                <Button disabled={stopping} onClick={() => pause(false)}>
                  {stopping
                    ? pick(['本项完成后暂停', 'Pausing after this file'])
                    : pick(['暂停后续上传', 'Pause after this file'])}
                </Button>
                <Button onClick={() => pause(true)}>
                  {entries.some((e) => e.phase === 'verifying')
                    ? pick(['停止等待并暂停', 'Stop waiting and pause'])
                    : pick(['中止当前项并暂停', 'Cancel file and pause'])}
                </Button>
              </>
            ) : (
              <>
                {ready > 0 && (
                  <Button
                    type="primary"
                    disabled={editing}
                    onClick={() => void upload(entries, false)}
                  >
                    {pick([`确认上传 ${ready} 项`, `Upload ${ready} queued`])}
                  </Button>
                )}
                {failed > 0 && (
                  <Button disabled={editing} onClick={() => void upload(entries, true)}>
                    {pick([`只重试失败的 ${failed} 项`, `Retry ${failed} incomplete`])}
                  </Button>
                )}
                {pending ? (
                  <Popconfirm
                    title={pick([
                      '清空本次队列？已入库素材会保留。',
                      'Clear this queue? Saved files will remain.',
                    ])}
                    onConfirm={() => setEntries([])}
                  >
                    <Button disabled={editing}>{pick(['清空队列', 'Clear queue'])}</Button>
                  </Popconfirm>
                ) : (
                  <Button onClick={() => setEntries([])}>{pick(['完成', 'Done'])}</Button>
                )}
              </>
            )}
          </div>
          <Progress
            percent={Math.floor((processed / total) * 100)}
            success={{ percent: Math.floor((done / total) * 100) }}
            strokeColor={failed || invalid ? '#ad7b24' : undefined}
            showInfo={false}
            size="small"
          />
          <ol key={shownPage} start={(shownPage - 1) * pageSize + 1}>
            {visible.map((entry) => (
              <li key={entry.key}>
                <FilePreview entry={entry} />
                <div>
                  <strong>{entry.file.name}</strong>
                  <div className="admin-meta">
                    {byteLabel(entry.file.size)} · {pick(purposes[purpose])}
                    {'savedId' in entry.file && (
                      <span title={entry.file.savedId}> · ID …{entry.file.savedId.slice(-8)}</span>
                    )}
                  </div>
                  {entry.issue && <div className="asset-issue">{pick(issues[entry.issue])}</div>}
                </div>
                <Tag
                  color={entry.phase === 'done' ? 'success' : entry.issue ? 'warning' : 'default'}
                >
                  {pick(labels[entry.phase])}
                </Tag>
                {!lockedUI && entry.phase !== 'done' && (
                  <div className="asset-row-actions">
                    {purpose !== 'DOCUMENT' &&
                      !entry.verificationId &&
                      (entry.phase !== 'invalid' || entry.issue === 'size') && (
                        <Button
                          type="link"
                          onClick={() =>
                            void edit(entry, false).then((next) => {
                              if (next) update(next.key, next);
                            })
                          }
                        >
                          {pick(['裁切', 'Crop'])}
                        </Button>
                      )}
                    {entry.issue && !entry.verificationId && (
                      <Button
                        type="link"
                        onClick={() => {
                          replacement.current = entry.key;
                          replace.current?.click();
                        }}
                      >
                        {pick(['替换', 'Replace'])}
                      </Button>
                    )}
                    <Button
                      type="text"
                      onClick={() => setEntries(entries.filter((e) => e.key !== entry.key))}
                    >
                      {pick(['移出队列', 'Remove'])}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ol>
          {total > pageSize && (
            <Pagination
              simple
              disabled={lockedUI}
              current={shownPage}
              pageSize={pageSize}
              total={total}
              onChange={setPage}
              showSizeChanger={false}
            />
          )}
        </div>
      )}
    </section>
  );
}
