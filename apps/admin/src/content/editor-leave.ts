export type EditorStatus = 'idle' | 'dirty' | 'busy';
export type PendingEditors = Map<symbol, Exclude<EditorStatus, 'idle'>>;

export function editorStatus(dirty: boolean, busy: boolean): EditorStatus {
  return busy ? 'busy' : dirty ? 'dirty' : 'idle';
}

export function leaveDecision(status: EditorStatus, action: 'close' | 'reload' | 'navigate') {
  if (status === 'busy') return 'stay';
  if (status === 'dirty' || action === 'reload') return 'confirm';
  return 'proceed';
}

export function trackEditor(pending: PendingEditors | null, status: EditorStatus) {
  if (!pending || status === 'idle') return;
  const token = Symbol();
  pending.set(token, status);
  return () => {
    pending.delete(token);
  };
}

export function protectUnload(target: EventTarget, status: EditorStatus) {
  if (status === 'idle') return;
  const warn = (event: Event) => event.preventDefault();
  target.addEventListener('beforeunload', warn);
  return () => target.removeEventListener('beforeunload', warn);
}
