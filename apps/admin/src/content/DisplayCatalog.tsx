import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Drawer, Form, Input, Select, Space, Table } from 'antd';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { webUrl } from '../config';
import { fieldsFor, isRow, request, type Row } from '../management/model';
import { DisplayUpload, payload, RecordFields, UploadActivity } from '../management/Fields';
import { pickText, useContentLocales, type LText } from './content';
import { displayCatalog, displayFields, type DisplayKey } from './display-catalog';
import { useDailyLeave } from './useDailyLeave';

type Props = { resource: DisplayKey };
function caption(row: Row, language: string) {
  return pickText((row.name ?? row.title ?? row.label ?? {}) as LText, language) || '—';
}
function DisplayEdit({
  resource,
  row,
  close,
  reload,
}: Props & { row: Row; close: () => void; reload: () => Promise<boolean> }) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message, modal } = App.useApp();
  const cache = useQueryClient(),
    { locales, defaultLocale } = useContentLocales();
  const [draft, change] = useState(row),
    [uploads, upload] = useState(0),
    [busy, setBusy] = useState(false),
    [failure, fail] = useState('');
  const [lang, select] = useState(defaultLocale);
  const route = resource + '/{id}',
    spec = fieldsFor(route, 'patch');
  const allowed = displayFields(resource, row, can('file:content') || can('file:write'));
  const schema = {
    ...spec,
    properties: Object.fromEntries(['version', ...allowed].map((k) => [k, spec.properties![k]])),
  };
  const patch = payload(schema, draft, row);
  const dirty = Object.keys(patch).some((k) => k !== 'version');
  const locked = busy || uploads > 0;
  const tryClose = useDailyLeave(dirty, locked);
  const title = caption(row, defaultLocale);
  const save = () =>
    modal.confirm({
      title: pick(['确认更新官网？', 'Update the public site?']),
      content: title + ' · ' + pick(displayCatalog[resource].impact),
      okText: pick(['更新官网', 'Update site']),
      onOk: async () => {
        setBusy(true);
        fail('');
        try {
          await request('patch', route, { keys: { id: String(row.id) }, body: patch });
          await Promise.all([
            cache.invalidateQueries({ queryKey: ['daily-display', resource] }),
            cache.invalidateQueries({ queryKey: ['desk', resource] }),
          ]);
          message.success(pick(['已更新，请核对官网展示', 'Saved. Check the published page.']));
          close();
        } catch (e) {
          fail((e as Error).message);
          await cache.invalidateQueries({ queryKey: ['daily-display', resource] });
        } finally {
          setBusy(false);
        }
      },
    });
  return (
    <Drawer
      open
      rootClassName="event-sheet"
      width="min(650px, 100vw)"
      title={title}
      onClose={() => tryClose(close)}
      footer={
        <Space wrap>
          <Button disabled={locked} onClick={() => tryClose(close)}>
            {pick(['关闭', 'Close'])}
          </Button>
          <Button
            type="primary"
            loading={busy}
            disabled={locked || !dirty || !locales.some((l) => l.code === lang)}
            onClick={save}
          >
            {pick(['核对并更新官网', 'Review & update'])}
          </Button>
        </Space>
      }
    >
      <Alert showIcon type="info" message={pick(displayCatalog[resource].impact)} />
      {failure && (
        <Alert
          showIcon
          type="error"
          message={failure}
          description={pick([
            '当前修改仍在，请先复制需要保留的内容。',
            'Your edits remain here. Copy anything you want to keep.',
          ])}
          action={
            <Button
              disabled={locked}
              onClick={() =>
                tryClose(async () => {
                  setBusy(true);
                  try {
                    if (!(await reload()))
                      fail(
                        pick([
                          '列表中找不到更新的版本，请核对搜索条件或展示状态。',
                          'No newer version in this list. Check filters and visibility.',
                        ]),
                      );
                  } finally {
                    setBusy(false);
                  }
                })
              }
            >
              {pick(['重读最新版', 'Reload latest'])}
            </Button>
          }
        />
      )}
      <Form layout="vertical" component="div" disabled={busy}>
        <Select
          style={{ marginBlock: 16, minWidth: 180 }}
          aria-label={pick(['内容语言', 'Language'])}
          disabled={locked}
          options={locales.map((l) => ({ value: l.code, label: l.name }))}
          value={lang}
          onChange={select}
        />
        <DisplayUpload.Provider value>
          <UploadActivity.Provider
            value={(adding) => upload((n) => Math.max(0, n + (adding ? 1 : -1)))}
          >
            <RecordFields
              resource={resource}
              schema={schema}
              baseline={row}
              uploading={locked}
              language={lang}
              value={draft}
              onChange={(v, k) => change((old) => ({ ...old, [k]: v[k] }))}
            />
          </UploadActivity.Provider>
        </DisplayUpload.Provider>
      </Form>
    </Drawer>
  );
}

export function DisplayCatalog({ resource }: Props) {
  const { pick } = useI18n(),
    { locales, defaultLocale } = useContentLocales();
  const [page, move] = useState(1),
    [keyword, setKeyword] = useState(''),
    [selected, edit] = useState<Row>();
  const info = displayCatalog[resource];
  const list = useQuery({
    queryKey: ['daily-display', resource, page, keyword],
    queryFn: () =>
      request<{ items: Row[]; total: number }>('get', resource, {
        query: {
          q: keyword || undefined,
          page,
          pageSize: 15,
          ...(resource === 'experts' || resource === 'bases'
            ? { status: 'PUBLISHED' }
            : { enabled: true }),
        },
      }),
  });
  return (
    <div>
      <div className="daily-tools">
        <Input.Search
          style={{ maxWidth: 340 }}
          allowClear
          placeholder={pick(['按名称或标题查找', 'Search by title'])}
          maxLength={200}
          onSearch={(v) => {
            setKeyword(v.trim());
            move(1);
          }}
        />
        <a target="_blank" rel="noreferrer" href={webUrl(defaultLocale, info.page)}>
          {pick(['查看官网', 'View website'])} ↗
        </a>
      </div>
      {list.isError && <Alert type="error" message={list.error.message} />}
      <Table<Row>
        dataSource={list.data?.items}
        loading={list.isFetching}
        rowKey="id"
        pagination={{
          current: page,
          total: list.data?.total,
          pageSize: 15,
          onChange: move,
          showSizeChanger: false,
        }}
        columns={[
          {
            title: pick(info.name),
            render: (_, row) => {
              const media =
                row.photoFileId ??
                row.avatarFileId ??
                row.coverFileId ??
                row.logoFileId ??
                (isRow(row.imagePc) ? row.imagePc[defaultLocale] : null);
              return (
                <div className="daily-display-row">
                  {isRow(media) && typeof media.url === 'string' && <img alt="" src={media.url} />}
                  <div>
                    {caption(row, defaultLocale)}
                    <small>
                      {[
                        row.value,
                        row.linkType === 'EVENT'
                          ? pick(['标题随赛事同步', 'Linked event title'])
                          : undefined,
                        row.featured ? pick(['首页推荐', 'Featured']) : undefined,
                        typeof row.sort === 'number' && ['banners', 'partners'].includes(resource)
                          ? pick(['排序 ', 'Order ']) + row.sort
                          : undefined,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </div>
                </div>
              );
            },
          },
          {
            title: pick(['操作', 'Action']),
            width: 120,
            render: (_, row) => (
              <Button
                disabled={!locales.length || list.isError || list.isFetching}
                onClick={() => edit(row)}
              >
                {pick(['编辑展示', 'Edit'])}
              </Button>
            ),
          },
        ]}
      />
      {selected && (
        <DisplayEdit
          key={String(selected.id) + ':' + String(selected.version)}
          resource={resource}
          row={selected}
          reload={async () => {
            const fresh = await list.refetch();
            const latest = fresh.data?.items.find((item) => item.id === selected.id);
            if (fresh.isError || !latest || latest.version === selected.version) return false;
            edit(latest);
            return true;
          }}
          close={() => edit(undefined)}
        />
      )}
    </div>
  );
}
