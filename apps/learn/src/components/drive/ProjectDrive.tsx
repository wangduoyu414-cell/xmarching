'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpFromLine,
  CheckCircle2,
  ChevronRight,
  Cloud,
  CloudUpload,
  Download,
  FileArchive,
  FileMusic,
  FilePenLine,
  FolderOpen,
  HardDrive,
  LockKeyhole,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { IntakeNotice, useIntake } from '@/components/IntakeNotice';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { useMe, verifySession } from '@/lib/session';
import { action, Dialog, Pager, primary } from './Dialog';
import { Expansion } from './Expansion';
import {
  type Project,
  MiB,
  message,
  remove,
  retryKey,
  storageSize,
  upload,
  when,
} from './transfer';

export function ProjectDrive() {
  const { me, loading, error } = useMe();
  const cache = useQueryClient();
  return (
    <>
      <AppBar
        title="作品云盘"
        back="/me"
        right={
          <span className="inline-flex items-center gap-1 pr-2 text-xs font-semibold text-muted">
            <LockKeyhole size={14} />
            仅自己可见
          </span>
        }
      />
      {loading ? (
        <Skeleton />
      ) : error ? (
        <ErrorState error={error} retry={() => void verifySession(cache)} />
      ) : !me ? (
        <LoginCard title="登录后管理工程文件" returnPath="/me/drive" />
      ) : (
        <Workspace key={me.id} userId={me.id} />
      )}
    </>
  );
}
const pageSize = 12;
function Workspace({ userId }: { userId: string }) {
  const general = useIntake({ kind: 'write' });
  const cache = useQueryClient();
  const [page, setPage] = useState(1);
  const [q, search] = useState('');
  const [draft, setDraft] = useState('');
  const [expand, setExpand] = useState(
    () =>
      typeof window !== 'undefined' && new URLSearchParams(location.search).get('tab') === 'orders',
  );
  const [editing, edit] = useState<{ file: Project; kind: 'rename' | 'remove' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [notice, notify] = useState('');
  const [transfer, setTransfer] = useState<{
    label: string;
    value: number;
    wait?: number;
  } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  const base = ['drive', userId];
  const refresh = () => cache.invalidateQueries({ queryKey: base });
  const query = useQuery({
    queryKey: [...base, 'files', q, page],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/drive', {
          params: { query: { q, page, pageSize } },
          cache: 'no-store',
        }),
      ),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  if (query.isPending) return <Skeleton />;
  if (!query.data) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  const drive = query.data;
  const intake = drive.trialFileAccess ? { ...general, block: null } : general;
  const total = (drive.baseMiB + drive.extraMiB) * MiB;
  const available = total - drive.usedBytes - drive.reservedBytes;
  const disabled = !!intake.block || busy;
  const canUpload = drive.enabled && !disabled && available > 0 && !transfer;
  async function uploadFiles(files: File[]) {
    if (!canUpload || current.current || !files.length) return;
    const controller = new AbortController();
    current.current = controller;
    fail('');
    notify('');
    setProblems([]);
    const issues: string[] = [];
    let count = 0;
    for (const [i, file] of files.entries()) {
      if (controller.signal.aborted) break;
      const progress = (value: number, wait?: number) => {
        if (wait) void refresh();
        setTransfer({ label: i + 1 + ' / ' + files.length + ' · ' + file.name, value, wait });
      };
      progress(0);
      try {
        await upload(file, drive, controller.signal, progress);
        count++;
      } catch (e) {
        if (!controller.signal.aborted) issues.push(file.name + ' · ' + message(e));
      }
    }
    setTransfer(null);
    current.current = null;
    notify((controller.signal.aborted ? '已停止上传。' : '') + '已保存 ' + count + ' 个文件');
    setProblems(issues);
    if (count) {
      setPage(1);
      search('');
      setDraft('');
    }
    await refresh();
  }
  async function download(file: Project) {
    setBusy(true);
    fail('');
    try {
      const { url } = await call(() =>
        api.GET('/api/v1/me/drive/files/{id}/download', {
          params: { path: { id: file.id } },
          cache: 'no-store',
        }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.rel = 'noreferrer';
      a.click();
    } catch (e) {
      fail(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function changeFile(file: Project, name?: string) {
    setBusy(true);
    fail('');
    notify('');
    try {
      if (name !== undefined) {
        const header = retryKey();
        await call(() =>
          api.POST('/api/v1/me/drive/files/{id}/rename', {
            params: { path: { id: file.id }, header },
            body: { name, version: file.version },
          }),
        );
        notify('文件已重命名');
      } else {
        await remove(file.id, file.version);
        if (page > 1 && drive.items.length === 1) setPage(page - 1);
        notify(
          drive.trialFileAccess
            ? '文件已移除，清理完成后释放额度。'
            : file.status === 'READY'
              ? '文件已删除，空间已释放'
              : '已取消上传',
        );
      }
      edit(null);
    } catch (e) {
      fail(message(e));
    } finally {
      setBusy(false);
      await refresh();
    }
  }
  const close = () => {
    edit(null);
    fail('');
  };
  const choose = () => fileInput.current?.click();
  return (
    <main
      className="space-y-4 px-4 py-4 sm:py-6 lg:px-0"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (canUpload && !editing && !expand) void uploadFiles([...e.dataTransfer.files]);
      }}
    >
      {drive.trialFileAccess ? (
        <p role="status" className="text-sm leading-6 text-muted">
          个人试用空间 · 仅本人可访问。清理完成后释放额度，通常约 16 分钟内。扩容购买已关闭。
        </p>
      ) : (
        <IntakeNotice state={intake} />
      )}
      <input
        type="file"
        hidden
        multiple
        aria-label="选择工程文件"
        ref={fileInput}
        accept={drive.formats.map((x) => '.' + x).join(',')}
        onChange={(e) => {
          void uploadFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <section
        aria-label="空间用量"
        className="rounded-md border border-line bg-white px-4 py-4 sm:px-6"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <HardDrive size={16} />
              {drive.memberLevel ?? '基础空间'}
              {drive.memberUntil ? ' · ' + when(drive.memberUntil).split(' ')[0] + ' 到期' : ''}
            </p>
            <p className="mt-1 tabular-nums">
              <strong className="title text-xl sm:text-2xl">{storageSize(drive.usedBytes)}</strong>{' '}
              <span className="text-sm text-muted">/ {storageSize(total)}</span>
            </p>
          </div>
          <button className={primary} onClick={choose} disabled={!canUpload}>
            <ArrowUpFromLine size={17} />
            上传文件
          </button>
        </div>
        <div
          className="my-3 flex h-2 overflow-hidden rounded-full bg-surface"
          role="meter"
          aria-label="已使用空间"
          aria-valuenow={Math.min(100, Math.round((drive.usedBytes / total) * 100))}
          aria-valuetext={storageSize(drive.usedBytes) + ' / ' + storageSize(total)}
        >
          <div
            className={available < 0 ? 'bg-zhu' : 'bg-qing'}
            style={{ width: Math.min(100, (drive.usedBytes / total) * 100) + '%' }}
          />
          <div className="bg-teng" style={{ width: (drive.reservedBytes / total) * 100 + '%' }} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
          <div className="text-muted">
            {available < 0 ? (
              <b className="text-zhu-text">已超额 {storageSize(-available)}</b>
            ) : (
              '可用 ' + storageSize(available)
            )}
            {drive.reservedBytes > 0 && ' · 上传中 ' + storageSize(drive.reservedBytes)}
            {drive.extraMiB > 0 && (
              <p className="mt-1">
                包含扩容 {storageSize(drive.extraMiB * MiB)}
                {drive.nextExpiry && ' · 最近到期 ' + when(drive.nextExpiry)}
              </p>
            )}
          </div>
          <button
            className={action + ' -mr-3'}
            disabled={!!transfer}
            onClick={() => setExpand(true)}
          >
            {drive.packs.length ? '扩容与订单' : '空间明细'}
            <ChevronRight size={17} />
          </button>
        </div>
        {(!drive.enabled || available <= 0) && (
          <p role="status" className="rounded-btn bg-teng-soft px-3 py-2 text-sm text-ink">
            {!drive.enabled
              ? '上传暂未开放。'
              : intake.block
                ? '空间不足，暂时无法上传。'
                : drive.reservedBytes > 0
                  ? '空间不足，请清理文件或取消未完成的上传。'
                  : drive.packs.length
                    ? '请清理文件或扩容后再上传。'
                    : '请清理文件后再上传。'}
            {drive.usedBytes > 0 &&
              (intake.block ? '已有文件可以继续下载。' : '已有文件可以继续下载或删除。')}
          </p>
        )}
      </section>
      {transfer && (
        <div role="status" className="rounded-card bg-white p-3 shadow-card">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0 truncate">{transfer.label}</span>
            <span className="shrink-0">
              {transfer.wait ? '等待中' : transfer.value === 100 ? '核对中' : transfer.value + '%'}
            </span>
            <button className={action + ' shrink-0'} onClick={() => current.current?.abort()}>
              停止上传
            </button>
          </div>
          {transfer.wait ? (
            <p className="text-sm text-muted">
              本批文件较多，系统将在 {transfer.wait} 秒内自动重试。
            </p>
          ) : (
            <progress className="h-1 w-full" value={transfer.value} max={100} />
          )}
        </div>
      )}
      {notice && (
        <p role="status" className="flex items-center gap-2 text-sm font-medium text-lv-deep">
          <CheckCircle2 size={16} />
          {notice}
        </p>
      )}
      {problems.length > 0 && (
        <div
          role="alert"
          className="max-h-36 overflow-auto rounded-btn bg-zhu-soft p-3 text-sm text-zhu-text [overflow-wrap:anywhere]"
        >
          {problems.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </div>
      )}
      {!editing && error && (
        <p role="alert" className="text-zhu-text">
          {error}
        </p>
      )}
      <section aria-label="我的工程文件" className="rounded-md border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3 sm:px-5">
          <h2 className="title flex items-center gap-2">
            <FolderOpen size={19} />
            {q ? '搜索结果' : '工程文件'}
            <span className="text-sm font-normal text-muted">{drive.total}</span>
          </h2>
          <button
            type="button"
            aria-label="刷新文件"
            className={action + ' sm:order-last'}
            onClick={() => void refresh()}
          >
            <RefreshCw size={17} className={query.isFetching ? 'motion-safe:animate-spin' : ''} />
          </button>
          <form
            className="flex h-11 w-full items-center rounded-btn border border-line-strong pl-3 sm:ml-auto sm:w-60"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              search(draft.trim());
            }}
          >
            <input
              aria-label="按文件名搜索"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={160}
              className="min-w-0 flex-1 text-base"
              placeholder="搜索文件名"
            />
            {(q || draft) && (
              <button
                type="button"
                className={action}
                aria-label="清除搜索"
                onClick={() => {
                  search('');
                  setDraft('');
                  setPage(1);
                }}
              >
                <X size={16} />
              </button>
            )}
            <button className={action} aria-label="搜索" type="submit">
              <Search size={18} />
            </button>
          </form>
        </div>
        {!drive.items.length ? (
          <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
            <CloudUpload size={38} strokeWidth={1.5} className="text-qing" />
            <h3 className="title">
              {q ? '没有匹配的文件' : page > 1 ? '当前页没有文件' : '还没有工程文件'}
            </h3>
            {q ? (
              <button
                className={action}
                onClick={() => {
                  setDraft('');
                  search('');
                  setPage(1);
                }}
              >
                查看全部
              </button>
            ) : (
              canUpload && (
                <p className="text-sm text-muted">
                  点击“上传文件”或将工程拖到这里，可一次选择多个文件。
                </p>
              )
            )}
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {drive.items.map((file) => (
              <FileRow
                key={file.id}
                file={file}
                disabled={disabled || !!transfer}
                busy={busy}
                download={() => void download(file)}
                open={(kind) => {
                  fail('');
                  edit({ file, kind });
                }}
              />
            ))}
          </ul>
        )}
        <Pager page={page} pages={Math.ceil(drive.total / pageSize)} set={setPage} />
      </section>
      <div className="flex items-start gap-2 pb-3 text-sm leading-6 text-muted">
        <Cloud size={18} className="mt-0.5 shrink-0" />
        <p>
          单个文件不超过 {drive.maxFileMiB} MiB。支持 {drive.formats.join('、')}。<br />
          保留原文件，不在线解压。上传新版本前请改名，避免与已有文件重名。
        </p>
      </div>
      {editing && (
        <EditDialog
          {...editing}
          intake={intake}
          busy={busy}
          error={error}
          close={close}
          save={(name) => void changeFile(editing.file, name)}
        />
      )}
      {expand && (
        <Expansion
          drive={drive}
          userId={userId}
          refresh={refresh}
          close={() => {
            setExpand(false);
            if (location.search.includes('tab=orders'))
              history.replaceState(history.state, '', location.pathname);
          }}
        />
      )}
    </main>
  );
}
function FileRow({
  file,
  disabled,
  busy,
  download,
  open,
}: {
  file: Project;
  disabled: boolean;
  busy: boolean;
  download: () => void;
  open: (kind: 'rename' | 'remove') => void;
}) {
  const Icon = file.name.toLowerCase().endsWith('.zip') ? FileArchive : FileMusic;
  const ready = file.status === 'READY';
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 sm:px-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-card bg-qing-soft text-qing">
        <Icon size={21} />
      </span>
      <div className="min-w-0 flex-1 basis-[calc(100%-4rem)] sm:basis-32">
        <h3 className="font-semibold [overflow-wrap:anywhere]">{file.name}</h3>
        <p className="mt-0.5 text-xs text-muted">
          {storageSize(file.size)} ·{' '}
          {ready ? '上传于 ' + when(file.createdAt) : '等待完成 · 超时自动释放'}
        </p>
      </div>
      <div className="ml-auto flex items-center">
        {ready && (
          <>
            <button className={action} onClick={download} disabled={busy}>
              <Download size={16} />
              下载
            </button>
            <button className={action} onClick={() => open('rename')} disabled={disabled}>
              <FilePenLine size={16} />
              重命名
            </button>
          </>
        )}
        <button
          className={action + ' text-zhu-text hover:bg-zhu-soft'}
          onClick={() => open('remove')}
          disabled={disabled}
        >
          <Trash2 size={16} />
          {ready ? '删除' : '取消上传'}
        </button>
      </div>
    </li>
  );
}
function EditDialog({
  intake,
  file,
  kind,
  busy,
  close,
  save,
  error,
}: {
  intake: ReturnType<typeof useIntake>;
  file: Project;
  kind: 'rename' | 'remove';
  busy: boolean;
  close: () => void;
  save: (v?: string) => void;
  error: string;
}) {
  const ext = file.name.slice(file.name.lastIndexOf('.'));
  const [stem, setStem] = useState(file.name.slice(0, -ext.length));
  const rename = kind === 'rename';
  const title = rename ? '重命名' : file.status === 'READY' ? '删除文件' : '取消上传';
  return (
    <Dialog title={title} close={close} busy={busy}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!intake.block && !busy) save(rename ? stem.trim() + ext : undefined);
        }}
      >
        <IntakeNotice state={intake} />
        {rename ? (
          <label className="flex items-center gap-2">
            <input
              aria-label="文件名"
              className="h-11 min-w-0 flex-1 rounded-btn border border-line-strong px-3"
              value={stem}
              maxLength={160 - ext.length}
              onChange={(e) => setStem(e.target.value)}
              required
            />
            <span>{ext}</span>
          </label>
        ) : (
          <>
            <p className="font-semibold [overflow-wrap:anywhere]">{file.name}</p>
            <p className="text-sm text-muted">
              将释放 {storageSize(file.size)}。
              {file.status === 'READY'
                ? '删除后无法恢复，请先确认已保留本地副本。'
                : '本次上传将失效。'}
            </p>
          </>
        )}
        {error && (
          <p className="text-zhu-text" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button className={action} type="button" disabled={busy} onClick={close}>
            返回
          </button>
          <button
            type="submit"
            className={primary + (rename ? '' : ' bg-zhu-text hover:bg-zhu-text')}
            disabled={
              !!intake.block ||
              busy ||
              (rename && (!stem.trim() || stem.trim() + ext === file.name))
            }
          >
            {rename ? '保存' : '确认' + title}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
