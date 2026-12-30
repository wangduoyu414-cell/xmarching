import { Checkbox, Flex, Form, Input, InputNumber, Select, Typography } from 'antd';
import { useAuth } from '../auth';
import { WEB_ORIGIN } from '../config';
import { FieldGrid } from '../events/EventFields';
import { useI18n } from '../i18n';
import { ReferenceSelect } from '../management/Fields';
import type { Draft, Homework } from './homework-editor-model';

type Props = {
  draft: Draft;
  original?: Homework;
  update: (changes: Partial<Draft>) => void;
  course: string;
  setCourse: (course: string) => void;
};

export function HomeworkPractice({ draft, original, update, course, setCourse }: Props) {
  const { pick } = useI18n();
  const { can } = useAuth();
  const target = draft.practiceTarget;
  const recorded = draft.kind !== 'CHECKIN';
  const lessonLabel = pick(['课时', 'Lesson']);
  const linked = !!original?.lessonId;
  const counts = [
    ['fromCount', pick(['起始拍', 'First beat'])],
    ['toCount', pick(['结束拍', 'Last beat'])],
    ['targetCount', pick(['重点拍', 'Focus beat'])],
    ['bpm', pick(['速度（BPM，可选）', 'Tempo (BPM, optional)'])],
  ] as const;
  return (
    <>
      <FieldGrid>
        <Form.Item required label={pick(['提交方式', 'Submission'])}>
          <Select<Draft['kind']>
            aria-label={pick(['提交方式', 'Submission'])}
            value={draft.kind}
            onChange={(kind) => update({ kind })}
            options={[
              { value: 'VIDEO', label: pick(['视频', 'Video']) },
              { value: 'AUDIO', label: pick(['录音', 'Audio']) },
              {
                value: 'CHECKIN',
                label: pick(['打卡记录', 'Check-in']),
                disabled: !!original?.requiresRecordingConsent,
              },
            ]}
          />
        </Form.Item>
        <Form.Item required label={pick(['截止时间（北京时间）', 'Due in Beijing time'])}>
          <Input
            aria-label={pick(['截止时间（北京时间）', 'Due in Beijing time'])}
            type="datetime-local"
            value={draft.dueAt}
            onChange={(e) => update({ dueAt: e.target.value })}
          />
        </Form.Item>
      </FieldGrid>
      {recorded ? (
        <Form.Item
          extra={
            original
              ? pick([
                  '布置后无法修改录制授权要求。',
                  'The consent requirement is fixed after assignment.',
                ])
              : undefined
          }
        >
          <Checkbox
            checked={draft.requiresRecordingConsent}
            disabled={!!original || undefined}
            onChange={(event) => update({ requiresRecordingConsent: event.target.checked })}
          >
            {pick([
              '未成年学员提交录音或视频前，须由监护人确认本次录制。',
              'Require guardian approval for minors to submit a recording.',
            ])}
          </Checkbox>
        </Form.Item>
      ) : (
        <Typography.Paragraph type="secondary">
          {pick([
            '学员先打卡，再回到作业选择记录并提交。',
            'Learners check in, then select that record and submit it here.',
          ])}
        </Typography.Paragraph>
      )}
      <Form.Item
        label={pick(['作业要求', 'Instructions'])}
        required
        extra={
          !original && (
            <Flex wrap gap={4}>
              <span>
                {pick([
                  '需要私有配图？请用有任教权限的账号',
                  'For private images, sign in as a teacher and',
                ])}
              </span>
              <a href={WEB_ORIGIN + '/learn/teach/homework/new'} target="_blank" rel="noreferrer">
                {pick([
                  '在学堂新建图文作业 ↗',
                  'create an illustrated assignment in the academy ↗',
                ])}
              </a>
            </Flex>
          )
        }
      >
        <Input.TextArea
          aria-label={pick(['作业要求', 'Instructions'])}
          maxLength={20000}
          autoSize={{ minRows: 3, maxRows: 8 }}
          value={draft.instructions}
          placeholder={pick([
            '写清练习内容、完成标准和提交要求',
            'Describe the exercise, what to aim for and what to submit',
          ])}
          onChange={(e) => update({ instructions: e.target.value })}
        />
      </Form.Item>
      {linked && (
        <Typography.Paragraph type="secondary">
          {pick(['已关联课时，可更换', 'Linked lesson, replaceable'])} ·{' '}
          {original.lesson?.title ?? original.lessonId}
        </Typography.Paragraph>
      )}
      {can('course:read') ? (
        <FieldGrid>
          <Form.Item label={pick(['关联课程（可选）', 'Course (optional)'])}>
            <ReferenceSelect
              resource="courses"
              fixedQuery={{ status: 'PUBLISHED' }}
              labelText={pick(['关联课程', 'Course'])}
              value={course || undefined}
              onChange={(value) => {
                setCourse(String(value ?? ''));
                update({ lessonId: value ? '' : (original?.lessonId ?? '') });
              }}
            />
          </Form.Item>
          {!!course && (
            <Form.Item required label={lessonLabel}>
              <ReferenceSelect
                key={course}
                resource="lessons"
                fixedQuery={{ courseId: course }}
                labelText={lessonLabel}
                value={draft.lessonId || undefined}
                onChange={(value) => update({ lessonId: String(value ?? '') })}
              />
            </Form.Item>
          )}
        </FieldGrid>
      ) : (
        <Form.Item label={pick(['课时编号（可选）', 'Lesson ID (optional)'])}>
          <Input
            aria-label={lessonLabel}
            maxLength={64}
            value={draft.lessonId}
            onChange={(e) => update({ lessonId: e.target.value })}
          />
        </Form.Item>
      )}
      {(recorded || original?.practiceTarget) && (
        <Form.Item>
          <Checkbox
            checked={!!target}
            disabled={!!original?.practiceTarget || undefined}
            onChange={(e) => update({ practiceTarget: e.target.checked ? {} : undefined })}
          >
            {pick(['指定练习段落和重点拍', 'Set a practice segment and focus beat'])}
          </Checkbox>
        </Form.Item>
      )}
      {target && (recorded || original?.practiceTarget) && (
        <>
          <Form.Item
            required
            label={pick(['段落标记', 'Segment ID'])}
            extra={
              draft.lessonId
                ? pick(['请填写关联课时中的段落标记。', 'Use a segment ID from the linked lesson.'])
                : undefined
            }
          >
            <Input
              maxLength={200}
              aria-label={pick(['段落标记', 'Segment ID'])}
              value={target.set ?? ''}
              onChange={(e) => update({ practiceTarget: { ...target, set: e.target.value } })}
            />
          </Form.Item>
          <FieldGrid>
            {counts.map(([key, label]) => (
              <Form.Item key={key} required={key !== 'bpm'} label={label}>
                <InputNumber<number>
                  aria-label={label}
                  min={key === 'bpm' ? 20 : 1}
                  max={key === 'bpm' ? 300 : 100000}
                  precision={key === 'bpm' ? undefined : 0}
                  value={target[key] ?? null}
                  onChange={(value) =>
                    update({ practiceTarget: { ...target, [key]: value ?? undefined } })
                  }
                />
              </Form.Item>
            ))}
          </FieldGrid>
        </>
      )}
    </>
  );
}
