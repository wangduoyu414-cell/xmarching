import { resultChanges, type ResultWorkspace } from './resultChanges';
import { SocialDesk } from './SocialDesk';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Input,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
} from 'antd';
import contract from 'virtual:desk-contract';
import { useAuth } from '../auth';
import { downloadExport } from '../api';
import { uploadFile } from '../content/content';
import { useI18n, type Bilingual } from '../i18n';
import { ReferenceSelect, payload } from './Fields';
import { describe, Filters, FormSheet, ResourceTable } from './Resources';
import { ChannelStatus } from './PaymentRecords';
import { resources } from './catalog';
import {
  display,
  fieldsFor,
  isRow,
  label,
  money,
  request,
  rowsOf,
  type Params,
  type Row,
} from './model';

const settings: Record<string, [string, Bilingual]> = {
  'app.basic': ['AppBasicSettingDto', ['应用信息', 'Application']],
  'site.basic': ['SiteBasicSettingDto', ['站点名称与标志', 'Name and logo']],
  'site.contact': ['SiteContactSettingDto', ['联系方式', 'Contact']],
  'site.icp': ['SiteIcpSettingDto', ['备案信息', 'Site registration']],
  'site.social': ['SocialSettingItemDto', ['社交账号', 'Social profiles']],
  'site.seo': ['SiteSeoSettingDto', ['搜索摘要', 'Search descriptions']],
  features: ['FeaturesSettingDto', ['功能开关', 'Features']],
  'auth.policy': ['AuthPolicySettingDto', ['账号策略', 'Account rules']],
  'sms.limits': ['SmsLimitsSettingDto', ['短信限额', 'SMS limits']],
  'email.limits': ['EmailLimitsSettingDto', ['邮件限额', 'Email limits']],
  'captcha.scenes': ['CaptchaSettingDto', ['人机验证', 'Captcha']],
  'i18n.config': ['I18nSettingDto', ['语言设置', 'Language settings']],
  'fx.config': ['FxSettingDto', ['汇率设置', 'Exchange rate settings']],
  'order.config': ['OrderSettingDto', ['订单规则', 'Order rules']],
  'registration.config': ['RegistrationSettingDto', ['报名规则', 'Registration rules']],
  'membership.config': ['MembershipSettingDto', ['会员规则', 'Membership rules']],
  'message.config': ['MessageSettingDto', ['留言规则', 'Message rules']],
  'vote.config': ['VoteSettingDto', ['投票规则', 'Voting rules']],
  'ranking.config': ['RankingSettingDto', ['榜单', 'Rankings']],
  'upload.limits': ['UploadLimitsSettingDto', ['上传限制', 'Upload limits']],
  'notification.config': ['NotificationSettingDto', ['通知设置', 'Notification settings']],
  'retention.config': ['RetentionSettingDto', ['数据保留', 'Retention']],
  'moderation.config': ['ModerationSettingDto', ['内容审核', 'Moderation']],
};
export function SettingsDesk({ only }: { only?: string }) {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    cache = useQueryClient();
  const [key, select] = useState(only ?? 'site.basic'),
    [editor, edit] = useState<Row | null>(null);
  const q = useQuery({
    queryKey: ['desk', 'settings', key],
    enabled: key !== 'site.social',
    queryFn: () => request<Row>('get', 'settings/{key}', { keys: { key } }),
  });
  const shape = contract.schemas[settings[key][0]];
  const value = q.data?.value;
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {!only && (
        <Select
          aria-label={pick(['设置项目', 'Setting'])}
          style={{ minWidth: 240 }}
          value={key}
          onChange={select}
          options={Object.entries(settings).map(([v, [, text]]) => ({
            value: v,
            label: pick(text),
          }))}
        />
      )}
      {key === 'site.social' && <SocialDesk />}
      {key !== 'site.social' && q.isError && <Alert type="error" message={q.error.message} />}
      {key !== 'site.social' && q.data && (
        <Card
          title={pick(settings[key][1])}
          extra={
            can('setting:write') && (
              <Button onClick={() => edit(q.data!)}>{pick(['编辑设置', 'Edit settings'])}</Button>
            )
          }
        >
          <Descriptions column={1} items={describe(isRow(value) ? value : {}, locale)} />
        </Card>
      )}
      {key === 'features' && <ChannelStatus />}
      {editor && (
        <FormSheet
          title={pick(settings[key][1])}
          schema={shape}
          initial={{
            ...(editor.value as Row),
            version: editor.version,
          }}
          close={() => edit(null)}
          latest={async () => {
            const fresh = await request<Row>('get', 'settings/{key}', { keys: { key } });
            return {
              ...(fresh.value as Row),
              version: fresh.version,
            };
          }}
          submit={async (draft, baseline) => {
            const clean = payload(shape, draft);
            await request('put', 'settings/{key}', {
              keys: { key },
              body: { value: clean, version: baseline.version },
            });
            await cache.invalidateQueries({ queryKey: ['desk', 'settings'] });
          }}
        >
          {key === 'features' && (
            <p>
              {pick([
                '仅已配置商户并获准办理的业务会显示在线付款。',
                'Online payments appear only for configured merchants and enabled businesses.',
              ])}
            </p>
          )}
        </FormSheet>
      )}
    </Space>
  );
}
export function FxDesk() {
  const { locale, pick } = useI18n(),
    { can } = useAuth(),
    cache = useQueryClient();
  const current = useQuery({
    queryKey: ['desk', 'fx/current'],
    queryFn: () => request<Row>('get', 'fx/current'),
  });
  const [act, setAct] = useState<'fx/refresh' | 'fx/manual' | null>(null);
  return (
    <Tabs
      items={[
        {
          key: 'current',
          label: pick(['当前汇率', 'Current rates']),
          children: (
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              {current.isError && <Alert type="error" message={current.error.message} />}
              {current.data && (
                <Descriptions bordered column={1} items={describe(current.data, locale)} />
              )}
              {can('setting:write') && (
                <Space wrap>
                  <Button onClick={() => setAct('fx/refresh')}>
                    {pick(['刷新汇率', 'Refresh rates'])}
                  </Button>
                  <Button onClick={() => setAct('fx/manual')}>
                    {pick(['录入人工汇率', 'Enter manual rates'])}
                  </Button>
                </Space>
              )}
              <SettingsDesk only="fx.config" />
              {act && (
                <FormSheet
                  title={
                    act === 'fx/manual'
                      ? pick(['录入人工汇率', 'Manual rates'])
                      : pick(['刷新汇率', 'Refresh rates'])
                  }
                  schema={fieldsFor(act, 'post')}
                  initial={act === 'fx/manual' ? { rates: current.data?.rates ?? {} } : {}}
                  close={() => setAct(null)}
                  submit={async (draft) => {
                    await request('post', act, { body: act === 'fx/manual' ? draft : undefined });
                    await cache.invalidateQueries({ queryKey: ['desk'] });
                  }}
                />
              )}
            </Space>
          ),
        },
        {
          key: 'currencies',
          label: pick(['币种', 'Currencies']),
          children: <ResourceTable resource={resources['/settings/currencies']} />,
        },
        {
          key: 'history',
          label: pick(['历史快照', 'Rate history']),
          children: (
            <ResourceTable
              resource={{ list: 'fx/snapshots', columns: ['source', 'rates', 'createdAt'] }}
            />
          ),
        },
      ]}
    />
  );
}
export function RevenueDesk() {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp();
  const [filters, filter] = useState<Params>({ source: 'ALL' }),
    [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['desk', 'stats/revenue', filters, page, locale],
    queryFn: () =>
      request<Row>('get', 'stats/revenue', { query: { ...filters, page, pageSize: 20 } }),
  });
  const summary = isRow(q.data?.summary) ? q.data.summary : {},
    detail = isRow(q.data?.items) ? q.data.items : {},
    series = rowsOf(q.data?.series);
  const cells = (keys: string[]) =>
    keys.map((k) => ({
      title: label(k, locale),
      key: k,
      render: (_: unknown, r: Row) =>
        k.endsWith('Base') && typeof r[k] === 'number'
          ? money(r[k], 'CNY', locale, 2)
          : display(r[k], locale),
    }));
  const exportReport = async () => {
    try {
      await downloadExport('/api/admin/v1/stats/revenue/export', filters, 'revenue.xlsx');
    } catch (e) {
      message.error((e as Error).message);
    }
  };
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Filters
        path="stats/revenue"
        keys={['from', 'to', 'source', 'groupBy']}
        values={filters}
        onChange={(v) => {
          filter(v);
          setPage(1);
        }}
      />
      {can('revenue:export') && (
        <Button onClick={exportReport}>{pick(['导出营收明细', 'Export revenue'])}</Button>
      )}
      {q.isError && <Alert type="error" message={q.error.message} />}
      <Card title={pick(['营收汇总 · 人民币', 'Revenue summary · CNY'])}>
        <Descriptions
          items={['paidCount', 'paidBase', 'refundBase', 'netBase'].map((k) => ({
            key: k,
            label: label(k, locale),
            children:
              k === 'paidCount'
                ? display(summary[k], locale)
                : summary[k] != null
                  ? new Intl.NumberFormat(locale, { style: 'currency', currency: 'CNY' }).format(
                      Number(summary[k]) / 100,
                    )
                  : '—',
          }))}
        />
      </Card>
      {summary.byCurrency != null && (
        <Descriptions
          bordered
          column={1}
          items={describe({ byCurrency: summary.byCurrency }, locale)}
        />
      )}
      <Table
        size="small"
        dataSource={series}
        pagination={false}
        scroll={{ x: 'max-content' }}
        rowKey={(r) => JSON.stringify(r)}
        columns={cells(['date', 'paidBase', 'refundBase', 'netBase'])}
      />
      <Table
        loading={q.isFetching}
        dataSource={rowsOf(detail)}
        rowKey={(r) => String(r.source) + String(r.refNo)}
        scroll={{ x: 'max-content' }}
        columns={cells([
          'refNo',
          'source',
          'buyerName',
          'summary',
          'paidAmount',
          'paidAmountBase',
          'refundAmountBase',
          'paidAt',
          'status',
        ])}
        pagination={{
          pageSize: 20,
          current: page,
          total: Number(detail.total ?? 0),
          showSizeChanger: false,
          onChange: setPage,
        }}
      />
    </Space>
  );
}
export function ResultsDesk() {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    cache = useQueryClient(),
    { message } = App.useApp();
  const [id, select] = useState(''),
    [edit, setEdit] = useState(false),
    [uploading, busy] = useState(false),
    [report, setReport] = useState<Row | null>(null);
  const q = useQuery({
    queryKey: ['desk', 'results', id],
    enabled: !!id,
    queryFn: () =>
      request<ResultWorkspace>('get', 'events/{id}/results/workspace', { keys: { id } }),
  });
  const cols = [
    'place',
    'award',
    'divisionCode',
    'teamId',
    'showId',
    'totalScore',
    'captions',
    'published',
  ];
  const resultSchema = fieldsFor('events/{id}/results', 'put');
  const cleanItems = (rows: Row[]) =>
    (rows ?? []).map((r) =>
      Object.fromEntries(
        [
          'divisionCode',
          'teamId',
          'showId',
          'place',
          'totalScore',
          'award',
          'awardLabel',
          'captions',
        ].map((k) => [k, r[k]]),
      ),
    );
  async function importFile(file: File) {
    busy(true);
    setReport(null);
    try {
      const data = await uploadFile(file, 'RESULT_IMPORT');
      const result = await request<Row>('post', 'events/{id}/results/import', {
        keys: { id },
        body: { fileId: data.id, expectedRevision: q.data?.revision },
      });
      setReport(result);
      await q.refetch();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      busy(false);
    }
  }
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <ReferenceSelect
        resource="events"
        labelText={pick(['选择赛事', 'Select event'])}
        value={id || null}
        onChange={(v) => {
          select(String(v ?? ''));
          setReport(null);
        }}
      />
      {id && (
        <>
          <Space wrap>
            {can('result:write') && (
              <Button
                onClick={() =>
                  downloadExport(
                    '/api/admin/v1/events/results/template',
                    {},
                    'results-template.xlsx',
                  ).catch((e) => message.error(e.message))
                }
              >
                {pick(['下载导入模板', 'Download template'])}
              </Button>
            )}
            {can('result:write') && (
              <>
                {can('file:write') && (
                  <label>
                    {pick(['导入成绩草稿', 'Import draft results'])}
                    <input
                      disabled={uploading || !q.data || q.isFetching}
                      type="file"
                      accept=".xlsx"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void importFile(f);
                      }}
                    />
                  </label>
                )}
                <Button
                  disabled={!q.data || uploading || q.isFetching}
                  onClick={() => setEdit(true)}
                >
                  {pick(['编辑 / 发布成绩', 'Edit or publish results'])}
                </Button>
              </>
            )}
          </Space>
          {q.isError && <Alert type="error" message={q.error.message} />}
          {report && <Descriptions column={1} items={describe(report, locale)} />}
          {q.data?.hasDraft && (
            <>
              <Alert
                type="info"
                showIcon
                message={pick([
                  '正在查看修订草稿，官网仍显示上次发布的成绩。',
                  'Viewing a draft. The previous results remain public.',
                ])}
                action={
                  can('result:write') && (
                    <Popconfirm
                      title={pick([
                        '放弃本场全部未发布修订？',
                        'Discard all unpublished revisions?',
                      ])}
                      onConfirm={async () => {
                        try {
                          await request('post', 'events/{id}/results/discard', {
                            keys: { id },
                            body: { expectedRevision: q.data?.revision },
                          });
                          setReport(null);
                          await q.refetch();
                        } catch (err) {
                          message.error((err as Error).message);
                        }
                      }}
                    >
                      <Button disabled={uploading}>{pick(['放弃草稿', 'Discard draft'])}</Button>
                    </Popconfirm>
                  )
                }
              />
              <ResultDiff official={q.data.official} next={q.data.working} />
            </>
          )}
          <Table
            loading={q.isFetching}
            rowKey={(r) => String(r.id)}
            pagination={{ defaultPageSize: 25, showSizeChanger: true }}
            scroll={{ x: 'max-content' }}
            dataSource={q.data?.working ?? []}
            columns={cols.map((k) => ({
              title: label(k, locale),
              key: k,
              render: (_: unknown, r: Row) => display(r[k], locale),
            }))}
          />
        </>
      )}
      {edit && q.data && (
        <ResultEditor
          id={id}
          workspace={q.data}
          schema={resultSchema}
          cleanItems={cleanItems}
          close={() => setEdit(false)}
          saved={() => cache.invalidateQueries({ queryKey: ['desk', 'results', id] })}
        />
      )}
    </Space>
  );
}
function ResultDiff({ official, next }: { official: Row[]; next: Row[] }) {
  const { pick, locale } = useI18n();
  const changes = resultChanges(official, next);
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <strong>
        {pick(['本次变动', 'Changed entries'])} · {changes.length}
      </strong>
      <Table
        size="small"
        pagination={{ pageSize: 6, hideOnSinglePage: true }}
        rowKey="key"
        scroll={{ x: 530 }}
        dataSource={changes}
        columns={[
          {
            title: pick(['组别 / 团队', 'Division / Team']),
            render: (_, c) => <span style={{ overflowWrap: 'anywhere' }}>{c.key}</span>,
          },
          {
            title: pick(['当前公开', 'Public']),
            render: (_, c) =>
              c.from
                ? c.changed.map((k) => (
                    <div key={k}>
                      {label(k, locale)} {display(c.from?.[k], locale)}
                    </div>
                  ))
                : pick(['新增', 'New']),
          },
          {
            title: pick(['本次提交', 'Proposed']),
            render: (_, c) =>
              c.to
                ? c.changed.map((k) => (
                    <div key={k}>
                      {label(k, locale)} {display(c.to?.[k], locale)}
                    </div>
                  ))
                : pick(['将移除', 'Removed']),
          },
        ]}
      />
    </Space>
  );
}
function ResultEditor({
  id,
  workspace,
  schema,
  cleanItems,
  close,
  saved,
}: {
  id: string;
  workspace: ResultWorkspace;
  schema: import('./contract').FieldSchema;
  cleanItems: (r: Row[]) => Row[];
  close: () => void;
  saved: () => Promise<void>;
}) {
  const { pick } = useI18n(),
    { modal } = App.useApp(),
    [snapshot] = useState(workspace),
    [reason, setReason] = useState('');
  const baseline = snapshot.working;
  const correcting = snapshot.official.length > 0;
  const [publication, setPublication] = useState(false);
  return (
    <FormSheet
      title={pick(['成绩与发布状态', 'Results and publication'])}
      schema={schema}
      omit={['published', 'expectedRevision', 'correctionReason']}
      initial={{ items: cleanItems(baseline) }}
      close={close}
      submit={async (v) => {
        const input = payload(schema, v);
        const next = rowsOf(input.items);
        if (publication) {
          if (!next.length) throw new Error(pick(['请先添加成绩', 'Add at least one result']));
          if (correcting && !reason.trim())
            throw new Error(pick(['请填写公开更正说明', 'Enter a public correction notice']));
          const ok = await modal.confirm({
            title: pick(['确认整场发布范围', 'Confirm the complete results list']),
            width: 780,
            okText: pick(['确认发布', 'Publish']),
            cancelText: pick(['返回编辑', 'Keep editing']),
            content: (
              <>
                <p>
                  {pick([
                    '官网榜单、节目与团队荣誉将采用此次发布的成绩。首次公布时间和问询期限保持不变。',
                    'The public standings and linked records will reflect these results. The original release date and inquiry window are preserved.',
                  ])}
                </p>
                {correcting && <p style={{ overflowWrap: 'anywhere' }}>{reason.trim()}</p>}
                <ResultDiff official={snapshot.official} next={next} />
              </>
            ),
          });
          if (!ok)
            throw new Error(
              pick(['尚未发布，编辑内容已保留。', 'Not published. Your edits are still here.']),
            );
        }
        await request('put', 'events/{id}/results', {
          keys: { id },
          body: {
            ...input,
            published: publication,
            expectedRevision: snapshot.revision,
            ...(publication && correcting ? { correctionReason: reason.trim() } : {}),
          },
        });
        await saved();
      }}
    >
      {publication && correcting && (
        <label>
          {pick([
            '公开更正说明（请勿填写私人问询信息）',
            'Public correction notice (exclude private information)',
          ])}
          <Input.TextArea
            maxLength={400}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            showCount
          />
        </label>
      )}
      <label>
        {pick(['整场成绩的发布状态', 'Publication for every result'])}
        <Select
          style={{ width: '100%' }}
          value={String(publication)}
          onChange={(v) => setPublication(v === 'true')}
          options={[
            { value: 'false', label: pick(['全部保存为草稿', 'Save all as draft']) },
            { value: 'true', label: pick(['发布全部成绩', 'Publish all results']) },
          ]}
        />
      </label>
    </FormSheet>
  );
}
