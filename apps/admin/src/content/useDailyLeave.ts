import { useEffect } from 'react';
import { App } from 'antd';
import { useBlocker } from 'react-router';
import { useI18n } from '../i18n';

/** Protect a daily editor when browser history or a route change bypasses the close button. */
export function useDailyLeave(dirty: boolean, busy: boolean) {
  const { modal, message } = App.useApp();
  const { pick } = useI18n();
  const blocked = dirty || busy;
  const blocker = useBlocker(blocked);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (busy) {
      message.info(pick(['操作进行中，请稍后再离开。', 'Wait for this operation to finish.']));
      blocker.reset();
      return;
    }
    const confirmation = modal.confirm({
      title: pick(['放弃未保存的修改并离开？', 'Discard unsaved edits and leave?']),
      okText: pick(['放弃并离开', 'Discard and leave']),
      cancelText: pick(['继续编辑', 'Keep editing']),
      onOk: () => blocker.proceed(),
      onCancel: () => blocker.reset(),
    });
    return () => confirmation.destroy();
  }, [blocker, busy, modal, message, pick]);
  useEffect(() => {
    if (!blocked) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [blocked]);
  return (leave: () => void) => {
    if (busy) return;
    if (!dirty) return leave();
    modal.confirm({
      title: pick(['放弃未保存的修改？', 'Discard unsaved changes?']),
      okText: pick(['放弃修改', 'Discard']),
      cancelText: pick(['继续编辑', 'Keep editing']),
      onOk: leave,
    });
  };
}
