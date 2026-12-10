'use client';

import { createContext, useContext } from 'react';

export type ConfirmTone = 'default' | 'danger';

export interface ConfirmOptions {
  /** 一句问话，如“结束这场直播？” */
  title: string;
  /** 补充说明：确认后会发生什么、能不能撤回 */
  body?: string;
  /** 确认按钮文字；不传用 ConfirmProvider 的 labels.confirm */
  confirmText?: string;
  /** 取消按钮文字；不传用 ConfirmProvider 的 labels.cancel */
  cancelText?: string;
  /** danger：删除、结束、撤回、结算这类不可逆或会通知他人的动作 */
  tone?: ConfirmTone;
}

export interface ConfirmLabels {
  confirm: string;
  cancel: string;
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

export interface ConfirmRequest {
  id: number;
  options: ConfirmOptions;
}

/** 确认请求排队：同一时间只显示一个，后来的等前一个答完再按顺序出现。纯逻辑，不碰 DOM。 */
export interface ConfirmQueue {
  request: ConfirmFn;
  current: () => ConfirmRequest | null;
  /** 回答当前这一个；id 不是队首（重复点击、已过期）时忽略 */
  settle: (id: number, ok: boolean) => void;
  /** 全部按“取消”处理，用于弹层宿主卸载 */
  cancelAll: () => void;
  subscribe: (listener: () => void) => () => void;
}

export function createConfirmQueue(): ConfirmQueue {
  let pending: (ConfirmRequest & { resolve: (ok: boolean) => void })[] = [];
  let seq = 0;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    request: (options) =>
      new Promise<boolean>((resolve) => {
        seq += 1;
        pending = [...pending, { id: seq, options, resolve }];
        emit();
      }),
    current: () => pending[0] ?? null,
    settle: (id, ok) => {
      const head = pending[0];
      if (!head || head.id !== id) return;
      pending = pending.slice(1);
      head.resolve(ok);
      emit();
    },
    cancelAll: () => {
      const all = pending;
      if (!all.length) return;
      pending = [];
      for (const item of all) item.resolve(false);
      emit();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const ConfirmContext = createContext<ConfirmFn | null>(null);

/**
 * 统一确认弹层（替代 window.confirm）：
 * `if (!(await confirm({ title: '删除这个产品？', tone: 'danger' }))) return;`
 * 需要应用根部挂 ConfirmProvider。
 */
export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm 必须在 ConfirmProvider 里使用');
  return confirm;
}

export type DialogKeyAction = { type: 'cancel' } | { type: 'focus'; index: number } | null;

/** 弹层里的按键：Esc 等于取消；Tab / Shift+Tab 在按钮之间循环，焦点不离开弹层 */
export function dialogKeyAction(
  key: string,
  shiftKey: boolean,
  activeIndex: number,
  count: number,
): DialogKeyAction {
  if (key === 'Escape') return { type: 'cancel' };
  if (key !== 'Tab' || count <= 0) return null;
  if (activeIndex < 0) return { type: 'focus', index: shiftKey ? count - 1 : 0 };
  return { type: 'focus', index: (activeIndex + (shiftKey ? count - 1 : 1)) % count };
}
