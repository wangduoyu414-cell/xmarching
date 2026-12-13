import { useState } from 'react';
import { PageContainer } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  Form,
  InputNumber,
  Popconfirm,
  Space,
  Table,
  Tag,
} from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Schemas } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { pickText } from '../content/content';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { useReturnTable, useTableReturn } from '../useListReturn';
import { LanguageSelect, TextField } from './EventFields';
import { DocumentList } from '../management/DocumentList';
type Season = Schemas['AdminSeasonDto'];
export function SeasonsPage() {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    error = useApiErrorHandler(),
    cache = useQueryClient();
  const scope = 'seasons:list';
  const { page, filters, anchor, owner, setPage, setFilters, rememberRow } = useTableReturn(scope, {
    deleted: false,
  });
  const { deleted } = filters;
  const [selected, select] = useState<Season | 'new' | null>(null),
    [lang, setLang] = useState('zh-CN');
  const [form] = Form.useForm<Schemas['SeasonInputDto']>();
  const list = useQuery({
    queryKey: ['seasons', page, locale, deleted, owner],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/seasons', { params: { query: { page, pageSize: 20, deleted } } }),
      ),
  });
  const returnRef = useReturnTable(owner + scope, anchor, !!list.data && !list.isFetching);
  const change = useMutation({
    mutationFn: async ({
      action,
      row,
    }: {
      action: 'save' | 'current' | 'publish' | 'delete' | 'restore';
      row?: Season;
    }) => {
      if (action === 'save') {
        const values = await form.validateFields();
        if (selected && selected !== 'new')
          return call(() =>
            client.PATCH('/api/admin/v1/seasons/{id}', {
              params: { path: { id: selected.id } },
              body: { ...values, version: selected.version },
            }),
          );
        return call(() =>
          client.POST('/api/admin/v1/seasons', { body: { ...values, isCurrent: false, sort: 0 } }),
        );
      }
      const params = { path: { id: row!.id } };
      if (action === 'delete') {
        await call(() => client.DELETE('/api/admin/v1/seasons/{id}', { params }));
        return;
      }
      if (action === 'restore')
        return call(() => client.POST('/api/admin/v1/seasons/{id}/restore', { params }));
      return action === 'publish'
        ? call(() => client.POST('/api/admin/v1/seasons/{id}/publish', { params }))
        : call(() => client.PUT('/api/admin/v1/seasons/{id}/current', { params }));
    },
    onSuccess: async () => {
      select(null);
      await cache.invalidateQueries({ queryKey: ['seasons'] });
    },
    onError: (e) => {
      if (!(typeof e === 'object' && e && 'errorFields' in e)) error(e, form);
    },
  });
  const write = can('season:write'),
    title = pick(['赛季', 'Seasons']);
  const open = (row: Season | 'new') => {
    form.resetFields();
    form.setFieldsValue(
      row === 'new'
        ? { year: new Date().getFullYear(), name: {}, notice: {}, scheduleNote: {} }
        : row,
    );
    setLang('zh-CN');
    select(row);
  };
  return (
    <PageContainer
      className="event-desk"
      title={title}
      extra={
        write &&
        !deleted && (
          <Button type="primary" onClick={() => open('new')}>
            {pick(['新建赛季', 'New season'])}
          </Button>
        )
      }
    >
      <Checkbox checked={deleted} onChange={(e) => setFilters({ deleted: e.target.checked })}>
        {pick(['回收站', 'Recycle bin'])}
      </Checkbox>
      {list.isError && <Alert type="error" message={list.error.message} />}
      <Table<Season>
        ref={returnRef}
        rowKey="id"
        onRow={(row) => ({ onClickCapture: () => rememberRow(row.id) })}
        loading={list.isLoading}
        dataSource={list.data?.items}
        scroll={{ x: 580 }}
        pagination={{
          current: page,
          pageSize: 20,
          total: list.data?.total,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          { title: pick(['年份', 'Year']), dataIndex: 'year' },
          {
            title: title,
            render: (_, s) => (
              <Button type="link" onClick={() => open(s)}>
                {pickText(s.name, locale)}
              </Button>
            ),
          },
          {
            title: pick(['状态', 'Status']),
            render: (_, s) => (
              <Space>
                <Tag>
                  {s.status === 'PUBLISHED'
                    ? pick(['已发布', 'Published'])
                    : pick(['草稿', 'Draft'])}
                </Tag>
                {s.isCurrent && <Tag color="blue">{pick(['当前赛季', 'Current'])}</Tag>}
              </Space>
            ),
          },
          {
            title: pick(['操作', 'Actions']),
            render: (_, s) =>
              write &&
              (deleted ? (
                <Button
                  onClick={() => change.mutate({ action: 'restore', row: s })}
                  disabled={change.isPending}
                >
                  {pick(['恢复', 'Restore'])}
                </Button>
              ) : (
                <Space>
                  {!s.isCurrent && (
                    <Popconfirm
                      title={pick([
                        '将这个赛季移入回收站？',
                        'Move this season to the recycle bin?',
                      ])}
                      onConfirm={() => change.mutate({ action: 'delete', row: s })}
                    >
                      <Button danger disabled={change.isPending}>
                        {pick(['删除', 'Delete'])}
                      </Button>
                    </Popconfirm>
                  )}
                  {s.status === 'DRAFT' && (
                    <Popconfirm
                      title={pick(['发布这个赛季？', 'Publish this season?'])}
                      onConfirm={() => change.mutate({ action: 'publish', row: s })}
                    >
                      <Button disabled={change.isPending}>{pick(['发布', 'Publish'])}</Button>
                    </Popconfirm>
                  )}
                  {!s.isCurrent && s.status === 'PUBLISHED' && (
                    <Popconfirm
                      title={pick([
                        '将官网切换到这个赛季？',
                        'Switch the public site to this season?',
                      ])}
                      onConfirm={() => change.mutate({ action: 'current', row: s })}
                    >
                      <Button disabled={change.isPending}>
                        {pick(['设为当前', 'Set current'])}
                      </Button>
                    </Popconfirm>
                  )}
                </Space>
              )),
          },
        ]}
      />
      <Drawer
        rootClassName="event-sheet"
        width="min(620px, 100vw)"
        open={!!selected}
        title={title}
        onClose={() => select(null)}
        extra={
          write &&
          !deleted && (
            <Button
              type="primary"
              loading={change.isPending}
              onClick={() => change.mutate({ action: 'save' })}
            >
              {pick(['保存', 'Save'])}
            </Button>
          )
        }
      >
        <LanguageSelect value={lang} onChange={setLang} />
        <Form layout="vertical" form={form} disabled={!write || deleted}>
          <Form.Item name="year" label={pick(['年份', 'Year'])} rules={[{ required: true }]}>
            <InputNumber min={1900} max={2200} />
          </Form.Item>
          <TextField path={['name']} language={lang} required label={pick(['名称', 'Name'])} />
          <TextField
            path={['notice']}
            kind="rich"
            readOnly={!write || deleted}
            language={lang}
            label={pick(['赛季须知', 'Season notice'])}
          />
          <TextField
            path={['scheduleNote']}
            kind="long"
            language={lang}
            label={pick(['日程说明', 'Schedule notes'])}
          />
        </Form>
        {selected && selected !== 'new' && (
          <section style={{ marginTop: 24 }}>
            <h3>{pick(['章程与年度规划', 'Rules and season plan'])}</h3>
            <DocumentList
              route="seasons/{seasonId}/documents"
              keys={{ seasonId: selected.id }}
              permission="event:write"
              purpose="DOCUMENT"
              accept="application/pdf"
              hint={[
                '上传 PDF 后显示在官网赛季页顶部，例如“2027 赛季章程”“2027 年度规划”。',
                'PDFs appear at the top of the season page, e.g. the season rules or plan.',
              ]}
            />
          </section>
        )}
      </Drawer>
    </PageContainer>
  );
}
