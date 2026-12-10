import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmProvider, ConfirmSheet } from './ConfirmDialog';
import { createConfirmQueue, dialogKeyAction, useConfirm } from './useConfirm';

describe('createConfirmQueue', () => {
  it('确认返回 true，取消返回 false', async () => {
    const queue = createConfirmQueue();
    const yes = queue.request({ title: '结束这场直播？' });
    queue.settle(queue.current()!.id, true);
    await expect(yes).resolves.toBe(true);

    const no = queue.request({ title: '删除这个产品？', tone: 'danger' });
    queue.settle(queue.current()!.id, false);
    await expect(no).resolves.toBe(false);
    expect(queue.current()).toBeNull();
  });

  it('连续两次调用按顺序处理：第二个等第一个答完才出现', async () => {
    const queue = createConfirmQueue();
    const first = queue.request({ title: '第一个' });
    const second = queue.request({ title: '第二个' });
    expect(queue.current()?.options.title).toBe('第一个');

    queue.settle(queue.current()!.id, false);
    expect(queue.current()?.options.title).toBe('第二个');
    queue.settle(queue.current()!.id, true);

    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(true);
    expect(queue.current()).toBeNull();
  });

  it('重复点击或过期的回答被忽略，不会误答下一个', async () => {
    const queue = createConfirmQueue();
    const first = queue.request({ title: '第一个' });
    const second = queue.request({ title: '第二个' });
    const firstId = queue.current()!.id;
    queue.settle(firstId, true);
    queue.settle(firstId, true);
    expect(queue.current()?.options.title).toBe('第二个');
    await expect(first).resolves.toBe(true);

    queue.settle(queue.current()!.id, false);
    await expect(second).resolves.toBe(false);
  });

  it('宿主卸载时全部按取消处理，并通知订阅者', async () => {
    const queue = createConfirmQueue();
    const listener = vi.fn();
    const unsubscribe = queue.subscribe(listener);
    const a = queue.request({ title: 'A' });
    const b = queue.request({ title: 'B' });
    queue.cancelAll();
    await expect(a).resolves.toBe(false);
    await expect(b).resolves.toBe(false);
    expect(queue.current()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    queue.request({ title: 'C' });
    expect(listener).toHaveBeenCalledTimes(3);
  });
});

describe('dialogKeyAction', () => {
  it('Esc 等于取消', () => {
    expect(dialogKeyAction('Escape', false, 0, 2)).toEqual({ type: 'cancel' });
    expect(dialogKeyAction('Escape', true, -1, 2)).toEqual({ type: 'cancel' });
  });

  it('Tab 与 Shift+Tab 在两个按钮之间循环，焦点不离开弹层', () => {
    expect(dialogKeyAction('Tab', false, 0, 2)).toEqual({ type: 'focus', index: 1 });
    expect(dialogKeyAction('Tab', false, 1, 2)).toEqual({ type: 'focus', index: 0 });
    expect(dialogKeyAction('Tab', true, 0, 2)).toEqual({ type: 'focus', index: 1 });
    expect(dialogKeyAction('Tab', true, 1, 2)).toEqual({ type: 'focus', index: 0 });
    expect(dialogKeyAction('Tab', false, -1, 2)).toEqual({ type: 'focus', index: 0 });
    expect(dialogKeyAction('Tab', true, -1, 2)).toEqual({ type: 'focus', index: 1 });
  });

  it('其他按键交给浏览器默认处理', () => {
    expect(dialogKeyAction('Enter', false, 0, 2)).toBeNull();
    expect(dialogKeyAction(' ', false, 1, 2)).toBeNull();
  });
});

describe('ConfirmSheet / ConfirmProvider 标记', () => {
  it('是带标题与说明关联的模态 alertdialog，取消在前、危险动作用朱红按钮', () => {
    const html = renderToStaticMarkup(
      <ConfirmSheet
        title="删除这个产品？"
        body="装备墙上的记录不受影响。"
        confirmText="删除"
        cancelText="取消"
        tone="danger"
        onAnswer={() => {}}
      />,
    );
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain('aria-modal="true"');
    const labelledby = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    const describedby = html.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(html).toContain(`<h2 id="${labelledby}"`);
    expect(html).toContain(`<p id="${describedby}"`);
    expect(html.indexOf('>取消<')).toBeLessThan(html.indexOf('>删除<'));
    expect(html).toContain('bg-zhu');
  });

  it('没有说明时不输出 aria-describedby，普通动作用字标蓝按钮', () => {
    const html = renderToStaticMarkup(
      <ConfirmSheet
        title="撤回这份报价？"
        confirmText="确认"
        cancelText="取消"
        onAnswer={() => {}}
      />,
    );
    expect(html).not.toContain('aria-describedby');
    expect(html).toContain('btn-navy');
    expect(html).not.toContain('bg-zhu');
  });

  it('服务端渲染只输出子内容；在 Provider 外调用 useConfirm 直接报错', () => {
    expect(
      renderToStaticMarkup(
        <ConfirmProvider>
          <span>内容</span>
        </ConfirmProvider>,
      ),
    ).toBe('<span>内容</span>');

    function Orphan() {
      useConfirm();
      return null;
    }
    expect(() => renderToStaticMarkup(<Orphan />)).toThrow('ConfirmProvider');
  });
});
