import { revisionFile } from './drill-comparison';
import type { RawTimeline } from './drill-model';

/** 完整 JSON 放在 IndexedDB 中，不与自动恢复的 localStorage 草稿争用容量。 */
export type Revision = { scope: string; id: string; title: string; at: number; file: Blob };
const TABLE = 'versions';

export function revisionScope(userId: string, workId: string) {
  return JSON.stringify([userId, workId]);
}

async function request<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = window.indexedDB.open('xm.studio.drill.revisions', 1);
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore(TABLE, { keyPath: ['scope', 'id'] });
      store.createIndex('scope', 'scope');
    };
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error('请关闭其他队形编辑窗口后重试。'));
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(TABLE, mode);
      const operation = run(tx.objectStore(TABLE));
      tx.onabort = () => reject(tx.error ?? operation.error);
      tx.oncomplete = () => resolve(operation.result);
    });
  } finally {
    db.close();
  }
}
export async function revisions(scope: string) {
  const results: Revision[] = await request('readonly', (store) =>
    store.index('scope').getAll(scope),
  );
  return results
    .filter(
      (r) =>
        r.scope === scope &&
        typeof r.id === 'string' &&
        typeof r.title === 'string' &&
        Number.isFinite(r.at),
    )
    .sort((a, b) => b.at - a.at);
}
export async function keepRevision(scope: string, title: string, raw: RawTimeline) {
  const file = revisionFile(raw);
  const at = Date.now();
  const id =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : at + '-' + Math.random().toString(36).slice(2);
  const record: Revision = { scope, id, title: title.trim() || '工作稿', at, file };
  await request('readwrite', (store) => store.add(record));
  return id;
}
export async function forgetRevision(scope: string, id: string) {
  await request('readwrite', (store) => store.delete([scope, id]));
}
