import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

export const primary =
  'inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-btn bg-navy text-sm font-semibold text-white hover:bg-navy-deep disabled:opacity-50';
export const action =
  'inline-flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-btn text-navy text-sm font-semibold hover:bg-surface disabled:opacity-50';
export function Dialog({
  title,
  children,
  close,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(34rem,94vw)] overflow-y-auto rounded-lg bg-white text-ink shadow-xl backdrop:bg-night/55"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-4 py-1">
        <h2 className="title text-lg" id={id}>
          {title}
        </h2>
        <button type="button" aria-label="关闭" className={action} disabled={busy} onClick={close}>
          <X size={19} />
        </button>
      </div>
      <div className="space-y-4 p-4 sm:p-6">{children}</div>
    </dialog>
  );
}
export function Pager({
  page,
  pages,
  set,
}: {
  page: number;
  pages: number;
  set: (v: number) => void;
}) {
  if (pages <= 1 && page === 1) return null;
  return (
    <nav className="flex items-center justify-center gap-3 text-sm" aria-label="分页">
      <button className={action} disabled={page <= 1} onClick={() => set(page - 1)}>
        上一页
      </button>
      <span>
        {page} / {Math.max(pages, page)}
      </span>
      <button className={action} disabled={page >= pages} onClick={() => set(page + 1)}>
        下一页
      </button>
    </nav>
  );
}
