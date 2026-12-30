import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { Alert, App, Button, Form, Input, Modal, Select, Space, Typography } from 'antd';
import { useRef, useState } from 'react';
import { call, client } from '../../api';
import { useApiErrorHandler } from '../../errors';
import { OPS_QUERY } from '../OperationsSettings';
import { useRetryKey } from '../shared';
import {
  actionNames,
  decisionAudience,
  decisionOptions,
  receiptMatches,
  sameTaskKind,
  taskActions,
  taskCommand,
  taskOrigin,
  type CommandFields,
  type Task,
} from './tasks';

type Props = {
  tasks: Task[];
  stale: boolean;
  refreshing: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export function TaskCommand({ tasks, stale, refreshing, onClose, onSaved }: Props) {
  const [form] = Form.useForm<
    CommandFields & Partial<Record<NonNullable<CommandFields['decision']>, string>>
  >();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState('');
  const submitting = useRef(false);
  const cache = useQueryClient();
  const error = useApiErrorHandler();
  const retry = useRetryKey();
  const { message } = App.useApp();
  const available = taskActions(tasks);
  const first = tasks[0];
  const choices = decisionOptions(first);
  const action: CommandFields['action'] = Form.useWatch('action', form);
  const decision: CommandFields['decision'] = Form.useWatch('decision', form);
  const assignee = Form.useWatch('assigneeAdminId', form);
  const assigning = action === 'ASSIGN';
  const deciding = action === 'DONE' && choices.length > 0;
  const visibleReason = deciding && decisionAudience(first, decision);
  const mixed = !sameTaskKind(tasks);
  const reasonLabel = visibleReason
    ? visibleReason.label
    : assigning || action === 'UNASSIGN'
      ? '内部指派说明'
      : '处理说明';
  const reasonName = deciding && decision ? decision : 'reason';
  const awaitingAction = !action || (deciding && !decision);
  const label = deciding
    ? choices.find((v) => v.value === decision)?.label
    : action && actionNames[action];
  const assignees = useQuery({
    queryKey: [...OPS_QUERY, 'assignees'],
    queryFn: () => call(() => client.GET('/api/admin/v1/ops/assignees')),
    enabled: assigning,
  });
  const templates = useQuery({
    queryKey: [...OPS_QUERY, 'templates', 'task', mixed ? 'ALL' : first.source],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/ops/reply-templates', {
          params: { query: { source: mixed ? undefined : first.source, pageSize: 100 } },
        }),
      ),
  });
  const replies =
    templates.data?.items.filter(
      (t) => t.enabled && (t.source === 'ALL' || (!mixed && t.source === first.source)),
    ) ?? [];
  const unchanged =
    assigning && assignee ? tasks.filter((r) => r.assigneeAdminId === assignee).length : 0;
  const changed = tasks.length - unchanged;
  const retryBlocked = blocked || (stale ? '待办、权限或功能状态已变化，请刷新后重新选择。' : '');
  const disabled =
    !!retryBlocked ||
    !available.length ||
    refreshing ||
    !action ||
    (deciding && !label) ||
    (assigning &&
      (assignees.isFetching ||
        !assignees.isSuccess ||
        !assignees.data?.some((a) => a.id === assignee) ||
        !changed));

  const refresh = () => {
    void cache.invalidateQueries({ queryKey: OPS_QUERY });
    void cache.invalidateQueries({ queryKey: ['event-duty-impact'] });
  };
  const save = async () => {
    if (submitting.current || disabled) return;
    submitting.current = true;
    setBusy(true);
    try {
      const fields = await form.validateFields().catch(() => null);
      if (!fields) return;
      const targets =
        fields.action === 'ASSIGN'
          ? tasks.filter((t) => t.assigneeAdminId !== fields.assigneeAdminId)
          : tasks;
      const command = taskCommand(targets, { ...fields, reason: fields[reasonName] });
      if (!command) {
        message.error('请检查操作和处理说明。');
        return;
      }
      const body = { tasks: targets.map((t) => ({ id: t.id, version: t.version })), command };
      const saved = await call(() =>
        client.POST('/api/admin/v1/ops/tasks/batch', {
          body,
          params: { header: { 'Idempotency-Key': retry(body) } },
        }),
      );
      if (!receiptMatches(targets, command, saved)) {
        setBlocked('服务端回执与本次选择不一致，请刷新核对处理结果，避免重复操作。');
        return;
      }
      const recipient =
        assigning && saved[0].assigneeName ? '，处理人为' + saved[0].assigneeName : '';
      message.success((label ?? '处理') + '成功，共 ' + saved.length + ' 项' + recipient);
      onSaved();
      refresh();
    } catch (e) {
      if (
        e instanceof ApiError &&
        [
          'FEATURE_DISABLED',
          'FORBIDDEN',
          'VERSION_CONFLICT',
          'INVALID_STATE_TRANSITION',
          'NOT_FOUND',
        ].includes(e.code)
      ) {
        setBlocked(e.message + '。本次未保存，请刷新核对最新状态和权限。');
      } else error(e);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      width={560}
      style={{ top: 16, paddingBottom: 16 }}
      styles={{ body: { maxHeight: 'calc(100dvh - 166px)', overflowY: 'auto', paddingInline: 2 } }}
      title={tasks.length === 1 ? '处理待办' : '批量处理 · ' + tasks.length + ' 项'}
      onCancel={onClose}
      onOk={() => void save()}
      okText={
        label ? '确认' + label + (tasks.length > 1 ? '（' + changed + ' 项）' : '') : '确认处理'
      }
      cancelText="取消"
      confirmLoading={busy}
      maskClosable={false}
      keyboard={!busy}
      closable={!busy}
      cancelButtonProps={{ disabled: busy }}
      okButtonProps={{
        disabled,
        danger:
          action === 'UNASSIGN' ||
          action === 'DISMISS' ||
          (deciding && (decision === 'REJECT' || decision === 'HIDE')),
      }}
    >
      <div className="ops-confirm-list">
        {tasks.map((task) => (
          <div key={task.id}>
            <strong>{task.title}</strong>
            <Typography.Text type="secondary">
              {taskOrigin(task).label} · 尾号 {task.refId.slice(-6)} ·{' '}
              {task.assigneeName ?? (task.assigneeAdminId ? '原处理人不可用' : '未指派')}
            </Typography.Text>
          </div>
        ))}
      </div>
      {retryBlocked ? (
        <Alert
          showIcon
          type="warning"
          message={retryBlocked}
          action={
            <Button
              onClick={() => {
                onSaved();
                refresh();
              }}
            >
              刷新列表
            </Button>
          }
        />
      ) : (
        <Typography.Paragraph type="secondary">
          {mixed
            ? '选中事项来自不同业务，只能调整指派。请按同一业务类型选择后再处理结果。'
            : tasks.length > 1
              ? '所有选中事项共用一个决定和说明。如有事项已变更，整批均不保存。'
              : first.canProcess
                ? '请先核对原业务记录，再确认处理结果。'
                : '当前仅能调整指派，业务结论由有权限的处理人填写。'}
        </Typography.Paragraph>
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={{ action: available.length === 1 ? available[0] : undefined }}
        disabled={busy || !!retryBlocked}
        onValuesChange={(values) => {
          if ('action' in values)
            form.setFieldsValue({ decision: undefined, assigneeAdminId: undefined });
        }}
      >
        <Form.Item label="操作" name="action" rules={[{ required: true }]}>
          <Select
            placeholder="选择本次操作"
            options={available.map((value) => ({ value, label: actionNames[value] }))}
          />
        </Form.Item>
        {assigning && (
          <Form.Item
            preserve={false}
            name="assigneeAdminId"
            label="新处理人"
            rules={[{ required: true, message: '请选择处理人' }]}
            extra={
              assignees.isError ? (
                <Button type="link" onClick={() => void assignees.refetch()}>
                  读取失败，重新加载处理人
                </Button>
              ) : unchanged ? (
                '其中 ' + unchanged + ' 项已由该人员处理，本次不重复分派。'
              ) : (
                '转交不会改变对方的原业务权限。'
              )
            }
          >
            <Select
              showSearch
              optionFilterProp="label"
              loading={assignees.isFetching}
              placeholder="搜索并选择处理人"
              options={assignees.data?.map((a, _, all) => ({
                value: a.id,
                label: all.some((b) => b.id !== a.id && b.displayName === a.displayName)
                  ? a.displayName + ' · ' + a.id.slice(-6)
                  : a.displayName,
                disabled: tasks.every((t) => t.assigneeAdminId === a.id),
              }))}
            />
          </Form.Item>
        )}
        {deciding && (
          <Form.Item
            name="decision"
            preserve={false}
            label="业务处理结果"
            rules={[{ required: true }]}
          >
            <Select placeholder="请核对原业务后选择" options={choices} />
          </Form.Item>
        )}
        {action === 'UNASSIGN' && (
          <Alert type="warning" showIcon message="取消后，这些事项将回到未指派状态。" />
        )}
        {action === 'DONE' && first.refType === 'MATCHING_SETTLEMENT' && (
          <Alert
            type="info"
            showIcon
            message="仅已分账成功的事项可完成，请先在结算模块核对结果。"
          />
        )}
        {deciding && decision === 'APPROVE' && first.refType === 'CONTENT_PACK' && (
          <Alert
            type="warning"
            showIcon
            message="确认后会公开赛后内容包并生成参演卡。请逐项核对最新稿件、语言版本和授权。"
          />
        )}
        {deciding && decision === 'APPROVE' && first.source === 'MODERATION' && (
          <Alert
            type="warning"
            showIcon
            message="通过后可能重新公开已隐藏的内容，请逐项核对原文、机审结论和上报记录。"
          />
        )}
        {visibleReason && (
          <Alert
            type="warning"
            showIcon
            message={
              (tasks.length > 1 ? `所选 ${tasks.length} 项将共用同一段文字。` : '') +
              `${visibleReason.audience}可查看对应说明。请勿填写内部备注或个人信息。`
            }
          />
        )}
        {!awaitingAction &&
          (templates.isError ? (
            <Space wrap>
              <Typography.Text type="secondary">模板读取失败，可直接填写说明。</Typography.Text>
              <Button type="link" onClick={() => void templates.refetch()}>
                重试
              </Button>
            </Space>
          ) : (
            replies.length > 0 && (
              <Form.Item key={'template-' + reasonName} label="常用回复">
                <Select
                  value={undefined}
                  placeholder="选择模板填入说明，可继续编辑"
                  options={replies.map((t) => ({ value: t.id, label: t.name }))}
                  onChange={(id) => {
                    const t = replies.find((r) => r.id === id);
                    if (t) form.setFieldValue(reasonName, t.body);
                  }}
                />
              </Form.Item>
            )
          ))}
        {!awaitingAction && (
          <Form.Item
            key={reasonName}
            name={reasonName}
            label={reasonLabel}
            rules={[{ required: true, whitespace: true, message: '请填写' + reasonLabel }]}
          >
            <Input.TextArea rows={3} maxLength={200} showCount />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}
