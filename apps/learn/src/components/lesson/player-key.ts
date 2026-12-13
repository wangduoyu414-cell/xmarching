import type { KeyboardEvent } from 'react';

/** 只响应当前播放器内的按键，保留表单编辑、组合键和按钮的原生空格操作。 */
export function playerKey(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.shiftKey
  )
    return '';
  const target = event.target;
  if (
    !(target instanceof Element) ||
    target.closest('input, textarea, select, a, summary, [contenteditable], [role="textbox"]')
  )
    return '';
  if (event.key === ' ' && target.closest('button')) return '';
  if (event.repeat && !event.key.startsWith('Arrow')) return '';
  return event.key.toLowerCase();
}
