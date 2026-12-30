import { ApiError } from '@xmarching/api-types';
import type { Bilingual } from '../i18n';

const reasons: Record<string, Bilingual> = {
  CAMP_CLOSED: [
    '学习营尚未开放或已结束，请重新选择。',
    'This camp is not open. Choose another camp.',
  ],
  CAMP_WINDOW: [
    '截止时间不能晚于结营时间。打卡作业还须在开营后截止。',
    'The deadline must be no later than camp end. Check-ins must be due after camp starts.',
  ],
  EMPTY_SCOPE: [
    '当前范围没有有效学员，请核对名单或调整范围。',
    'No eligible learners. Check the roster or change the scope.',
  ],
  RECORDING_DISABLED: [
    '当前范围不允许录音或录像，请核对录制规则或改用打卡。',
    'Recording is unavailable. Check the recording rules or choose check-in.',
  ],
  SCOPE_LOCKED: [
    '部分学员尚不能学习该课时，请更换课时或接收范围。',
    'Some learners cannot access this lesson. Choose another lesson or group.',
  ],
  AUDIENCE_CHANGED: [
    '接收名单已变化，尚未保存。请核对最新人数后重新确认。',
    'The roster changed. Review the new count and confirm again.',
  ],
};

export function homeworkError(error: unknown, pick: (value: Bilingual) => string) {
  if (error instanceof ApiError) {
    const { reason, field } = (error.details ?? {}) as { reason?: string; field?: string };
    if (reason && Object.hasOwn(reasons, reason)) return pick(reasons[reason]);
    if (field === 'practiceTarget')
      return pick([
        '段落或拍号与课时不符，请核对后再试。',
        'Check the segment and beats against the linked lesson.',
      ]);
    if (field === 'lessonId')
      return pick(['课时不可用，请重新选择。', 'This lesson is unavailable. Choose another.']);
    if (error.code === 'INVALID_STATE_TRANSITION')
      return pick([
        '当前作业状态不允许此次修改。已有提交的作业请保留原范围、类型和练习目标。',
        'The assignment cannot be changed this way. Keep the original scope, type and target after a submission.',
      ]);
    if (error.code === 'NETWORK_ERROR')
      return pick([
        '网络连接中断，请核对结果后重试。',
        'Connection interrupted. Check the outcome before retrying.',
      ]);
  }
  return error instanceof Error
    ? error.message
    : pick(['操作未完成，请重试。', 'This action did not complete. Retry.']);
}
export const rosterChanged = reasons.AUDIENCE_CHANGED;
export const campWindow = reasons.CAMP_WINDOW;
