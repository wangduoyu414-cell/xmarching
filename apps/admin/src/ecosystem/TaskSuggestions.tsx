import { Alert, Button, List, Modal, Space, Tag, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import type { components } from '@xmarching/api-types';
import { exportSelection, readSuggestion, verifySelection } from './task-suggestions';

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
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  function start() {
    const selection = exportSelection(tasks, Date.now());
    download(selection);
    setRows(undefined);
    setJob(selection);
    setError('');
  }
  async function load(file: File) {
    if (!job) return;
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
      setOpen(false);
      setJob(undefined);
      setRows(undefined);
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
        onCancel={() => setOpen(false)}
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
        <Typography.Paragraph type="secondary" style={{ marginBlock: 12 }}>
          请本机 Agent 使用{' '}
          <Typography.Text code copyable>
            $xmarching-inbox
          </Typography.Text>{' '}
          整理这份清单，载入生成的建议文件。清单 30
          分钟内有效，刷新网页、改变勾选或重新导出后请使用新清单。
        </Typography.Paragraph>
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
