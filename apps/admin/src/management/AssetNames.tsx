import { Alert, Button, Modal, Space, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import {
  chooseTaskFolder,
  supportsTaskFolder,
  watchLocalBatch,
  writeLocalBatch,
} from '@xmarching/community-ui/local-batch';
import { useI18n } from '../i18n';
import { applyNames, nameJob, readNames } from './asset-names';
import type { AssetPurpose } from './asset-queue';

type Selection = Parameters<typeof nameJob>[0];

export function AssetNames({
  entries,
  purpose,
  onChange,
}: {
  entries: Selection;
  purpose: AssetPurpose;
  onChange: (rows: Selection) => void;
}) {
  const { pick } = useI18n();
  const [batch, setBatch] = useState<{ job: ReturnType<typeof nameJob>; snapshot: Selection }>();
  const [preview, setPreview] = useState<{ names: string[]; text: string }>();
  const [folder, setFolder] = useState<FileSystemDirectoryHandle>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const job = batch?.job;
  const title = pick(['批量命名', 'Batch names']);

  useEffect(() => {
    if (!folder || !job || preview) return;
    return watchLocalBatch(
      folder,
      job,
      'names.json',
      (text, b, now) => ({ text, names: readNames(text, b, now) }),
      setPreview,
      (message) => {
        setFolder(undefined);
        setError(message);
      },
    );
  }, [folder, job, preview]);
  function close() {
    setBatch(undefined);
    setPreview(undefined);
    setFolder(undefined);
    setError('');
  }
  async function connect() {
    if (!job) return;
    setBusy(true);
    setError('');
    try {
      setFolder(await writeLocalBatch(await chooseTaskFolder(), job, 'assets.json'));
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setError(
          pick([
            '文件夹授权失败，可手动导出清单。',
            'Folder unavailable. Download the list instead.',
          ]),
        );
    } finally {
      setBusy(false);
    }
  }
  async function load(file: File) {
    if (!job) return;
    setBusy(true);
    setError('');
    setFolder(undefined);
    try {
      if (file.size > 65536) throw new Error('建议文件过大。');
      const text = await file.text();
      setPreview({ text, names: readNames(text, job, Date.now()) });
    } catch (error) {
      setError(error instanceof Error ? error.message : '读取失败。');
    } finally {
      setBusy(false);
    }
  }
  function apply() {
    if (!batch || !preview) return;
    try {
      onChange(applyNames(entries, batch.snapshot, batch.job, preview.text, Date.now()));
      close();
    } catch (error) {
      setError(error instanceof Error ? error.message : '名称未应用。');
    }
  }
  const download = () => {
    if (!job) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(job)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'assets-' + job.batch.slice(0, 8) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <>
      <Button
        onClick={() => setBatch({ job: nameJob(entries, purpose, Date.now()), snapshot: entries })}
      >
        {title}
      </Button>
      <Modal
        centered
        styles={{
          body: { maxHeight: 'calc(100dvh - 148px)', overflowY: 'auto', overflowWrap: 'anywhere' },
        }}
        title={title}
        open={!!job}
        onCancel={close}
        closable={!busy}
        keyboard={!busy}
        maskClosable={!busy}
        onOk={apply}
        okText={pick(['应用到队列', 'Apply to queue'])}
        okButtonProps={{ disabled: !preview || busy }}
        cancelButtonProps={{ disabled: busy }}
        width={580}
      >
        <Typography.Paragraph>
          {pick([
            `用本机 Agent 为 ${entries.length} 项公开素材命名。清单仅含批次、有效期、用途、行号和扩展名，30 分钟内有效。原文件留在本机，核对后另行确认上传。`,
            `Name ${entries.length} public assets locally. The list includes only the batch, expiry, purpose, row and extension. Valid for 30 minutes. Confirm uploads separately.`,
          ])}
        </Typography.Paragraph>
        {error && <Alert type="warning" showIcon message={error} />}
        {preview ? (
          <>
            <ol className="asset-names">
              {preview.names.map((name, i) => (
                <li key={entries[i].key}>
                  <span>
                    {entries[i].file.name} <span aria-hidden="true">→</span>
                  </span>
                  <strong>{name}</strong>
                </li>
              ))}
            </ol>
            <Button
              onClick={() => {
                setPreview(undefined);
                setFolder(undefined);
                setError('');
              }}
            >
              {pick(['重新载入', 'Load again'])}
            </Button>
          </>
        ) : (
          <>
            <Typography.Paragraph>
              {pick([
                '请让本机 Agent 用 xmarching-media 读取清单，按选取顺序和指定前缀生成 names.json。',
                'Ask xmarching-media to create names.json in selection order using your prefix.',
              ])}
            </Typography.Paragraph>
            <Space wrap>
              {supportsTaskFolder() && !folder && (
                <Button disabled={busy} onClick={() => void connect()}>
                  {pick(['选择本机工作文件夹', 'Choose work folder'])}
                </Button>
              )}
              <Button disabled={busy} onClick={download}>
                {pick(['导出清单', 'Export list'])}
              </Button>
              <Button disabled={busy} onClick={() => input.current?.click()}>
                {pick(['载入名称建议', 'Load names'])}
              </Button>
              <input
                hidden
                ref={input}
                type="file"
                accept=".json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void load(file);
                }}
              />
            </Space>
            {folder && (
              <p role="status" className="asset-folder">
                {pick(['等待名称建议', 'Waiting for names'])} · {folder.name}/assets.json
              </p>
            )}
          </>
        )}
      </Modal>
    </>
  );
}
