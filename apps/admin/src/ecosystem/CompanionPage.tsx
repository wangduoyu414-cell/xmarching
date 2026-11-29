import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Modal, Select, Space } from 'antd';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ResourceTable } from '../management/Resources';
import { request, type Row } from '../management/model';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
function AssignTeacher({ row }: { row: Row }) {
  const { pick } = useI18n(),
    { message } = App.useApp(),
    cache = useQueryClient(),
    [open, setOpen] = useState(false),
    [teacher, setTeacher] = useState<string>(),
    [saving, setSaving] = useState(false);
  const teachers = useQuery({
    queryKey: ['companion-teachers', row.id],
    enabled: open,
    queryFn: () =>
      request<Row[]>('get', 'companion-handoffs/{id}/teachers', { keys: { id: String(row.id) } }),
  });
  return (
    <>
      <Button
        onClick={() => {
          setTeacher(undefined);
          setOpen(true);
        }}
      >
        {pick(['分派老师', 'Assign teacher'])}
      </Button>
      <Modal
        open={open}
        title={pick(['分派当前有权限的老师', 'Assign an eligible teacher'])}
        onCancel={() => setOpen(false)}
        confirmLoading={saving}
        okButtonProps={{ disabled: !teacher }}
        onOk={async () => {
          if (!teacher || saving) return;
          setSaving(true);
          try {
            await request('patch', 'companion-handoffs/{id}', {
              keys: { id: String(row.id) },
              body: { version: row.version, teacherUserId: teacher },
              idempotencyKey: crypto.randomUUID(),
            });
            await cache.invalidateQueries({ queryKey: ['desk'] });
            setOpen(false);
            message.success(pick(['已分派', 'Assigned']));
          } catch (e) {
            message.error((e as Error).message);
          } finally {
            setSaving(false);
          }
        }}
      >
        <Select
          style={{ width: '100%' }}
          value={teacher}
          onChange={setTeacher}
          loading={teachers.isFetching}
          placeholder={pick(['选择课程老师或当前团内老师', 'Choose a course or team teacher'])}
          options={(teachers.data ?? []).map((t) => ({
            value: String(t.id),
            label: String(t.displayName),
          }))}
        />
        {teachers.error && <Alert type="error" message={(teachers.error as Error).message} />}{' '}
        {!teachers.isFetching && !teachers.data?.length && (
          <p>
            {pick([
              '暂无可分派老师，需先配置课程署名或团内教师资格。',
              'No eligible teachers. Set up course authorship or current team teaching roles.',
            ])}
          </p>
        )}
      </Modal>
    </>
  );
}
export function CompanionPage() {
  const { pick } = useI18n(),
    { can } = useAuth();
  return (
    <PageContainer title={pick(['AI 转老师', 'AI handoffs'])}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert
          showIcon
          type="info"
          message={pick([
            '这里只展示用户主动转交的会话；普通伴学记录仅本人可见。',
            'Only sessions explicitly handed off by the user appear here. Ordinary AI conversations remain private.',
          ])}
        />
        {can('ecosystem_foundation:read') && (
          <Link to="/ecosystem/policies">
            {pick(['配置回答范围与每日用量', 'Configure answer scope and daily limits'])}
          </Link>
        )}
        <ResourceTable
          resource={{
            list: 'companion-handoffs',
            detail: 'companion-handoffs/{id}',
            columns: ['studentName', 'teacherName', 'status', 'createdAt'],
            filters: ['status'],
            labels: {
              studentName: ['提问者', 'Learner'],
              teacherName: ['接收老师', 'Teacher'],
              reason: ['转交说明', 'Reason'],
              reply: ['老师回复', 'Teacher reply'],
              turns: ['已共享对话', 'Shared conversation'],
            },
          }}
          rowChildren={(r) =>
            can('ecosystem_companion:write') &&
            ['PENDING', 'ASSIGNED'].includes(String(r.status)) ? (
              <AssignTeacher row={r} />
            ) : null
          }
        />
      </Space>
    </PageContainer>
  );
}
