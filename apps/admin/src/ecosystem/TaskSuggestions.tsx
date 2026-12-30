import { Alert, Button, List, Modal, Space, Tag, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import type { components } from '@xmarching/api-types';
import { exportSelection, readSuggestion, verifySelection } from './task-suggestions';
import { chooseTaskFolder, supportsTaskFolder, watchBatch, writeBatch } from './task-folder';

type Task = components['schemas']['OpsTaskDto'];
type Props = {
  tasks: Task[];
  onSelect: (items: Task[]) => void;
  refresh: () => Promise<Task[]>;
};

function download(job: ReturnType<typeof exportSelection>) {
  const file = new Blob([JSON.stringify(job)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'inbox-' + job.batch.slice(0, 8) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function TaskSuggestions(props: Props) {
  const selection = props.tasks.map((task) => task.id + '/' + task.version).join(',');
  return <SuggestionDialog key={selection} {...props} />;
}

function SuggestionDialog({ tasks, onSelect, refresh }: Props) {
  const [open, setOpen] = useState(false);
  const [job, setJob] = useState<ReturnType<typeof exportSelection>>();
  const [rows, setRows] = useState<number[]>();
  const [busy, setBusy] = useState(false);
  const [folder, setFolder] = useState<FileSystemDirectoryHandle>();
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (!folder || !open || !job || rows || busy) return;
    return watchBatch(folder, job, setRows, (message) => {
      setFolder(undefined);
      setError(message);
    });
  }, [busy, folder, job, open, rows]);

  function close() {
    setOpen(false);
    setFolder(undefined);
    setRows(undefined);
    setJob(undefined);
    setError('');
  }
  async function connect() {
    setBusy(true);
    setError('');
    try {
      const directory = await chooseTaskFolder();
      if (!active.current) return;
      const current = await refresh();
      if (!active.current) return;
      const confirmed = verifySelection(
        tasks,
        current,
        tasks.map((_, i) => i + 1),
      );
      const batch = exportSelection(confirmed, Date.now());
      const target = await writeBatch(directory, batch);
      if (!active.current) return;
      setRows(undefined);
      setJob(batch);
      setFolder(target);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setError(
        error instanceof DOMException
          ? '文件夹不可用，可改用导出清单。'
          : error instanceof Error
            ? error.message
            : '未连接，请重试。',
      );
    } finally {
      setBusy(false);
    }
  }
  function start() {
    const selection = exportSelection(tasks, Date.now());
    download(selection);
    setFolder(undefined);
    setRows(undefined);
    setJob(selection);
    setError('');
  }
  async function load(file: File) {
    if (!job) return;
    setFolder(undefined);
    setError('');
    setRows(undefined);
    if (file.size > 65536) {
      setError('建议文件过大，请选择本批整理生成的 JSON 文件。');
      return;
    }
    setBusy(true);
    try {
      const text = await file.text();
      setRows(readSuggestion(text, job, Date.now()));
    } catch (e) {
      setError(e instanceof Error ? e.message : '文件读取失败，请重试。');
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!job || !rows?.length || busy) return;
    setBusy(true);
    setError('');
    try {
      const current = await refresh().catch(() => {
        throw new Error('待办刷新失败，请重新核对待办。');
      });
      if (!active.current) return;
      if (Date.now() >= Date.parse(job.expiresAt)) throw new Error('本批清单已过期，请重新导出。');
      const selected = verifySelection(tasks, current, rows);
      onSelect(selected);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : '清单核对失败。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button onClick={() => setOpen(true)}>本机整理</Button>
      <Modal
        open={open}
        title={'本机整理 · 已选 ' + tasks.length + ' 项'}
        onCancel={close}
        maskClosable={!busy}
        closable={!busy}
        keyboard={!busy}
        cancelButtonProps={{ disabled: busy }}
        onOk={() => void apply()}
        confirmLoading={busy}
        okButtonProps={{ disabled: !rows?.length }}
        okText="应用勾选"
        cancelText="返回待办"
      >
        <Typography.Paragraph>
          清单只含本批行号、来源、状态、优先级和时限。标题、人员和业务编号留在网站。
        </Typography.Paragraph>
        <Space wrap>
          {supportsTaskFolder() && (
            <Button disabled={busy} onClick={() => void connect()}>
              选择本机工作文件夹
            </Button>
          )}
          <Button onClick={start} disabled={busy} type={job ? 'default' : 'primary'}>
            {job ? '重新导出' : '导出清单'}
          </Button>
          <input
            hidden
            type="file"
            accept=".json,application/json"
            ref={input}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void load(file);
            }}
          />
          <Button disabled={!job || busy} onClick={() => input.current?.click()}>
            载入建议
          </Button>
        </Space>
        {folder && job ? (
          <div style={{ marginBlock: 12 }}>
            <Typography.Paragraph type="secondary">
              {rows
                ? '已收到本批建议，自动读取已停止。'
                : '请把下方说明交给本机 Agent。返回此页时自动读取建议，核对后再应用。'}
            </Typography.Paragraph>
            {!rows && (
              <Typography.Paragraph copyable style={{ overflowWrap: 'anywhere' }}>
                {`请使用 $xmarching-inbox 处理工作文件夹中 ${folder.name}/inbox.json，按我指定的条件筛选，将勾选建议写入同一批次目录的 selection.json。仅处理本批清单，等待我在网站确认。`}
              </Typography.Paragraph>
            )}
            <Button type="link" size="small" onClick={() => setFolder(undefined)}>
              断开文件夹
            </Button>
          </div>
        ) : (
          <Typography.Paragraph type="secondary" style={{ marginBlock: 12 }}>
            请本机 Agent 使用{' '}
            <Typography.Text code copyable>
              $xmarching-inbox
            </Typography.Text>{' '}
            整理这份清单，载入生成的建议文件。清单 30
            分钟内有效，关闭窗口、改变勾选或重新导出后请使用新清单。
            {supportsTaskFolder() &&
              '也可选择专用空文件夹，授权本页读写。网站只在新建的批次子目录写入清单、读取建议。'}
          </Typography.Paragraph>
        )}
        {job && (
          <Typography.Paragraph>
            本批 {job.batch.slice(0, 8)} · {new Date(job.expiresAt).toLocaleTimeString()}{' '}
            前载入并应用
          </Typography.Paragraph>
        )}
        {error && <Alert showIcon type="error" message={error} role="alert" />}
        {rows &&
          (rows.length === 0 ? (
            <Alert showIcon type="info" message="没有符合条件的事项，保留当前勾选。" />
          ) : (
            <List
              size="small"
              dataSource={rows}
              header={
                <strong>
                  保留 {rows.length} 项，取消勾选 {tasks.length - rows.length} 项
                </strong>
              }
              footer="应用时将重新核对权限和版本。后续处理仍需单独确认。"
              renderItem={(row) => (
                <List.Item>
                  <Space align="start">
                    <Tag>第 {row} 行</Tag>
                    <Typography.Text style={{ overflowWrap: 'anywhere' }}>
                      {tasks[row - 1].title}
                    </Typography.Text>
                  </Space>
                </List.Item>
              )}
            />
          ))}
      </Modal>
    </>
  );
}
