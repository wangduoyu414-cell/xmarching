import { useExchangeRates } from '../exchange-rates';
import { Link } from 'react-router';
import { ContactEditor } from '../content/DailyContact';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Descriptions, Select, Space, Table, Tabs } from 'antd';
import contract from 'virtual:desk-contract';
import { useAuth } from '../auth';
import { downloadExport } from '../api';
import { useI18n, type Bilingual } from '../i18n';
import { payload } from './Fields';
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
  const exchangeRates = useExchangeRates();
  const [key, select] = useState(only ?? 'site.basic'),
    [editor, edit] = useState<Row | null>(null);
  const target =
    !only && key === 'site.social'
      ? can('editor:access') && (can('setting:write') || can('setting:content'))
        ? '/content/daily?tab=social'
        : '/settings/social'
      : !only && key === 'fx.config'
        ? '/settings/currencies'
        : !only &&
            key === 'site.contact' &&
            can('editor:access') &&
            (can('setting:write') || can('setting:content'))
          ? '/content/daily?tab=contact'
          : undefined;
  const contact = !target && key === 'site.contact' && can('setting:write');
  const q = useQuery({
    queryKey: ['desk', 'settings', key],
    enabled: !target && !contact,
    queryFn: () => request<Row>('get', 'settings/{key}', { keys: { key } }),
  });
  const shape = contract.schemas[settings[key][0]];
  const value = q.data?.value;
  const presentSetting = (row: Row) => {
    const fields = { ...(row.value as Row) };
    if (key === 'site.basic' && isRow(row.imageUrls)) {
      for (const name of ['logoFileId', 'faviconFileId']) {
        const id = fields[name];
        if (typeof id === 'string') fields[name] = { id, url: row.imageUrls[id] ?? null };
      }
    }
    return fields;
  };
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {!only && (
        <Select
          aria-label={pick(['设置项目', 'Setting'])}
          style={{ minWidth: 240 }}
          value={key}
          onChange={select}
          options={Object.entries(settings)
            .filter(([key]) => exchangeRates || key !== 'fx.config')
            .map(([v, [, text]]) => ({
              value: v,
              label: pick(text),
            }))}
        />
      )}
      {target && (
        <Card title={pick(settings[key][1])}>
          <Link to={target}>
            {pick(['打开', 'Open'])} {pick(settings[key][1])} →
          </Link>
        </Card>
      )}
      {contact && <ContactEditor />}
      {!target && !contact && q.isError && <Alert type="error" message={q.error.message} />}
      {!target && !contact && q.data && (
        <Card
          title={pick(settings[key][1])}
          extra={
            can('setting:write') && (
              <Button onClick={() => edit(q.data!)}>{pick(['编辑设置', 'Edit settings'])}</Button>
            )
          }
        >
          {(key === 'site.basic' || key === 'site.seo') && (
            <Alert
              type="info"
              showIcon
              message={
                key === 'site.basic'
                  ? pick([
                      '标志默认用于页头、页脚、登录页和会员卡，网站图标用于浏览器标签页。官网图文中已发布的单个位置设置优先，清空默认图片后沿用官网原图。',
                      'Logo defaults apply to the header, footer, sign-in page and membership card. The icon appears in browser tabs. Individual published overrides take priority. Clearing a default restores the original asset.',
                    ])
                  : pick([
                      '搜索标题和摘要作为站点默认值。页面专属内容及官网图文中已发布的标题和摘要优先。留空时使用原稿。',
                      'These search defaults apply when no page-specific or published website text takes priority. Blank defaults use the original copy.',
                    ])
              }
            />
          )}
          <Descriptions
            column={1}
            items={describe(
              key === 'site.basic' ? presentSetting(q.data) : isRow(value) ? value : {},
              locale,
            )}
          />
        </Card>
      )}
      {key === 'features' && <ChannelStatus />}
      {editor && (
        <FormSheet
          title={pick(settings[key][1])}
          schema={shape}
          initial={{
            ...presentSetting(editor),
            version: editor.version,
          }}
          close={() => edit(null)}
          latest={async () => {
            const fresh = await request<Row>('get', 'settings/{key}', { keys: { key } });
            return {
              ...presentSetting(fresh),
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
            if (key === 'site.basic' || key === 'site.seo')
              await cache.invalidateQueries({ queryKey: ['website-site'] });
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
