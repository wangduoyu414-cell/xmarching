import type { Bilingual } from '../i18n';

export const withdrawalRevisionHint: Bilingual = [
  '待审改稿将保留在版本历史中，可由编辑恢复。重新发布时仍使用原上线内容。',
  'The pending revision will remain in history for an editor to restore. Republishing will use the previous live content.',
];

export function articleAccess(can: (permission: string) => boolean, channel?: string) {
  const fullWrite = can('article:write');
  const inScope = fullWrite || channel === 'NEWS';
  const canPublish = inScope && can('article:publish');
  const canRevise = fullWrite || (inScope && can('article:content'));
  return { canPublish, canRevise };
}
