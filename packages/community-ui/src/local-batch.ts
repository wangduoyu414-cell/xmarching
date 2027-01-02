type DirectoryWindow = Window & {
  showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
};

export function supportsTaskFolder() {
  return (
    window.isSecureContext && typeof (window as DirectoryWindow).showDirectoryPicker === 'function'
  );
}

export function chooseTaskFolder() {
  return (window as DirectoryWindow).showDirectoryPicker!({ mode: 'readwrite' });
}

export class BatchExistsError extends Error {}

export async function writeLocalBatch(
  parent: FileSystemDirectoryHandle,
  job: { batch: string },
  inputName: 'inbox.json' | 'assets.json' | 'workspace.json',
) {
  const name = 'xmarching-' + job.batch;
  try {
    await parent.getDirectoryHandle(name);
    throw new BatchExistsError('同名批次已存在，请重新创建。');
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  }
  const folder = await parent.getDirectoryHandle(name, { create: true });
  const input = await folder.getFileHandle(inputName, { create: true });
  const stream = await input.createWritable();
  try {
    await stream.write(JSON.stringify(job));
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
  return folder;
}

export function watchLocalBatch<T extends { expiresAt: string }, R>(
  folder: FileSystemDirectoryHandle,
  job: T,
  outputName: 'selection.json' | 'names.json' | 'proposal.json',
  read: (text: string, job: T, now: number) => R,
  receive: (rows: R) => void,
  fail: (message: string) => void,
) {
  let disposed = false;
  let reading = false;
  const expires = Date.parse(job.expiresAt);
  const check = async () => {
    if (disposed || reading || document.hidden) return;
    if (Date.now() >= expires) {
      stop();
      fail('本批清单已过期，请重新导出。');
      return;
    }
    reading = true;
    try {
      const output = await folder.getFileHandle(outputName);
      const file = await output.getFile();
      if (!file.size || disposed) return;
      if (file.size > (outputName === 'proposal.json' ? 512 * 1024 : 65536))
        throw new Error('建议文件过大。');
      const text = await file.text();
      if (disposed || document.hidden) return;
      const rows = read(text, job, Date.now());
      stop();
      receive(rows);
    } catch (error) {
      if (disposed || (error instanceof DOMException && error.name === 'NotFoundError')) return;
      stop();
      fail(
        error instanceof DOMException
          ? '无法读取当前文件夹，请手动载入本批建议。'
          : error instanceof Error
            ? error.message
            : '读取失败，请手动载入。',
      );
    } finally {
      reading = false;
    }
  };
  const interval = window.setInterval(check, 5000);
  const stop = () => {
    disposed = true;
    window.clearInterval(interval);
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('focus', check);
  };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  void check();
  return stop;
}
