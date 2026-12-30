import { useLayoutEffect, useState } from 'react';
import { App } from 'antd';
import { useI18n } from '../i18n';
import { editorStatus, leaveDecision, type EditorStatus } from './editor-leave';
import { useDailyLeave } from './useDailyLeave';

export type DialogStatus = EditorStatus;
export type ReportDialogStatus = (status: DialogStatus) => void;

/** The page owns the only router blocker, even when a dialog changes editors. */
export function useDialogLeave() {
  const [status, report] = useState<DialogStatus>('idle');
  useDailyLeave(status === 'dirty', status === 'busy');
  return report;
}

export function useDialogGuard(report: ReportDialogStatus, dirty: boolean, busy: boolean) {
  const { modal } = App.useApp();
  const { pick } = useI18n();
  const status = editorStatus(dirty, busy);
  useLayoutEffect(() => {
    report(status);
    return () => report('idle');
  }, [report, status]);

  return (next: () => void, action: 'close' | 'reload' = 'close') => {
    const decision = leaveDecision(status, action);
    if (decision === 'stay') return;
    if (decision === 'proceed') return next();
    modal.confirm({
      title:
        action === 'reload'
          ? pick([
              '重新读取最新版本？未保存内容会丢失。',
              'Reload the latest versions? Unsaved edits will be lost.',
            ])
          : pick(['放弃未保存修改？', 'Discard unsaved changes?']),
      onOk: next,
    });
  };
}
