import { useState } from 'react';
import { Link } from 'react-router';
import { PageContainer } from '@ant-design/pro-components';
import { Alert, Button, Checkbox, Input, Popconfirm, Select, Space, Table, Tag } from 'antd';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Schemas } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { pickText } from '../content/content';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { EventEditor } from './EventEditor';
import { EventProgram } from './EventProgram';
import { eventTime } from './EventFields';
type Event = Schemas['AdminEventDto'];
export function EventsPage() {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    cache = useQueryClient(),
    err = useApiErrorHandler();
  const [editor, edit] = useState<Event | 'new' | null>(null),
    [program, setProgram] = useState<Event | null>(null),
    [page, setPage] = useState(1),
    [deleted, trash] = useState(false),
    [status, setStatus] = useState<Event['status']>(),
    [q, keyword] = useState('');
  const list = useQuery({
    queryKey: ['events', page, q, status, locale, deleted],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/events', {
          params: { query: { page, pageSize: 20, status, deleted, q: q || undefined } },
        }),
      ),
  });
  const change = useMutation({
    mutationFn: async ({
      id,
      action,
    }: {
      id: string;
      action: 'publish' | 'archive' | 'delete' | 'restore';
    }) => {
      const params = { path: { id } };
      if (action === 'delete') {
        await call(() => client.DELETE('/api/admin/v1/events/{id}', { params }));
        return;
      }
      if (action === 'restore') {
        await call(() => client.POST('/api/admin/v1/events/{id}/restore', { params }));
        return;
      }
      return action === 'publish'
        ? call(() => client.POST('/api/admin/v1/events/{id}/publish', { params }))
        : call(() => client.POST('/api/admin/v1/events/{id}/archive', { params }));
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: ['events'] }),
    onError: (e) => err(e),
  });
  const states = {
    DRAFT: pick(['草稿', 'Draft']),
    PUBLISHED: pick(['已发布', 'Published']),
    ARCHIVED: pick(['已归档', 'Archived']),
  };
  return (
    <PageContainer
      className="event-desk"
      title={pick(['赛事', 'Events'])}
      extra={
        can('event:write') && (
          <Button type="primary" onClick={() => edit('new')}>
            {pick(['新建赛事', 'New event'])}
          </Button>
        )
      }
    >
      <Space wrap style={{ marginBottom: 16 }}>
        <Checkbox
          checked={deleted}
          onChange={(e) => {
            trash(e.target.checked);
            setPage(1);
          }}
        >
          {pick(['回收站', 'Recycle bin'])}
        </Checkbox>
        <Input.Search
          allowClear
          placeholder={pick(['查赛事名称', 'Search event names'])}
          onSearch={(s) => {
            keyword(s);
            setPage(1);
          }}
        />
        <Select
          allowClear
          placeholder={pick(['全部状态', 'All statuses'])}
          value={status}
          onChange={(s) => {
            setStatus(s);
            setPage(1);
          }}
          options={Object.entries(states).map(([value, label]) => ({ value, label }))}
        />
      </Space>
      {list.isError && <Alert type="error" message={list.error.message} />}
      <Table<Event>
        rowKey="id"
        loading={list.isLoading}
        dataSource={list.data?.items}
        scroll={{ x: 780 }}
        pagination={{
          current: page,
          pageSize: 20,
          total: list.data?.total,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: pick(['赛事名称', 'Event']),
            render: (_, e) => (
              <Button type="link" onClick={() => edit(e)}>
                {pickText(e.name, locale)}
              </Button>
            ),
          },
          {
            title: pick(['当地开始时间', 'Local start']),
            render: (_, e) => (
              <>
                {eventTime(e.startAt, e.timezone).slice(0, 16).replace('T', ' ')}
                <br />
                {e.timezone}
              </>
            ),
          },
          {
            title: pick(['状态', 'Status']),
            render: (_, e) => (
              <Tag color={e.status === 'PUBLISHED' ? 'green' : undefined}>{states[e.status]}</Tag>
            ),
          },
          {
            title: pick(['操作', 'Actions']),
            render: (_, e) =>
              deleted ? (
                can('event:write') && (
                  <Button
                    disabled={change.isPending}
                    onClick={() => change.mutate({ id: e.id, action: 'restore' })}
                  >
                    {pick(['恢复', 'Restore'])}
                  </Button>
                )
              ) : (
                <Space wrap>
                  <Button onClick={() => setProgram(e)}>
                    {pick(['日程与资料', 'Program and files'])}
                  </Button>
                  {can('registration:read') && (
                    <Link to={'/events/registrations?eventId=' + e.id}>
                      {pick(['报名', 'Entries'])}
                    </Link>
                  )}
                  {can('event:write') && (
                    <Popconfirm
                      title={pick([
                        '将这个赛事移入回收站？',
                        'Move this event to the recycle bin?',
                      ])}
                      onConfirm={() => change.mutate({ id: e.id, action: 'delete' })}
                    >
                      <Button danger disabled={change.isPending}>
                        {pick(['删除', 'Delete'])}
                      </Button>
                    </Popconfirm>
                  )}
                  {can('event:publish') && e.status !== 'ARCHIVED' && (
                    <Popconfirm
                      title={
                        e.status === 'DRAFT'
                          ? pick(['向官网发布这个赛事？', 'Publish this event?'])
                          : pick(['归档这个赛事？', 'Archive this event?'])
                      }
                      onConfirm={() =>
                        change.mutate({
                          id: e.id,
                          action: e.status === 'DRAFT' ? 'publish' : 'archive',
                        })
                      }
                    >
                      <Button disabled={change.isPending}>
                        {e.status === 'DRAFT'
                          ? pick(['发布', 'Publish'])
                          : pick(['归档', 'Archive'])}
                      </Button>
                    </Popconfirm>
                  )}
                </Space>
              ),
          },
        ]}
      />
      {editor && (
        <EventEditor
          key={editor === 'new' ? 'new' : editor.id}
          row={editor === 'new' ? null : editor}
          onClose={() => edit(null)}
          onSaved={() => {
            edit(null);
            void cache.invalidateQueries({ queryKey: ['events'] });
          }}
        />
      )}
      {program && <EventProgram event={program} onClose={() => setProgram(null)} />}
    </PageContainer>
  );
}
