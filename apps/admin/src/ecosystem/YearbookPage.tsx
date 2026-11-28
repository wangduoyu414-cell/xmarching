import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
} from 'antd';
import { useState } from 'react';
import type { components } from '@xmarching/api-types';
import { downloadExport } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { ResourceTable } from '../management/Resources';
import { request } from '../management/model';
import { ImageUpload, type ImageValue } from '../content/ImageUpload';

type Review = components['schemas']['AnnualReviewDto'];
type Book = components['schemas']['YearbookDto'];
export function YearbookPage() {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message, modal } = App.useApp(),
    error = useApiErrorHandler();
  const [year, setYear] = useState(new Date().getFullYear()),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const [generating, setGenerating] = useState(false),
    [subjectType, setSubjectType] = useState('TEAM'),
    [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Review>(),
    [cover, setCover] = useState<ImageValue | null>(null),
    [uploading, setUploading] = useState(false);
  const [generateForm] = Form.useForm(),
    [editForm] = Form.useForm(),
    [hideForm] = Form.useForm();
  const [hiding, setHiding] = useState(false);
  const book = useQuery({
    queryKey: ['yearbook', year, revision],
    queryFn: () => request<Book>('get', 'yearbook/{year}', { keys: { year } }),
  });
  const subjects = useQuery({
    queryKey: ['annual-subjects', subjectType, search],
    enabled: generating,
    queryFn: () =>
      request<{ id: string; name: string }[]>('get', 'annual-reviews/subjects', {
        query: { targetType: subjectType, q: search },
      }),
  });
  const refresh = () => setRevision((r) => r + 1);
  const run = async (action: () => Promise<unknown>, done?: () => void) => {
    setBusy(true);
    try {
      await action();
      message.success(pick(['已完成', 'Done']));
      refresh();
      done?.();
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };
  const command = (name: 'generate' | 'publish' | 'hide', body?: object) =>
    request<Book>('post', `yearbook/{year}/${name}`, {
      keys: { year },
      body,
      idempotencyKey: crypto.randomUUID(),
    });
  const pdf = (id?: string) =>
    run(() =>
      downloadExport(
        id ? `/api/admin/v1/annual-reviews/${id}/pdf` : `/api/admin/v1/yearbook/${year}/pdf`,
        {},
        id ? `annual-review-${year}.pdf` : `yearbook-${year}.pdf`,
      ),
    );
  const edit = (row: Review) => {
    setEditing(row);
    setCover(row.cover ? { id: row.cover.id, url: row.cover.url ?? null } : null);
    editForm.setFieldsValue({ caption: row.caption ?? '' });
  };
  return (
    <PageContainer title={pick(['年度回顾与年鉴', 'Annual reviews and yearbook'])}>
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Space wrap>
          <span>{pick(['年度', 'Year'])}</span>
          <InputNumber
            aria-label={pick(['年度', 'Year'])}
            min={1900}
            max={new Date().getFullYear()}
            value={year}
            onChange={(v) => v && setYear(v)}
          />
          <Button onClick={refresh}>{pick(['刷新', 'Refresh'])}</Button>
        </Space>
        <Alert
          type="info"
          showIcon
          message={pick([
            '个人回顾保持私密。公开年鉴只收录公开档案；封面和寄语修改后，需要再次发布。',
            'Personal reviews stay private. The yearbook includes public archives; cover and caption changes require publishing again.',
          ])}
        />
        {book.error && <Alert type="error" message={String(book.error)} />}
        <Tabs
          items={[
            {
              key: 'book',
              label: pick(['公开年鉴', 'Public yearbook']),
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <Space wrap>
                    <Tag color={book.data?.status === 'PUBLISHED' ? 'green' : 'default'}>
                      {pick(
                        book.data?.status === 'PUBLISHED'
                          ? ['已发布', 'Published']
                          : ['草稿', 'Draft'],
                      )}
                    </Tag>
                    {can('ecosystem_claims:write') && (
                      <>
                        <Button loading={busy} onClick={() => void run(() => command('generate'))}>
                          {pick(['生成乐团回顾', 'Generate team reviews'])}
                        </Button>
                        <Button
                          type="primary"
                          disabled={!book.data?.reviews.length}
                          loading={busy}
                          onClick={() =>
                            modal.confirm({
                              title: pick(['发布当前年鉴？', 'Publish this yearbook?']),
                              content: pick([
                                '当前乐团封面和寄语将对外公开。',
                                'The current team covers and captions will become public.',
                              ]),
                              onOk: () =>
                                run(() => command('publish', { version: book.data!.version })),
                            })
                          }
                        >
                          {pick(['发布年鉴', 'Publish yearbook'])}
                        </Button>
                        <Button
                          disabled={book.data?.status !== 'PUBLISHED'}
                          onClick={() => {
                            hideForm.resetFields();
                            setHiding(true);
                          }}
                        >
                          {pick(['撤下年鉴', 'Hide yearbook'])}
                        </Button>
                      </>
                    )}
                    <Button
                      loading={busy}
                      disabled={!book.data?.reviews.length}
                      onClick={() => void pdf()}
                    >
                      {pick(['下载 PDF', 'Download PDF'])}
                    </Button>
                  </Space>
                  <Space wrap>
                    {book.data?.metrics.map((m) => (
                      <Card size="small" key={m.key}>
                        <Statistic title={m.label} value={m.value} />
                      </Card>
                    ))}
                  </Space>
                  <Table<Review>
                    rowKey="id"
                    dataSource={book.data?.reviews}
                    loading={book.isLoading}
                    pagination={{ pageSize: 20 }}
                    scroll={{ x: 640 }}
                    columns={[
                      { title: pick(['乐团回顾', 'Team review']), dataIndex: 'title' },
                      { title: pick(['寄语', 'Caption']), dataIndex: 'caption' },
                      {
                        title: pick(['内容', 'Highlights']),
                        render: (_, row) =>
                          row.metrics.map((m) => `${m.label} ${m.value}`).join(' · '),
                      },
                      {
                        title: pick(['操作', 'Actions']),
                        render: (_, row) => (
                          <Space>
                            {can('ecosystem_claims:write') && (
                              <Button size="small" onClick={() => edit(row)}>
                                {pick(['编辑封面与寄语', 'Edit cover and caption'])}
                              </Button>
                            )}
                            <Button size="small" onClick={() => void pdf(row.id)}>
                              PDF
                            </Button>
                          </Space>
                        ),
                      },
                    ]}
                  />
                </Space>
              ),
            },
            {
              key: 'all',
              label: pick(['全部回顾', 'All reviews']),
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  {can('ecosystem_claims:write') && (
                    <Button
                      onClick={() => {
                        generateForm.resetFields();
                        setSubjectType('TEAM');
                        setSearch('');
                        setGenerating(true);
                      }}
                    >
                      {pick(['生成指定回顾', 'Generate a review'])}
                    </Button>
                  )}
                  <ResourceTable
                    key={`${year}-${revision}`}
                    initialFilters={{ year }}
                    resource={{
                      list: 'annual-reviews',
                      detail: 'annual-reviews/{id}',
                      columns: ['title', 'subjectType', 'year', 'generatedAt'],
                      filters: ['targetType'],
                    }}
                    rowChildren={(row) => (
                      <Button onClick={() => void pdf(String(row.id))}>
                        {pick(['下载 PDF', 'Download PDF'])}
                      </Button>
                    )}
                  />
                </Space>
              ),
            },
          ]}
        />
      </Space>
      <Modal
        open={generating}
        title={pick(['生成年度回顾', 'Generate annual review'])}
        confirmLoading={busy}
        onCancel={() => setGenerating(false)}
        onOk={() => {
          void generateForm.validateFields().then((v) =>
            run(
              () =>
                request('post', 'annual-reviews/generate', {
                  body: { year, subjectType, subjectId: v.subjectId },
                  idempotencyKey: crypto.randomUUID(),
                }),
              () => setGenerating(false),
            ),
          );
        }}
      >
        <Form form={generateForm} layout="vertical">
          <Form.Item label={pick(['对象类型', 'Subject type'])}>
            <Select
              value={subjectType}
              onChange={(v) => {
                setSubjectType(v);
                generateForm.setFieldValue('subjectId', undefined);
              }}
              options={(['TEAM', 'USER', 'PERSON', 'ORG'] as const).map((value, i) => ({
                value,
                label: pick([
                  ['乐团', '用户', '人物 / 老师', '机构'][i],
                  ['Team', 'User', 'Person / teacher', 'Organization'][i],
                ]),
              }))}
            />
          </Form.Item>
          <Form.Item
            name="subjectId"
            label={pick(['对象', 'Subject'])}
            rules={[{ required: true }]}
          >
            <Select
              showSearch
              filterOption={false}
              onSearch={setSearch}
              loading={subjects.isLoading}
              options={subjects.data?.map((r) => ({ value: r.id, label: r.name }))}
            />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        open={!!editing}
        title={pick(['编辑封面与寄语', 'Edit cover and caption'])}
        confirmLoading={busy}
        okButtonProps={{ disabled: uploading }}
        onCancel={() => setEditing(undefined)}
        onOk={() => {
          void editForm.validateFields().then((v) =>
            run(
              () =>
                request('patch', 'teams/{id}/annual-reviews/{year}', {
                  keys: { id: editing!.subjectId, year },
                  body: {
                    version: editing!.version,
                    caption: v.caption || null,
                    coverFileId: cover?.id ?? null,
                  },
                  idempotencyKey: crypto.randomUUID(),
                }),
              () => setEditing(undefined),
            ),
          );
        }}
      >
        <Form form={editForm} layout="vertical">
          <Form.Item label={pick(['封面', 'Cover'])}>
            {can('file:write') ? (
              <ImageUpload
                purpose="YEARBOOK_COVER"
                value={cover}
                onChange={setCover}
                onBusy={setUploading}
              />
            ) : (
              <span>
                {pick([
                  '上传封面需要文件管理权限',
                  'File management permission is required to upload a cover',
                ])}
              </span>
            )}
          </Form.Item>
          <Form.Item name="caption" label={pick(['寄语', 'Caption'])}>
            <Input.TextArea maxLength={240} showCount rows={3} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        open={hiding}
        title={pick(['撤下年鉴', 'Hide yearbook'])}
        confirmLoading={busy}
        onCancel={() => setHiding(false)}
        onOk={() => {
          void hideForm.validateFields().then((v) =>
            run(
              () => command('hide', { version: book.data!.version, reason: v.reason }),
              () => setHiding(false),
            ),
          );
        }}
      >
        <Form form={hideForm} layout="vertical">
          <Form.Item
            name="reason"
            label={pick(['原因', 'Reason'])}
            rules={[{ required: true, whitespace: true }]}
          >
            <Input.TextArea maxLength={1000} rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </PageContainer>
  );
}
