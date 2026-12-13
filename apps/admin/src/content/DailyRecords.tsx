import { TranslationReadiness } from './TranslationReadiness';
import { ArticleDraftDialog, ArticleDraftTag } from './ArticleDraftDialog';
import { EditorVersionNotice } from './EditorVersionNotice';
import { EditorialActions } from './EditorialActions';
import { focusEditorialError } from './editorial-errors';

import { withdrawalRevisionHint } from './articleAccess';
import { useArticleCategories } from './articleCategories';
import { dailySchedulePath } from './articleNavigation';
import './daily-records.css';
import { useDialogGuard, useDialogLeave, type ReportDialogStatus } from './useDialogLeave';
import { ApiError } from '@xmarching/api-types';
import { EventDraftDialog, EventDraftTag } from '../events/EventDraftDialog';
import { usesEventRevision } from '../events/eventDraft';
import type { TranslationKind } from './translation-readiness';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Alert, App, Button, Form, Input, Modal, Select, Space, Table } from 'antd';
import { Link } from 'react-router';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useApiErrorHandler } from '../errors';
import { useReturnTable, useTableReturn } from '../useListReturn';
import { cleanText, openPreview, pickText, useContentLocales, type LText } from './content';
import { RichTextEditor } from './LazyRichTextEditor';
import { ImageUpload, type ImageValue } from './ImageUpload';
import { request, type Row } from '../management/model';

import { hasArticleRevision } from '../pages/dailyContent';

type Kind = 'article' | 'event' | 'product';
const translationKinds: Record<Kind, TranslationKind> = {
  article: 'ARTICLE',
  event: 'EVENT',
  product: 'PRODUCT',
};
const resources = { article: 'articles', event: 'events', product: 'products' } as const;
const textFields: Record<Kind, string[]> = {
  article: ['title', 'summary', 'content'],
  event: ['name', 'summary', 'description'],
  product: ['name', 'subtitle', 'description'],
};

export function ContentList({ kind, pending = false }: { kind: Kind; pending?: boolean }) {
  const { can } = useAuth(),
    { pick } = useI18n(),
    { modal } = App.useApp();
  const { defaultLocale } = useContentLocales();
  const errors = useApiErrorHandler();
  const scope = 'daily-content:' + kind + (pending ? ':pending' : '');
  const { page, filters, anchor, owner, setPage, setFilters, rememberRow } = useTableReturn(scope, {
    q: '',
    status: undefined as string | undefined,
  });
  const [selected, select] = useState<Row>();
  const [revisionId, setRevisionId] = useState<string>();
  const reportStatus = useDialogLeave();
  const route = resources[kind];
  const q = useQuery({
    queryKey: ['daily-content', kind, page, filters, owner, pending],
    queryFn: () =>
      request<{ items: Row[]; total: number }>('get', route, {
        query: {
          page,
          pageSize: 20,
          q: filters.q.trim() || undefined,
          status: filters.status,
          queue: pending ? 'REVIEW' : undefined,
          ...(kind === 'article' ? { channel: 'NEWS' } : {}),
        },
      }),
  });
  const returnRef = useReturnTable(owner + scope, anchor, !!q.data && !q.isFetching);
  const statuses: Record<string, string> = {
    DRAFT: pick(['草稿', 'Draft']),
    ...(kind === 'product'
      ? { ON_SALE: pick(['已上架', 'On sale']), OFF_SALE: pick(['已下架', 'Off sale']) }
      : {
          PUBLISHED: pick(['已发布', 'Published']),
          ...(kind === 'event'
            ? { ARCHIVED: pick(['已归档', 'Archived']) }
            : {
                SCHEDULED: pick(['定时发布', 'Scheduled']),
                OFFLINE: pick(['已撤回', 'Withdrawn']),
              }),
        }),
  };
  const canWrite = can(kind + ':content') || can(kind + ':write');
  const action = (row: Row, name: 'publish' | 'offline') =>
    modal.confirm({
      title: pick(
        name === 'publish'
          ? ['发布此文章？', 'Publish this article?']
          : ['撤回此文章？', 'Withdraw this article?'],
      ),
      content:
        name === 'publish' ? (
          <TranslationReadiness kind="ARTICLE" record={row} publication />
        ) : row.hasDraft ? (
          pick(withdrawalRevisionHint)
        ) : (
          pick([
            '撤回后访客将无法访问此文章。',
            'Visitors will no longer be able to access this article.',
          ])
        ),
      width: name === 'publish' ? 760 : undefined,
      onOk: async () => {
        try {
          await request('post', `articles/{id}/${name}`, {
            keys: { id: String(row.id) },
            body: { expectedVersion: row.version },
          });
          await q.refetch();
        } catch (error) {
          errors(error);
          throw error;
        }
      },
    });
  return (
    <>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message={pick([
          kind === 'event'
            ? '未发布赛事可编辑草稿。已发布和归档赛事的改稿保存后自动列入赛事岗的「仅看待审图文」。审核不改变赛程、名额或费用。'
            : kind === 'article'
              ? '资讯保存为草稿。已发布资讯可另存改稿，发布人员审核后替换上线版本；定时稿仍需先撤回。'
              : '这里只修改图文介绍；保存后已公开的介绍会同步更新。',
          kind === 'event'
            ? 'Edit unpublished drafts directly. Published and archived events require a separate revision and publisher review.'
            : kind === 'article'
              ? 'Save news drafts here. Published news can have a separate revision reviewed by a publisher. Withdraw scheduled articles before editing.'
              : 'Edit descriptions here. Changes to published descriptions appear after saving.',
        ])}
      />
      <Space wrap style={{ marginBottom: 16 }}>
        {!pending && kind === 'article' && canWrite && (
          <Button
            type="primary"
            onClick={() => select({ title: {}, summary: {}, content: {}, coverFileId: null })}
          >
            {pick(['新建资讯草稿', 'New news draft'])}
          </Button>
        )}
        <Input.Search
          allowClear
          defaultValue={filters.q}
          maxLength={200}
          placeholder={pick(['搜索标题或名称', 'Search title or name'])}
          onSearch={(q) => setFilters({ q })}
        />
        <Select
          allowClear
          style={{ minWidth: 132 }}
          placeholder={pick(['全部状态', 'All statuses'])}
          value={filters.status}
          onChange={(status) => setFilters({ status })}
          options={Object.entries(statuses)
            .filter(
              ([k]) =>
                !pending ||
                (kind === 'article' ? ['DRAFT', 'PUBLISHED'] : ['PUBLISHED', 'ARCHIVED']).includes(
                  k,
                ),
            )
            .map(([value, label]) => ({ value, label }))}
        />
      </Space>
      {q.isError && <Alert type="error" message={q.error.message} />}
      <Table<Row>
        className="daily-records"
        ref={returnRef}
        rowKey="id"
        scroll={{ x: 620 }}
        onRow={(row) => ({ onClickCapture: () => rememberRow(String(row.id)) })}
        loading={q.isFetching}
        dataSource={q.data?.items}
        pagination={{
          current: page,
          total: q.data?.total,
          pageSize: 20,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: pick(['标题', 'Title']),
            render: (_, row) => pickText((row.title ?? row.name) as LText, defaultLocale),
          },
          {
            title: pick(['状态', 'Status']),
            render: (_, row) => (
              <Space wrap>
                {statuses[String(row.status)] ?? String(row.status)}
                {kind === 'article' && hasArticleRevision(row) && <ArticleDraftTag />}
                {kind === 'event' && row.hasDraft === true && <EventDraftTag />}
              </Space>
            ),
          },
          {
            title: pick(['操作', 'Actions']),
            render: (_, row) => (
              <Space wrap>
                {kind === 'article' &&
                  row.status === 'PUBLISHED' &&
                  (canWrite || can('article:publish')) && (
                    <Button size="small" onClick={() => setRevisionId(String(row.id))}>
                      {hasArticleRevision(row) && can('article:publish')
                        ? pick(['审核改稿', 'Review revision'])
                        : pick(['改稿与审核', 'Revise and review'])}
                    </Button>
                  )}
                {kind === 'event' &&
                  usesEventRevision(row.status) &&
                  (canWrite || row.hasDraft === true) && (
                    <Button size="small" onClick={() => setRevisionId(String(row.id))}>
                      {can('event:publish') && row.hasDraft
                        ? pick(['审核改稿', 'Review revision'])
                        : canWrite
                          ? pick(['图文改稿', 'Revise content'])
                          : pick(['查看改稿', 'View revision'])}
                    </Button>
                  )}
                {canWrite && (kind !== 'event' || row.status === 'DRAFT') && (
                  <Button
                    size="small"
                    disabled={
                      kind === 'article' && ['PUBLISHED', 'SCHEDULED'].includes(String(row.status))
                    }
                    onClick={() => select(row)}
                  >
                    {pick(['编辑图文', 'Edit content'])}
                  </Button>
                )}
                <Button
                  size="small"
                  onClick={() =>
                    void openPreview(
                      kind,
                      String(row.id),
                      defaultLocale,
                      kind === 'event' && typeof row.version === 'number'
                        ? { eventVersion: row.version }
                        : undefined,
                    ).catch(errors)
                  }
                >
                  {kind === 'event' && row.hasDraft
                    ? pick(['预览改稿', 'Preview revision'])
                    : pick(['预览', 'Preview'])}
                </Button>
                {kind === 'article' && (canWrite || can('article:publish')) && (
                  <EditorialActions
                    kind="article"
                    id={String(row.id)}
                    version={Number(row.version)}
                    onChanged={() => q.refetch()}
                  />
                )}
                {kind === 'article' &&
                  can('article:publish') &&
                  ['DRAFT', 'OFFLINE'].includes(String(row.status)) && (
                    <Link to={dailySchedulePath(String(row.id), pending)}>
                      {pick(['定时发布', 'Schedule'])}
                    </Link>
                  )}
                {kind === 'article' && can('article:publish') && (
                  <Button
                    size="small"
                    onClick={() =>
                      action(
                        row,
                        ['PUBLISHED', 'SCHEDULED'].includes(String(row.status))
                          ? 'offline'
                          : 'publish',
                      )
                    }
                  >
                    {pick(
                      ['PUBLISHED', 'SCHEDULED'].includes(String(row.status))
                        ? ['撤回', 'Withdraw']
                        : ['发布', 'Publish'],
                    )}
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />
      {selected && (
        <ContentEditor
          key={String(selected.id) + ':' + String(selected.version)}
          kind={kind}
          initial={selected}
          reportStatus={reportStatus}
          close={() => select(undefined)}
          reloadRow={async () => {
            const row = await request<Row>('get', route + '/{id}', {
              keys: { id: String(selected.id) },
            });
            const revision =
              (kind === 'event' && usesEventRevision(row.status)) ||
              (kind === 'article' && row.status === 'PUBLISHED');
            if (row.deletedAt || revision || (kind === 'article' && row.status === 'SCHEDULED')) {
              select(undefined);
              if (!row.deletedAt && revision) setRevisionId(String(row.id));
            } else select(row);
            void q.refetch();
          }}
        />
      )}
      {revisionId &&
        (kind === 'event' ? (
          <EventDraftDialog
            id={revisionId}
            reportStatus={reportStatus}
            close={() => setRevisionId(undefined)}
          />
        ) : (
          <ArticleDraftDialog
            id={revisionId}
            reportStatus={reportStatus}
            close={() => setRevisionId(undefined)}
          />
        ))}
    </>
  );
}

function ContentEditor({
  kind,
  initial,
  reportStatus,
  close,
  reloadRow,
}: {
  kind: Kind;
  initial: Row;
  reportStatus: ReportDialogStatus;
  close: () => void;
  reloadRow: () => Promise<void>;
}) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp(),
    cache = useQueryClient();
  const errors = useApiErrorHandler();
  const { locales, defaultLocale, loading } = useContentLocales();
  const [selectedLanguage, setLanguage] = useState(''),
    [conflict, setConflict] = useState(false),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false);
  const ready = locales.some((locale) => locale.isDefault);
  const language = locales.some((locale) => locale.code === selectedLanguage)
    ? selectedLanguage
    : defaultLocale;
  const leave = useDialogGuard(reportStatus, dirty, busy);
  const [form] = Form.useForm();
  const currentDraft = Form.useWatch([], { form, preserve: true }) as
    Record<string, unknown> | undefined;
  const categories = useArticleCategories(kind === 'article' && !initial.id ? 'news' : undefined);
  const attemptClose = () => leave(close);
  const save = async () => {
    if (
      !ready ||
      busy ||
      conflict ||
      (kind === 'event' &&
        (initial.status !== 'DRAFT' || !(can('event:write') || can('event:content'))))
    )
      return;
    const draft = form.getFieldsValue(true) as Row;
    const titleField = kind === 'article' ? 'title' : 'name';
    if (!(draft[titleField] as LText | undefined)?.[defaultLocale]?.trim()) {
      setLanguage(defaultLocale);
      message.warning(pick(['请填写默认语言的标题。', 'Enter the default language title.']));
      return;
    }
    const body: Row = { version: initial.version };
    for (const field of textFields[kind])
      body[field] = cleanText((draft[field] ?? {}) as LText, locales);
    if (kind !== 'product') body.coverFileId = (draft.cover as ImageValue | null)?.id ?? null;
    else
      body.images = ((draft.images ?? []) as (ImageValue | null)[])
        .filter((image): image is ImageValue => !!image)
        .map((image) => image.id);
    setBusy(true);
    try {
      if (initial.id)
        await request('patch', `${resources[kind]}/{id}`, {
          keys: { id: String(initial.id) },
          body,
        });
      else {
        delete body.version;
        await request('post', 'articles', {
          body: {
            ...body,
            slug: `news-${crypto.randomUUID()}`,
            categoryCode: draft.categoryCode,
            tags: [],
            pinned: false,
            seo: { title: {}, description: {} },
          },
        });
      }
      await cache.invalidateQueries({ queryKey: ['daily-content', kind] });
      if (kind === 'event') void cache.invalidateQueries({ queryKey: ['events'] });
      message.success(
        kind === 'product' && initial.status === 'ON_SALE'
          ? pick(['商品图文已更新，请核对官网。', 'Product updated. Check the website.'])
          : pick(['内容已保存', 'Content saved']),
      );
      close();
    } catch (error) {
      if (kind === 'article' && focusEditorialError(form, error, locales, setLanguage)) return;
      if (initial.id && error instanceof ApiError && error.code === 'VERSION_CONFLICT') {
        setConflict(true);
        void cache.invalidateQueries({ queryKey: ['daily-content', kind] });
      }
      errors(error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      width={900}
      title={
        kind === 'event'
          ? pick(['编辑赛事草稿', 'Edit event draft'])
          : pick(['编辑核准图文', 'Edit approved content'])
      }
      onCancel={attemptClose}
      confirmLoading={busy}
      okButtonProps={{ disabled: conflict || !ready }}
      onOk={() => form.submit()}
      okText={
        kind === 'product'
          ? initial.status === 'ON_SALE'
            ? pick(['确认更新在售商品', 'Update live product'])
            : pick(['保存商品图文', 'Save product content'])
          : pick(['保存草稿', 'Save draft'])
      }
    >
      {kind === 'product' && initial.status === 'ON_SALE' && (
        <Alert
          showIcon
          type="warning"
          message={pick([
            '本次修改会直接更新在售商品的列表和详情，价格与库存不变。',
            'Saving updates the live product listing and detail. Price and stock are unchanged.',
          ])}
        />
      )}
      {conflict && <EditorVersionNotice reload={() => reloadRow().catch(errors)} />}
      {categories.isError && <Alert type="error" showIcon message={categories.error.message} />}
      {!ready && !loading && (
        <Alert
          type="error"
          message={pick(['语言清单不可用', 'Languages unavailable'])}
          action={
            <Button onClick={() => void cache.invalidateQueries({ queryKey: ['content-locales'] })}>
              {pick(['重试', 'Retry'])}
            </Button>
          }
        />
      )}
      <Form
        form={form}
        layout="vertical"
        disabled={busy}
        onFinish={() => void save()}
        onFinishFailed={(error) => {
          if (kind !== 'article' || !focusEditorialError(form, error, locales, setLanguage))
            setLanguage(defaultLocale);
        }}
        initialValues={{ ...initial, cover: initial.coverFileId }}
        onValuesChange={() => setDirty(true)}
      >
        {!initial.id && (
          <Form.Item
            name="categoryCode"
            label={pick(['资讯分类', 'News category'])}
            rules={[{ required: true }]}
          >
            <Select
              loading={categories.isFetching}
              options={categories.data
                ?.filter((item) => item.channel === 'NEWS' && item.enabled)
                .map((item) => ({
                  value: String(item.code),
                  label: pickText(item.name as LText, defaultLocale),
                }))}
            />
          </Form.Item>
        )}
        <Select
          aria-label={pick(['内容语言', 'Content language'])}
          loading={loading}
          disabled={!ready || busy}
          value={ready ? language : undefined}
          onChange={setLanguage}
          options={locales.map((l) => ({ value: l.code, label: l.name }))}
          style={{ minWidth: 200, marginBottom: 16 }}
        />
        {locales
          .filter((l) => l.code === language)
          .map((l) => (
            <div key={l.code} hidden={l.code !== language}>
              {textFields[kind].map((field) => (
                <Form.Item
                  key={field}
                  name={[field, l.code]}
                  label={pick(
                    field === 'title' || field === 'name'
                      ? ['标题', 'Title']
                      : field === 'summary' || field === 'subtitle'
                        ? ['摘要', 'Summary']
                        : ['正文', 'Content'],
                  )}
                  rules={
                    l.isDefault && (field === 'title' || field === 'name')
                      ? [{ required: true, whitespace: true }]
                      : []
                  }
                >
                  {field === 'content' || field === 'description' ? (
                    <RichTextEditor minHeight={260} disabled={busy || conflict} onBusy={setBusy} />
                  ) : (
                    <Input.TextArea autoSize={{ minRows: 1, maxRows: 5 }} />
                  )}
                </Form.Item>
              ))}
            </div>
          ))}
        {kind !== 'product' && (kind !== 'event' || can('file:content') || can('file:write')) && (
          <Form.Item name="cover" label={pick(['封面', 'Cover'])}>
            <ImageUpload
              placement={kind}
              savedId={(initial.coverFileId as ImageValue | null)?.id ?? null}
              onBusy={setBusy}
            />
          </Form.Item>
        )}
        <TranslationReadiness
          kind={translationKinds[kind]}
          record={initial}
          language={language}
          draft={currentDraft}
          dirty={dirty}
          onSelectLanguage={setLanguage}
        />
        {kind === 'product' && (
          <Form.List name="images">
            {(fields, { add, remove }) => (
              <div>
                {fields.map((field) => (
                  <Form.Item key={field.key} name={field.name} className="desk-subrecord">
                    <ImageUpload
                      placement={field.name === 0 ? 'product' : 'productDetail'}
                      savedId={(initial.images as ImageValue[])?.[field.name]?.id ?? null}
                      onBusy={setBusy}
                      onRemove={() => {
                        remove(field.name);
                        setDirty(true);
                      }}
                    />
                  </Form.Item>
                ))}
                <Button
                  disabled={busy}
                  onClick={() => {
                    add(null);
                    setDirty(true);
                  }}
                >
                  {pick(['添加商品图片', 'Add product image'])}
                </Button>
              </div>
            )}
          </Form.List>
        )}
      </Form>
    </Modal>
  );
}
