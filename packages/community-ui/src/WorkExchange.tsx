'use client';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  BatchExistsError,
  chooseTaskFolder,
  supportsTaskFolder,
  watchLocalBatch,
  writeLocalBatch,
} from './local-batch';
import { readProposal, workBytes, type ProposedEdit, type Workspace } from './workspace';
import './work-exchange.css';

type Props = { job: Workspace; english?: boolean; receive: (edits: ProposedEdit[]) => void };

export function WorkExchange({ job, english = false, receive }: Props) {
  const [folder, connect] = useState<FileSystemDirectoryHandle>();
  const [busy, wait] = useState(false);
  const [error, report] = useState('');
  const [message, inform] = useState('');
  const [pasted, change] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const t = (cn: string, en: string) => (english ? en : cn);
  const text = JSON.stringify(job);
  function complete(edits: ProposedEdit[]) {
    connect(undefined);
    report('');
    inform('');
    receive(edits);
  }
  const accept = useEffectEvent(complete);
  useEffect(() => {
    if (!folder) return;
    return watchLocalBatch(
      folder,
      job,
      'proposal.json',
      (data, task, now) => readProposal(data, task, now, english),
      (edits) => accept(edits),
      (fault) => {
        connect(undefined);
        report(english ? 'Check the proposal and load it manually.' : fault);
      },
    );
  }, [folder, job, english]);

  function load(data: string) {
    try {
      complete(readProposal(data, job, Date.now(), english));
    } catch (err) {
      report(String((err as Error).message));
    }
  }
  async function choose() {
    report('');
    inform('');
    wait(true);
    try {
      const parent = await chooseTaskFolder();
      connect(await writeLocalBatch(parent, job, 'workspace.json'));
    } catch (err) {
      if (err instanceof BatchExistsError)
        report(
          t(
            '本批目录已存在。有 proposal.json 时请点「载入建议」，否则可下载清单。',
            'Batch folder exists. Load proposal.json if available, or download the task.',
          ),
        );
      else if (!(err instanceof DOMException && err.name === 'AbortError'))
        report(t('无法写入，请改用下载清单。', 'Could not write. Download the task instead.'));
    } finally {
      wait(false);
    }
  }
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = 'workspace-' + job.batch + '.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    inform(t('请将下载的清单交给本机 Agent。', 'Give the downloaded task to your local agent.'));
  }
  return (
    <div className="xm-work-exchange">
      <div className="xm-work-actions">
        {supportsTaskFolder() &&
          (folder ? (
            <button type="button" onClick={() => connect(undefined)}>
              {t('断开文件夹', 'Disconnect folder')}
            </button>
          ) : (
            <button type="button" onClick={choose} disabled={busy}>
              {t('选择工作文件夹', 'Choose folder')}
            </button>
          ))}
        <button type="button" onClick={download} disabled={busy}>
          {t('下载清单', 'Download task')}
        </button>
        <button type="button" onClick={() => input.current?.click()} disabled={busy}>
          {t('载入建议', 'Load proposal')}
        </button>
        <input
          type="file"
          ref={input}
          hidden
          accept=".json,application/json"
          aria-label={t('建议文件', 'Proposal file')}
          onChange={async (e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (!file) return;
            if (!file.size || file.size > workBytes) {
              report(t('文件须有内容且不超过 512 KiB。', 'Use a non-empty file up to 512 KiB.'));
              return;
            }
            wait(true);
            try {
              load(await file.text());
            } catch {
              report(t('文件读取失败，请重新选择。', 'Cannot read file. Choose again.'));
            } finally {
              wait(false);
            }
          }}
        />
      </div>
      <div role="status">
        {folder ? t('正在等待 ', 'Waiting for ') + folder.name + '/proposal.json' : message}
      </div>
      <details>
        <summary>{t('查看清单或粘贴建议', 'View task or paste proposal')}</summary>
        <label>
          {t('交给本机 Agent 的清单', 'Task for your local agent')}
          <textarea readOnly value={text} rows={4} onFocus={(e) => e.target.select()} />
        </label>
        <label>
          {t('粘贴本批建议', 'Paste this proposal')}
          <textarea
            rows={3}
            maxLength={workBytes}
            value={pasted}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <button type="button" disabled={!pasted.trim() || busy} onClick={() => load(pasted)}>
          {t('预览建议', 'Preview proposal')}
        </button>
      </details>
      {error && <div role="alert">{error}</div>}
    </div>
  );
}
