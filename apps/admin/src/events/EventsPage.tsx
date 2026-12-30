import { TranslationReadiness } from '../content/TranslationReadiness';
import { useState } from 'react';
import { Link } from 'react-router';
import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Checkbox, Input, Popconfirm, Select, Space, Table, Tag } from 'antd';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, type Schemas } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { openPreview, pickText, useContentLocales } from '../content/content';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { useReturnTable, useTableReturn } from '../useListReturn';
import { EventEditor } from './EventEditor';
import { EventDraftDialog, EventDraftTag } from './EventDraftDialog';
import { useDialogLeave } from '../content/useDialogLeave';
import { usesEventRevision } from './eventDraft';
import { EventProgram } from './EventProgram';
import { eventTime } from './EventFields';
type Event = Schemas['AdminEventDto'];
export function EventsPage() {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    cache = useQueryClient(),
    err = useApiErrorHandler();
  const [editor, edit] = useState<Event | 'new' | null>(null),
    [revisionId, revise] = useState<string>(),
    [program, setProgram] = useState<Event | null>(null);
  const scope = 'events:list';
  const reportStatus = useDialogLeave();
  const { page, filters, anchor, owner, setPage, setFilters, rememberRow } = useTableReturn(scope, {
    pending: false,
    deleted: false,
    status: undefined as Event['status'] | undefined,
    q: '',
  });
  const { deleted, status, q, pending } = filters;
  const { defaultLocale } = useContentLocales();
  const refreshLists = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: ['events'] }),
      cache.invalidateQueries({ queryKey: ['daily-content', 'event'] }),
    ]);
  const list = useQuery({
    queryKey: ['events', page, q, status, locale, deleted, pending, owner],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/events', {
          params: {
            query: {
              page,
              pageSize: 20,
              status,
              deleted,
              queue: pending ? 'REVIEW' : undefined,
              q: q || undefined,
            },
          },
        }),
      ),
  });
  const returnRef = useReturnTable(owner + scope, anchor, !!list.data && !list.isFetching);
  const change = useMutation({
    mutationFn: async (
      input:
        | {
            id: string;
            action: 'archive' | 'delete' | 'restore';
          }
        | { id: string; action: 'publish'; expectedVersion: number },
    ) => {
      const { id, action } = input;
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
        ? call(() =>
            client.POST('/api/admin/v1/events/{id}/publish', {
              params,
              body: { expectedVersion: input.expectedVersion },
            }),
          )
        : call(() => client.POST('/api/admin/v1/events/{id}/archive', { params }));
    },
    onSuccess: refreshLists,
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'VERSION_CONFLICT') void refreshLists();
      err(e);
    },
  });
  const { modal } = App.useApp();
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
          checked={pending}
          onChange={(e) =>
            setFilters({ pending: e.target.checked, deleted: false, status: undefined })
          }
        >
          {pick(['仅看待审图文', 'Pending revisions only'])}
        </Checkbox>
        <Checkbox
          checked={deleted}
          onChange={(e) => setFilters({ deleted: e.target.checked, pending: false })}
        >
          {pick(['回收站', 'Recycle bin'])}
        </Checkbox>
        <Input.Search
          allowClear
          defaultValue={q}
          maxLength={200}
          placeholder={pick(['查赛事名称', 'Search event names'])}
          onSearch={(q) => setFilters({ q })}
        />
        <Select
          allowClear
          placeholder={pick(['全部状态', 'All statuses'])}
          value={status}
          onChange={(status) => setFilters({ status })}
          options={Object.entries(states).map(([value, label]) => ({ value, label }))}
        />
      </Space>
      {list.isError && <Alert type="error" message={list.error.message} />}
      <Table<Event>
        ref={returnRef}
        rowKey="id"
        onRow={(row) => ({ onClickCapture: () => rememberRow(row.id) })}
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
              <Space wrap>
                <Tag color={e.status === 'PUBLISHED' ? 'green' : undefined}>{states[e.status]}</Tag>
                {!deleted && e.hasDraft && <EventDraftTag />}
              </Space>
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
                  {usesEventRevision(e.status) &&
                    (can('event:write') || can('event:content') || e.hasDraft) && (
                      <Button onClick={() => revise(e.id)}>
                        {can('event:publish') && e.hasDraft
                          ? pick(['审核改稿', 'Review revision'])
                          : can('event:write') || can('event:content')
                            ? pick(['图文改稿', 'Revise content'])
                            : pick(['查看改稿', 'View revision'])}
                      </Button>
                    )}
                  <Button onClick={() => setProgram(e)}>
                    {pick(['日程与资料', 'Program and files'])}
                  </Button>
                  {can('registration:read') && (
                    <Link
                      to={'/events/registrations?eventId=' + e.id}
                      state={{ source: 'events', owner }}
                    >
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
                    <Button
                      disabled={change.isPending}
                      onClick={() =>
                        modal.confirm({
                          title:
                            e.status === 'DRAFT'
                              ? pick(['向官网发布这个赛事？', 'Publish this event?'])
                              : pick(['归档这个赛事？', 'Archive this event?']),
                          width: e.status === 'DRAFT' ? 760 : undefined,
                          content:
                            e.status === 'DRAFT' ? (
                              <>
                                <Button
                                  onClick={() =>
                                    void openPreview('event', e.id, defaultLocale, {
                                      eventVersion: e.version,
                                    }).catch(err)
                                  }
                                >
                                  {pick(['预览赛事草稿', 'Preview event draft'])} · v{e.version}
                                </Button>
                                <TranslationReadiness kind="EVENT" record={e} publication />
                              </>
                            ) : e.hasDraft ? (
                              pick([
                                '归档会让待审图文过期。请先发布改稿，或在归档后退稿并重新编辑。',
                                'Archiving makes the pending revision stale. Publish it first or discard it and edit again after archiving.',
                              ])
                            ) : undefined,
                          onOk: async () => {
                            try {
                              await change.mutateAsync(
                                e.status === 'DRAFT'
                                  ? { id: e.id, action: 'publish', expectedVersion: e.version }
                                  : { id: e.id, action: 'archive' },
                              );
                            } catch (error) {
                              if (!(error instanceof ApiError && error.code === 'VERSION_CONFLICT'))
                                throw error;
                            }
                          },
                        })
                      }
                    >
                      {e.status === 'DRAFT' ? pick(['发布', 'Publish']) : pick(['归档', 'Archive'])}
                    </Button>
                  )}
                </Space>
              ),
          },
        ]}
      />
      {editor && (
        <EventEditor
          reportStatus={reportStatus}
          key={editor === 'new' ? 'new' : editor.id + ':' + editor.version}
          row={editor === 'new' ? null : editor}
          onClose={() => edit(null)}
          onReload={edit}
          onRevise={(id) => {
            edit(null);
            revise(id);
          }}
          onSaved={() => {
            edit(null);
            void refreshLists();
          }}
        />
      )}
      {revisionId && (
        <EventDraftDialog
          id={revisionId}
          reportStatus={reportStatus}
          close={() => revise(undefined)}
        />
      )}
      {program && (
        <EventProgram
          key={program.id}
          event={program}
          reportStatus={reportStatus}
          onClose={() => setProgram(null)}
        />
      )}
    </PageContainer>
  );
}
