import { Alert, App, Button } from 'antd';
import { useI18n } from '../i18n';

export function EditorVersionNotice({ reload }: { reload: () => Promise<void> }) {
  const { pick } = useI18n();
  const { modal } = App.useApp();
  return (
    <Alert
      showIcon
      type="warning"
      style={{ marginBottom: 16 }}
      message={pick([
        '已保存稿有新版本；你的未保存修改已保留',
        'A newer saved version is available. Your unsaved edits are preserved.',
      ])}
      description={pick([
        '请先复制需要保留的内容，再重新读取。当前修改仍按原版本保存，不能覆盖他人的新稿。',
        'Copy any edits you need before reloading. Saving still checks the original version and cannot overwrite the newer draft.',
      ])}
      action={
        <Button
          onClick={() =>
            modal.confirm({
              title: pick([
                '放弃未保存修改，读取最新版本？',
                'Discard unsaved edits and load the latest version?',
              ]),
              onOk: reload,
            })
          }
        >
          {pick(['重新读取', 'Reload'])}
        </Button>
      }
    />
  );
}
