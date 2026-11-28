import { PageContainer } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Drawer,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import type { components } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useRetryKey } from './shared';
import {
  GuardianBindings,
  SCHOOL_QUERY,
  SCHOOL_STATUS,
  SchoolAction,
  SchoolAffiliations,
  SchoolTeams,
} from './SchoolPeople';

type School = components['schemas']['SchoolDto'];
type SchoolRequest = components['schemas']['SchoolRequestDto'];
const TYPES = {
  PRIMARY: '小学',
  JUNIOR: '初中',
  SENIOR: '高中',
  COMPLETE: '完全中学',
  NINE_YEAR: '九年一贯制',
  UNIVERSITY: '大学',
  OTHER: '其他 / 待核实',
};
const SOURCE = {
  PUBLIC_LIST: '公开名录',
  ALLIANCE: '联盟录入',
  USER_REQUEST: '用户申请',
  DEMO: '演示',
};
type Edit =
  | { kind: 'edit'; school?: School }
  | { kind: 'review'; request: SchoolRequest }
  | { kind: 'merge'; schools: School[] };
type Values = components['schemas']['SchoolInputDto'] & {
  status?: 'ACTIVE' | 'DISABLED';
  decision: 'APPROVE' | 'REJECT';
  mergeIntoId?: string;
  targetId: string;
  reason: string;
};
function SchoolEditor({ edit, onClose }: { edit: Edit; onClose: () => void }) {
  const [form] = Form.useForm<Values>(),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState('');
  const cache = useQueryClient(),
    error = useApiErrorHandler(),
    retry = useRetryKey(),
    { message } = App.useApp();
  const candidates = useQuery({
    queryKey: [...SCHOOL_QUERY, 'choices', search],
    enabled: edit.kind !== 'edit',
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/schools', {
          params: { query: { q: search, status: 'ACTIVE', pageSize: 100 } },
        }),
      ),
  });
  const decision = Form.useWatch('decision', form);
  const save = async () => {
    const v = await form.validateFields().catch(() => null);
    if (!v) return;
    const header = { 'Idempotency-Key': retry({ edit, v }) };
    setBusy(true);
    try {
      if (edit.kind === 'edit') {
        const body = {
          name: v.name,
          aliases: v.aliases ?? [],
          regionCode: v.regionCode,
          type: v.type,
        };
        if (edit.school)
          await call(() =>
            client.PATCH('/api/admin/v1/schools/{id}', {
              params: { path: { id: edit.school!.id }, header },
              body: { ...body, status: v.status, version: edit.school!.version },
            }),
          );
        else await call(() => client.POST('/api/admin/v1/schools', { params: { header }, body }));
      } else if (edit.kind === 'review') {
        await call(() =>
          client.POST('/api/admin/v1/school-requests/{id}/review', {
            params: { path: { id: edit.request.id }, header },
            body: {
              version: edit.request.version,
              decision: v.decision,
              reason: v.reason,
              ...(v.decision === 'APPROVE' && v.mergeIntoId ? { mergeIntoId: v.mergeIntoId } : {}),
            },
          }),
        );
      } else
        await call(() =>
          client.POST('/api/admin/v1/schools/merge', {
            params: { header },
            body: {
              sourceIds: edit.schools.map((s) => s.id),
              targetId: v.targetId,
              reason: v.reason,
            },
          }),
        );
      await cache.invalidateQueries({ queryKey: SCHOOL_QUERY });
      message.success('学校记录已更新');
      onClose();
    } catch (e) {
      error(e, form);
    } finally {
      setBusy(false);
    }
  };
  const excluded = edit.kind === 'merge' ? edit.schools.map((s) => s.id) : [];
  const choices = candidates.data?.items
    .filter((s) => !excluded.includes(s.id))
    .map((s) => ({ value: s.id, label: s.name + ' · ' + s.regionCode }));
  return (
    <Modal
      open
      title={
        edit.kind === 'edit'
          ? edit.school
            ? '编辑学校'
            : '新增学校'
          : edit.kind === 'review'
            ? '审核学校申请'
            : '合并重复学校'
      }
      onCancel={onClose}
      onOk={() => void save()}
      confirmLoading={busy}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={
          edit.kind === 'edit'
            ? (edit.school ?? { type: 'OTHER', regionCode: 'CN-BJ' })
            : { decision: 'APPROVE' }
        }
      >
        {edit.kind === 'edit' ? (
          <>
            <Form.Item name="name" label="学校名称" rules={[{ required: true, whitespace: true }]}>
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="aliases" label="别名">
              <Select mode="tags" tokenSeparators={['，', ',']} />
            </Form.Item>
            <Form.Item
              name="regionCode"
              label="区域代码"
              extra="使用区域设置中已启用的代码，如 CN-BJ。"
              rules={[{ required: true }]}
            >
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="type" label="学校类型" rules={[{ required: true }]}>
              <Select options={Object.entries(TYPES).map(([value, label]) => ({ value, label }))} />
            </Form.Item>
            {edit.school && (
              <Form.Item name="status" label="状态">
                <Select
                  options={['ACTIVE', 'DISABLED'].map((value) => ({
                    value,
                    label: SCHOOL_STATUS[value],
                  }))}
                />
              </Form.Item>
            )}
          </>
        ) : (
          <>
            {edit.kind === 'review' ? (
              <>
                <Typography.Paragraph>
                  {edit.request.name} · {edit.request.regionCode}
                  <br />
                  {edit.request.note}
                </Typography.Paragraph>
                <Form.Item name="decision" label="结果" rules={[{ required: true }]}>
                  <Select
                    options={[
                      { value: 'APPROVE', label: '通过' },
                      { value: 'REJECT', label: '驳回' },
                    ]}
                  />
                </Form.Item>
                {decision === 'APPROVE' && (
                  <Form.Item
                    name="mergeIntoId"
                    label="关联已有学校（可选）"
                    extra="未选时按申请新建学校。"
                  >
                    <Select
                      showSearch
                      filterOption={false}
                      onSearch={setSearch}
                      loading={candidates.isLoading}
                      options={choices}
                      allowClear
                    />
                  </Form.Item>
                )}
              </>
            ) : (
              <>
                <Alert
                  type="warning"
                  message="所选记录将并入目标学校"
                  description={
                    '归属与乐团一并迁移。请先处理来源学校已指派的职责和专属策略。来源：' +
                    edit.schools.map((s) => s.name).join('、')
                  }
                />
                <Form.Item name="targetId" label="保留的学校" rules={[{ required: true }]}>
                  <Select
                    showSearch
                    filterOption={false}
                    onSearch={setSearch}
                    loading={candidates.isLoading}
                    options={choices}
                  />
                </Form.Item>
              </>
            )}
            {candidates.error && <Alert type="error" message="候选学校加载失败" />}
            <Form.Item
              name="reason"
              label="处理说明"
              rules={[{ required: true, whitespace: true }]}
            >
              <Input.TextArea rows={3} maxLength={200} showCount />
            </Form.Item>
          </>
        )}
      </Form>
    </Modal>
  );
}
function SchoolRequests({ onEdit }: { onEdit: (edit: Edit) => void }) {
  const [page, setPage] = useState(1),
    [status, setStatus] = useState('PENDING'),
    canWrite = useAuth().can('ecosystem_schools:write');
  const rows = useQuery({
    queryKey: [...SCHOOL_QUERY, 'requests', status, page],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/school-requests', {
          params: { query: { page, status: status || undefined } },
        }),
      ),
  });
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Select
        aria-label="学校申请状态"
        style={{ width: 180 }}
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        options={[
          { value: '', label: '全部状态' },
          ...['PENDING', 'APPROVED', 'REJECTED', 'MERGED'].map((value) => ({
            value,
            label: SCHOOL_STATUS[value],
          })),
        ]}
      />
      {rows.error && (
        <Alert
          type="error"
          message="学校申请加载失败"
          action={<Button onClick={() => void rows.refetch()}>重试</Button>}
        />
      )}
      <Table
        rowKey="id"
        loading={rows.isLoading}
        dataSource={rows.data?.items}
        pagination={{
          current: page,
          total: rows.data?.total,
          pageSize: 20,
          onChange: setPage,
          showSizeChanger: false,
        }}
        columns={[
          { title: '学校名称', dataIndex: 'name' },
          { title: '区域', dataIndex: 'regionCode' },
          { title: '类型', dataIndex: 'type', render: (t: keyof typeof TYPES) => TYPES[t] },
          { title: '状态', dataIndex: 'status', render: (s: string) => SCHOOL_STATUS[s] },
          {
            title: '操作',
            render: (_, r) =>
              canWrite &&
              r.status === 'PENDING' && (
                <Button type="link" onClick={() => onEdit({ kind: 'review', request: r })}>
                  审核
                </Button>
              ),
          },
        ]}
      />
    </Space>
  );
}
export function SchoolsPage() {
  const [q, setQ] = useState(''),
    [page, setPage] = useState(1),
    [edit, setEdit] = useState<Edit>();
  const [selected, setSelected] = useState<School[]>([]),
    [detail, setDetail] = useState<School>();
  const canWrite = useAuth().can('ecosystem_schools:write'),
    { modal } = App.useApp();
  const rows = useQuery({
    queryKey: [...SCHOOL_QUERY, 'list', page, q],
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/schools', { params: { query: { q, page } } })),
  });
  return (
    <PageContainer title="学校与监护" subTitle="维护学校名录、审核归属与入团、处理监护关系">
      <Tabs
        items={[
          {
            key: 'schools',
            label: '学校库',
            children: (
              <Space direction="vertical" style={{ width: '100%' }}>
                <Space wrap>
                  <Input.Search
                    aria-label="搜索学校"
                    placeholder="学校名称或别名"
                    allowClear
                    onSearch={(v) => {
                      setQ(v);
                      setPage(1);
                      setSelected([]);
                    }}
                  />
                  {canWrite && (
                    <>
                      <Button type="primary" onClick={() => setEdit({ kind: 'edit' })}>
                        新增学校
                      </Button>
                      <Button
                        disabled={!selected.length}
                        onClick={() => setEdit({ kind: 'merge', schools: selected })}
                      >
                        合并所选记录
                      </Button>
                      <SchoolAction
                        label="导入北京高中名录"
                        title="导入 2026 北京高中名录（356 所）"
                        action={async (reason, header) => {
                          const result = await call(() =>
                            client.POST('/api/admin/v1/schools/import', {
                              params: { header },
                              body: { dataset: 'BEIJING_HIGH_SCHOOLS_2026', reason },
                            }),
                          );
                          modal.info({
                            title: '名录导入完成',
                            content:
                              '新增 ' +
                              result.created +
                              ' 所；已有 ' +
                              result.skipped +
                              ' 所保留。学段类型请在核实后补充。',
                          });
                        }}
                      />
                    </>
                  )}
                  <Button onClick={() => void rows.refetch()}>刷新</Button>
                </Space>
                <Typography.Paragraph type="secondary">
                  公开名录用于学校检索，联盟关系须另行核实。新功能默认关闭，可在功能设置中开启验收。
                </Typography.Paragraph>
                {rows.error && (
                  <Alert
                    type="error"
                    message="学校列表加载失败"
                    action={<Button onClick={() => void rows.refetch()}>重试</Button>}
                  />
                )}
                <Table<School>
                  rowKey="id"
                  loading={rows.isLoading}
                  dataSource={rows.data?.items}
                  scroll={{ x: 800 }}
                  rowSelection={
                    canWrite
                      ? {
                          selectedRowKeys: selected.map((s) => s.id),
                          onChange: (_, records) => setSelected(records),
                          getCheckboxProps: (r) => ({ disabled: r.status === 'MERGED' }),
                        }
                      : undefined
                  }
                  pagination={{
                    current: page,
                    pageSize: 20,
                    total: rows.data?.total,
                    showSizeChanger: false,
                    onChange: (p) => {
                      setPage(p);
                      setSelected([]);
                    },
                  }}
                  columns={[
                    {
                      title: '学校',
                      dataIndex: 'name',
                      render: (_, r) => (
                        <Button type="link" onClick={() => setDetail(r)}>
                          {r.name}
                        </Button>
                      ),
                    },
                    { title: '区域', dataIndex: 'regionCode' },
                    {
                      title: '类型',
                      dataIndex: 'type',
                      render: (t: keyof typeof TYPES) => TYPES[t],
                    },
                    {
                      title: '来源',
                      dataIndex: 'source',
                      render: (s: keyof typeof SOURCE) => SOURCE[s],
                    },
                    {
                      title: '状态',
                      dataIndex: 'status',
                      render: (s: string) => <Tag>{SCHOOL_STATUS[s]}</Tag>,
                    },
                    {
                      title: '操作',
                      render: (_, r) =>
                        canWrite &&
                        r.status !== 'MERGED' && (
                          <Button type="link" onClick={() => setEdit({ kind: 'edit', school: r })}>
                            编辑
                          </Button>
                        ),
                    },
                  ]}
                />
              </Space>
            ),
          },
          { key: 'requests', label: '学校申请', children: <SchoolRequests onEdit={setEdit} /> },
          { key: 'guardians', label: '监护关系', children: <GuardianBindings /> },
        ]}
      />
      {edit && (
        <SchoolEditor
          edit={edit}
          onClose={() => {
            setEdit(undefined);
            setSelected([]);
          }}
        />
      )}
      <Drawer
        open={!!detail}
        onClose={() => setDetail(undefined)}
        title={detail?.name}
        size="large"
        destroyOnHidden
      >
        {detail && (
          <Tabs
            key={detail.id}
            items={[
              {
                key: 'affiliations',
                label: '学生归属',
                children: <SchoolAffiliations id={detail.id} />,
              },
              { key: 'teams', label: '乐团与邀请码', children: <SchoolTeams id={detail.id} /> },
            ]}
          />
        )}
      </Drawer>
    </PageContainer>
  );
}
