import { PageContainer } from '@ant-design/pro-components';
import { App, Button, Form, Input, Modal, Select, Tabs } from 'antd';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ResourceTable } from '../management/Resources';
import { ReferenceSelect } from '../management/Fields';
import { request, type Row } from '../management/model';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
const write = 'ecosystem_matching:write';
function ItemEditor({ row }: { row: Row }) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp(),
    cache = useQueryClient();
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [draft, setDraft] = useState(row),
    [key, setKey] = useState('');
  if (!can(write)) return null;
  const save = async () => {
    setBusy(true);
    try {
      await request('patch', 'checklist-items/{id}', {
        keys: { id: String(row.id) },
        idempotencyKey: key,
        body: {
          version: draft.version,
          status: draft.status,
          assigneeUserId: draft.assigneeUserId || null,
          dueDate: draft.dueDate,
        },
      });
      await cache.invalidateQueries({ queryKey: ['desk'] });
      setOpen(false);
      message.success(pick(['已保存', 'Saved']));
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        onClick={() => {
          setDraft(row);
          setKey(crypto.randomUUID());
          setOpen(true);
        }}
      >
        {pick(['更新事项', 'Update item'])}
      </Button>
      <Modal
        title={pick(['更新事项', 'Update item'])}
        open={open}
        confirmLoading={busy}
        onCancel={() => {
          if (!busy) setOpen(false);
        }}
        onOk={save}
        destroyOnHidden
      >
        <Form layout="vertical">
          <Form.Item label={pick(['状态', 'Status'])}>
            <Select
              value={String(draft.status)}
              onChange={(status) => setDraft({ ...draft, status })}
              options={['TODO', 'DOING', 'DONE', 'SKIPPED'].map((value, i) => ({
                value,
                label: pick([
                  ['待办', '进行中', '已完成', '已跳过'][i],
                  ['To do', 'In progress', 'Done', 'Skipped'][i],
                ]),
              }))}
            />
          </Form.Item>
          <Form.Item label={pick(['指派成员', 'Assignee'])}>
            <ReferenceSelect
              resource="checklist-assignees"
              fixedQuery={{ checklistId: String(row.checklistId) }}
              labelText={pick(['指派成员', 'Assignee'])}
              value={draft.assigneeUserId}
              onChange={(assigneeUserId) => setDraft({ ...draft, assigneeUserId })}
            />
          </Form.Item>
          <Form.Item label={pick(['截止日期', 'Due date'])}>
            <Input
              type="date"
              value={String(draft.dueDate)}
              onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
export function ChecklistsPage() {
  const { pick } = useI18n();
  return (
    <PageContainer title={pick(['赛季清单', 'Season checklists'])}>
      <Tabs
        items={[
          {
            key: 'templates',
            label: pick(['事项模板', 'Templates']),
            children: (
              <ResourceTable
                resource={{
                  list: 'checklist-templates',
                  detail: 'checklist-templates/{id}',
                  write,
                  idempotent: true,
                  columns: ['itemKey', 'title', 'categoryCode', 'leadDays', 'enabled'],
                  filters: ['q'],
                  createPreset: () => ({
                    leadDays: 30,
                    dependsOn: [],
                    cardIds: [],
                    enabled: false,
                  }),
                }}
              />
            ),
          },
          {
            key: 'checklists',
            label: pick(['乐团清单', 'Team checklists']),
            children: (
              <ResourceTable
                resource={{
                  list: 'season-checklists',
                  detail: 'season-checklists/{id}',
                  columns: ['teamId', 'eventId', 'eventDate', 'createdAt'],
                  filters: ['teamId', 'eventId'],
                }}
                rowChildren={(row) => (
                  <ResourceTable
                    initialFilters={{ checklistId: String(row.id) }}
                    resource={{
                      list: 'checklist-items',
                      detail: 'checklist-items/{id}',
                      columns: ['title', 'dueDate', 'status', 'assigneeUserId', 'requestId'],
                      filters: ['status'],
                    }}
                    rowChildren={(item) => <ItemEditor row={item} />}
                  />
                )}
              />
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
