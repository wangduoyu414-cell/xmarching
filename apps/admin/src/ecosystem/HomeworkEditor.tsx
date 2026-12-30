import { ApiError } from '@xmarching/api-types';
import { Alert, App, Button, Drawer, Flex, Form, Input, Modal, Select, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth';
import { FieldGrid, eventTime } from '../events/EventFields';
import { useI18n, type Bilingual } from '../i18n';
import { useResourceActivity } from '../management/ResourceLeave';
import type { ResourceEditorProps } from '../management/Resources';
import { isRow, request } from '../management/model';
import { useRetryKey } from './shared';
import { campWindow, homeworkError, rosterChanged } from './homework-errors';
import { HomeworkPractice } from './HomeworkPractice';
import { HomeworkRecipients, useRecipients } from './HomeworkRecipients';
import {
  assignmentBody,
  draftFrom,
  keepEdits,
  matchesPreview,
  pickLearnerCount,
  withinCamp,
  type Draft,
  type Homework,
  type Preview,
} from './homework-editor-model';

const instructions: Record<Extract<ReturnType<typeof assignmentBody>, string>, Bilingual> = {
  scope: [
    '请选择接收范围，声部作业还需指定声部。',
    'Select a group and, for section assignments, a section.',
  ],
  audience: ['请先核对有效学员人数。', 'Verify the eligible learners first.'],
  text: ['请填写作业标题和要求。', 'Enter the title and instructions.'],
  due: ['请设置未来的截止时间。', 'Choose a future due date.'],
  target: [
    '请填写段落标记、起止拍和范围内的重点拍。速度可留空或填 20–300 BPM。',
    'Enter a segment ID and a focus beat within the beat range. Optional tempo is 20–300 BPM.',
  ],
  lesson: ['请选择课时或取消本次关联。', 'Choose a lesson or cancel the new link.'],
  consent: [
    '作业布置后，录制授权要求不可变更。',
    'Recording consent cannot change after assignment.',
  ],
  version: ['请重新打开作业核对版本。', 'Reopen the assignment to check its version.'],
  unchanged: ['尚未修改作业。', 'No changes to save.'],
};

export function HomeworkEditor({ initial, creating, close, reload }: ResourceEditorProps) {
  const { can } = useAuth();
  const { pick } = useI18n();
  const { modal, message } = App.useApp();
  const [original, setOriginal] = useState<Homework | undefined>(() =>
    creating ? undefined : (initial as Homework),
  );
  const [base, setBase] = useState(() => draftFrom(initial, Date.now()));
  const [draft, setDraft] = useState(base);
  const [course, setCourse] = useState('');
  const [confirming, setConfirming] = useState<Preview>();
  const [conflict, setConflict] = useState<Homework>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const retry = useRetryKey();
  const recipients = useRecipients(draft, creating ? undefined : base);
  const { required, preview, audience, label } = recipients;
  const dirty = !!course || JSON.stringify(base) !== JSON.stringify(draft);
  useResourceActivity(busy ? 'busy' : dirty ? 'dirty' : 'idle');
  const blocked =
    !can('ecosystem_learning:write') || !!conflict || (required && !preview?.audience.count);
  const update = (fields: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...fields }));
    setError('');
  };
  function cancel() {
    if (lock.current) return;
    if (!dirty) return close();
    modal.confirm({
      title: pick(['放弃未保存的作业修改？', 'Discard unsaved changes?']),
      cancelText: pick(['继续编辑', 'Keep editing']),
      okText: pick(['放弃修改', 'Discard']),
      onOk: close,
    });
  }

  async function submit(confirmed?: Preview) {
    if (blocked || lock.current) return;
    if (course && !draft.lessonId) return setError(pick(instructions.lesson));
    const body = assignmentBody(draft, original, confirmed ?? preview, Date.now());
    if (typeof body === 'string') {
      setConfirming(undefined);
      return setError(pick(instructions[body]));
    }
    if (required && recipients.campInfo && !withinCamp(draft, recipients.campInfo)) {
      setConfirming(undefined);
      return setError(pick(campWindow));
    }
    if (required && !confirmed) return setConfirming(preview);
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (confirmed) {
        const fresh = await audience.refetch({ throwOnError: true });
        if (!mounted.current) return;
        if (
          !fresh.data ||
          !recipients.scope ||
          !matchesPreview(confirmed, { scope: recipients.scope, audience: fresh.data })
        )
          return setError(pick(rosterChanged));
      }
      const saved = await request<Homework>(
        creating ? 'post' : 'patch',
        creating ? 'homework' : 'homework/{id}',
        {
          keys: { id: original?.id },
          body,
          idempotencyKey: retry(body),
        },
      );
      if (!saved?.id || (original && saved.id !== original.id))
        throw new Error(
          pick([
            '未收到作业回执，请先核对列表。',
            'No assignment receipt. Check the list before retrying.',
          ]),
        );
      if (!mounted.current) return;
      message.success(
        creating
          ? pick(['作业已布置', 'Assignment created'])
          : pick(['作业已更新', 'Assignment updated']),
      );
      void reload();
      close();
    } catch (e) {
      if (!mounted.current) return;
      const details = e instanceof ApiError && isRow(e.details) ? e.details : {};
      if (details.reason === 'AUDIENCE_CHANGED' || details.reason === 'EMPTY_SCOPE') {
        setError(homeworkError(e, pick));
        if (required) void audience.refetch();
      } else if (original && e instanceof ApiError && e.code === 'VERSION_CONFLICT') {
        try {
          const current = await request<Homework>('get', 'homework/{id}', {
            keys: { id: original.id },
          });
          if (current?.id !== original.id || !Number.isSafeInteger(current.version))
            throw new Error(pick(instructions.version), { cause: e });
          if (mounted.current) setConflict(current);
        } catch {
          setError(
            pick([
              '作业有更新，读取失败。已保留输入，请稍后重试。',
              'The assignment changed. Your edits are here. Retry to load the update.',
            ]),
          );
        }
      } else setError(homeworkError(e, pick));
    } finally {
      lock.current = false;
      if (mounted.current) {
        setConfirming(undefined);
        setBusy(false);
      }
    }
  }
  const saveLabel = creating
    ? pick(['核对并布置', 'Review assignment'])
    : required
      ? pick(['核对并保存', 'Review changes'])
      : pick(['保存修改', 'Save changes']);
  const titleLabel = pick(['作业标题', 'Title']);
  const statusLabel = pick(['作业状态', 'Status']);
  return (
    <Drawer
      rootClassName="event-sheet"
      title={
        creating ? pick(['布置作业', 'Assign homework']) : pick(['编辑作业', 'Edit assignment'])
      }
      open
      width="min(620px, 100vw)"
      onClose={cancel}
      footer={
        <Flex vertical gap={8}>
          {error && <Alert type="error" showIcon message={error} />}
          <Flex align="center" justify="space-between" wrap gap={8}>
            <Typography.Text type="secondary" aria-live="polite">
              {preview &&
                pick([
                  '有效学员 ' + preview.audience.count + ' 人',
                  pickLearnerCount(preview.audience.count, true),
                ])}
            </Typography.Text>
            <Flex gap={8} wrap>
              <Button onClick={cancel} disabled={busy}>
                {pick(['取消', 'Cancel'])}
              </Button>
              <Button
                type="primary"
                loading={busy && !confirming}
                disabled={blocked || (!creating && !dirty)}
                onClick={() => void submit()}
              >
                {saveLabel}
              </Button>
            </Flex>
          </Flex>
        </Flex>
      }
    >
      {conflict && (
        <Alert
          type="warning"
          message={pick([
            '作业已被更新，请核对最新内容。',
            'This assignment changed. Review the latest version.',
          ])}
          description={
            <Flex vertical gap={8} style={{ overflowWrap: 'anywhere' }}>
              <strong>{conflict.title}</strong>
              <span>
                {[
                  conflict.teamName ?? conflict.campTitle ?? conflict.scopeId,
                  conflict.sectionCode,
                  conflict.status === 'OPEN' ? pick(['开放', 'Open']) : pick(['已关闭', 'Closed']),
                  eventTime(conflict.dueAt, 'Asia/Shanghai').slice(0, 16).replace('T', ' '),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <Typography.Paragraph ellipsis={{ rows: 3, expandable: true }}>
                {conflict.instructions}
              </Typography.Paragraph>
              <Button
                style={{ alignSelf: 'start' }}
                onClick={() => {
                  const next = draftFrom(conflict, Date.now());
                  setDraft(keepEdits(base, draft, next));
                  setOriginal(conflict);
                  setBase(next);
                  setConflict(undefined);
                }}
              >
                {pick(['保留我的修改并对照新版', 'Keep edits and review'])}
              </Button>
            </Flex>
          }
        />
      )}
      <Form layout="vertical" disabled={busy || !!confirming} component="div">
        <HomeworkRecipients
          draft={draft}
          base={creating ? undefined : base}
          recipients={recipients}
          update={update}
        />
        <FieldGrid>
          <Form.Item required label={titleLabel}>
            <Input
              aria-label={titleLabel}
              value={draft.title}
              maxLength={200}
              onChange={(e) => update({ title: e.target.value })}
            />
          </Form.Item>
          {!creating && (
            <Form.Item required label={statusLabel}>
              <Select<Draft['status']>
                aria-label={statusLabel}
                value={draft.status}
                onChange={(status) => update({ status })}
                options={[
                  { value: 'OPEN', label: pick(['开放提交', 'Open']) },
                  { value: 'CLOSED', label: pick(['关闭提交', 'Closed']) },
                ]}
              />
            </Form.Item>
          )}
        </FieldGrid>
        <HomeworkPractice
          draft={draft}
          original={original}
          update={update}
          course={course}
          setCourse={setCourse}
        />
      </Form>
      <Modal
        title={pick(['确认接收范围', 'Confirm recipients'])}
        open={!!confirming}
        confirmLoading={busy}
        closable={!busy}
        cancelButtonProps={{ disabled: busy }}
        cancelText={pick(['返回修改', 'Edit'])}
        okText={creating ? pick(['确认布置', 'Assign']) : pick(['确认保存', 'Save'])}
        onCancel={() => {
          if (!lock.current) setConfirming(undefined);
        }}
        onOk={() => void submit(confirming)}
      >
        {confirming && (
          <Flex vertical gap={6} style={{ overflowWrap: 'anywhere' }}>
            <strong>{draft.title}</strong>
            <span>
              {label} ·{' '}
              {pick([
                confirming.audience.count + ' 人',
                pickLearnerCount(confirming.audience.count, false),
              ])}
            </span>
            <span>
              {draft.dueAt.replace('T', ' ')} · {pick(['北京时间', 'Beijing time'])}
            </span>
          </Flex>
        )}
      </Modal>
    </Drawer>
  );
}
