'use client';

import clsx from 'clsx';
import { TriangleAlert } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEventHandler,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ConfirmContext,
  createConfirmQueue,
  dialogKeyAction,
  type ConfirmLabels,
  type ConfirmOptions,
} from './useConfirm';

const DEFAULT_LABELS: ConfirmLabels = { confirm: '确认', cancel: '取消' };

/** 挂在应用根部（学堂 Providers、官网 AppProviders），给 useConfirm 提供弹层 */
export function ConfirmProvider({
  labels,
  children,
}: {
  /** 按钮默认文字；多语言站点从翻译里传入 */
  labels?: Partial<ConfirmLabels>;
  children: ReactNode;
}) {
  const [queue] = useState(createConfirmQueue);
  const current = useSyncExternalStore(queue.subscribe, queue.current, () => null);
  useEffect(() => () => queue.cancelAll(), [queue]);

  return (
    <ConfirmContext.Provider value={queue.request}>
      {children}
      {current && (
        <ConfirmDialog
          key={current.id}
          {...current.options}
          confirmText={current.options.confirmText ?? labels?.confirm ?? DEFAULT_LABELS.confirm}
          cancelText={current.options.cancelText ?? labels?.cancel ?? DEFAULT_LABELS.cancel}
          onAnswer={(ok) => queue.settle(current.id, ok)}
        />
      )}
    </ConfirmContext.Provider>
  );
}

type AnsweredOptions = ConfirmOptions & { confirmText: string; cancelText: string };

/** 打开时焦点落在“取消”、关闭后回到触发按钮，期间锁住页面滚动；Esc 取消，Tab 不离开弹层 */
function ConfirmDialog({
  onAnswer,
  ...options
}: AnsweredOptions & { onAnswer: (ok: boolean) => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      trigger?.focus();
    };
  }, []);

  const onKeyDown: KeyboardEventHandler<HTMLDivElement> = (event) => {
    const order = [cancelRef.current, confirmRef.current];
    const active = order.findIndex((el) => el !== null && el === document.activeElement);
    const action = dialogKeyAction(event.key, event.shiftKey, active, order.length);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (action.type === 'cancel') onAnswer(false);
    else order[action.index]?.focus();
  };

  return createPortal(
    <div
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onAnswer(false);
      }}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none sm:items-center sm:p-4"
    >
      <ConfirmSheet
        {...options}
        cancelRef={cancelRef}
        confirmRef={confirmRef}
        onKeyDown={onKeyDown}
        onAnswer={onAnswer}
      />
    </div>,
    document.body,
  );
}

/** 弹层本体（不含遮罩与焦点管理）：手机宽度是贴底抽屉，≥640px 是居中对话框 */
export function ConfirmSheet({
  title,
  body,
  confirmText,
  cancelText,
  tone = 'default',
  cancelRef,
  confirmRef,
  onKeyDown,
  onAnswer,
}: AnsweredOptions & {
  cancelRef?: RefObject<HTMLButtonElement | null>;
  confirmRef?: RefObject<HTMLButtonElement | null>;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  onAnswer: (ok: boolean) => void;
}) {
  const titleId = useId();
  const bodyId = useId();
  const danger = tone === 'danger';
  // 手机上按钮是 44px 高的大触控区，桌面缩成 .btn-sm 的尺寸
  const size = 'sm:min-h-9 sm:px-3.5 sm:text-[0.8125rem]';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={body ? bodyId : undefined}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className={clsx(
        'w-full border-t-2 bg-card px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lift outline-none',
        'rounded-t-[var(--radius-card)] sm:max-w-sm sm:rounded-[var(--radius-card)] sm:pb-5',
        'transition duration-200 ease-out starting:translate-y-4 starting:opacity-0 motion-reduce:transition-none',
        danger ? 'border-zhu' : 'border-navy',
      )}
    >
      <div className="flex items-start gap-2.5">
        {danger && <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-zhu" />}
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-bold leading-snug text-navy">
            {title}
          </h2>
          {body && (
            <p
              id={bodyId}
              className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-muted"
            >
              {body}
            </p>
          )}
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
        <button
          ref={cancelRef}
          type="button"
          onClick={() => onAnswer(false)}
          className={clsx('btn btn-ghost', size)}
        >
          {cancelText}
        </button>
        <button
          ref={confirmRef}
          type="button"
          onClick={() => onAnswer(true)}
          className={clsx('btn', size, danger ? 'bg-zhu text-white hover:bg-zhu/90' : 'btn-navy')}
        >
          {confirmText}
        </button>
      </div>
    </div>
  );
}
