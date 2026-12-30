import './revenue.css';
import { settlementTime } from './settlement-time';
import { siteQuery } from '../content/content';
import { useExchangeRates } from '../exchange-rates';
import { Link } from 'react-router';
import { ContactEditor } from '../content/DailyContact';
import { useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Descriptions, Radio, Select, Space, Table, Tabs } from 'antd';
import contract from 'virtual:desk-contract';
import { useAuth } from '../auth';
import { call, client, downloadExport } from '../api';
import { useI18n, type Bilingual } from '../i18n';
import { payload } from './Fields';
import { describe, Filters, FormSheet, Money, ResourceTable } from './Resources';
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
function orderSummary(config: Row) {
  const keys = [
    'mode',
    ...(config.mode === 'ONLINE_PAYMENT' ? ['wechatPayEnabled', 'alipayEnabled'] : []),
    'bankTransferEnabled',
    ...(config.bankTransferEnabled
      ? ['bankAccountName', 'bankName', 'bankAccountNumber']
      : config.mode === 'OFFLINE_CONFIRM'
        ? ['paymentInstructions']
        : []),
    'shippingMode',
    ...(config.shippingMode === 'FIXED_SHIPPING' ? ['fixedShippingFeeBase'] : []),
    'paymentDeadlineDays',
    'autoCompleteDays',
    'maxItems',
    'maxQtyPerItem',
    'adminNotifyEmails',
  ];
  return Object.fromEntries(
    keys.map((k) => [k, config[k]]).filter(([, v]) => !Array.isArray(v) || v.length > 0),
  );
}
function OrderPaymentStatus({ config }: { config: Row }) {
  const { pick } = useI18n();
  const q = useQuery({
    queryKey: ['desk', 'settings', 'order-payment-options'],
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/payments/order-options', { cache: 'no-store' })),
  });
  if (config.mode === 'CONTACT_ONLY')
    return (
      <Alert
        showIcon
        type="info"
        message={pick(['仅咨询，文创暂不接单。', 'Enquiries only. Orders are closed.'])}
      />
    );
  if (q.isError) return <Alert type="error" message={q.error.message} />;
  if (!q.data) return null;
  const methods = q.data.methods;
  const routes = [
    methods.some((m) => ['NATIVE', 'H5', 'JSAPI'].includes(m)) && pick(['微信支付', 'WeChat Pay']),
    methods.some((m) => ['PC', 'WAP'].includes(m)) && pick(['支付宝', 'Alipay']),
    config.bankTransferEnabled && pick(['对公转账', 'Bank transfer']),
    !config.bankTransferEnabled &&
      config.mode === 'OFFLINE_CONFIRM' &&
      pick(['线下确认', 'Offline payment']),
  ].filter(Boolean);
  const unavailable = config.mode === 'ONLINE_PAYMENT' && !methods.some((m) => m !== 'PAYPAL');
  return (
    <Alert
      showIcon
      type={unavailable ? 'warning' : 'info'}
      message={
        pick(['买家可用的付款方式', 'Available at checkout']) +
        ' · ' +
        (routes.join(' / ') || pick(['暂无，无法提交订单', 'None, checkout unavailable']))
      }
      description={
        <>
          {(q.data.mode === 'MOCK' || q.data.mode === 'SANDBOX') && (
            <p>
              {pick([
                '当前为测试环境，线上付款不收取真实资金。',
                'Test environment. Online payments are simulated.',
              ])}
            </p>
          )}
          {unavailable && (
            <p>
              {pick([
                '在线收款暂不可用。请核对功能开关、商户配置和文创业务授权。',
                'Check the global online payment switch, merchant configuration and order permissions.',
              ])}
            </p>
          )}
          {config.shippingMode === 'FREE_SHIPPING' || config.shippingMode === 'FIXED_SHIPPING'
            ? pick([
                '下单后直接进入待付款，系统自动扣减可售库存。',
                'Orders go straight to payment and reserve stock.',
              ])
            : pick([
                '订单管理中确认运费后，买家才能付款。',
                'Confirm shipping in Orders before buyers pay.',
              ])}
        </>
      }
    />
  );
}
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
    if (key === 'order.config') {
      fields.shippingMode ??= 'MANUAL';
      fields.wechatPayEnabled ??= true;
      fields.alipayEnabled ??= true;
      fields.bankTransferEnabled ??= false;
    }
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
          {key === 'order.config' && isRow(value) && <OrderPaymentStatus config={value} />}
          <Descriptions
            column={key === 'order.config' ? { xs: 1, sm: 1, md: 2, lg: 2, xl: 2, xxl: 2 } : 1}
            bordered={key === 'order.config'}
            style={key === 'order.config' ? { marginTop: 16 } : undefined}
            items={describe(
              key === 'order.config'
                ? orderSummary(presentSetting(q.data))
                : key === 'site.basic'
                  ? presentSetting(q.data)
                  : isRow(value)
                    ? value
                    : {},
              locale,
            )}
          />
        </Card>
      )}
      {(key === 'features' || key === 'order.config') && <ChannelStatus />}
      {editor && (
        <FormSheet
          title={pick(settings[key][1])}
          schema={shape}
          resource={key === 'order.config' ? key : undefined}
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
            if (key === 'order.config') {
              if (clean.shippingMode !== 'FIXED_SHIPPING') delete clean.fixedShippingFeeBase;
              else if (!clean.fixedShippingFeeBase)
                throw new Error(
                  pick(['请填写每单固定运费。', 'Enter the shipping fee per order.']),
                );
              if (
                clean.bankTransferEnabled &&
                (!String(clean.bankName ?? '').trim() ||
                  !String(clean.bankAccountName ?? '').trim() ||
                  !/^\d{6,34}$/.test(String(clean.bankAccountNumber ?? '').replace(/ /g, '')))
              )
                throw new Error(
                  pick([
                    '请填写对公户名、开户银行和 6 至 34 位数字账号。',
                    'Enter the account holder, bank and 6–34 digit account number.',
                  ]),
                );
            }
            await request('put', 'settings/{key}', {
              keys: { key },
              body: { value: clean, version: baseline.version },
            });
            await cache.invalidateQueries({ queryKey: ['desk', 'settings'] });
            if (key === 'site.basic' || key === 'site.seo')
              await cache.invalidateQueries({ queryKey: ['website-site'] });
          }}
        >
          {key === 'order.config' && (
            <Alert
              type="info"
              showIcon
              message={pick([
                '在线付款可同时启用对公转账。微信和支付宝还需在功能开关中开启在线收款，并配置商户。包邮或固定运费可直接付款。',
                'Online payments and company transfers can coexist. Enable online payments and configure the merchant first. Free or fixed shipping permits immediate payment.',
              ])}
            />
          )}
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
  const [movements, setMovements] = useState(false);
  const optionsId = useId();
  const [expanded, setExpanded] = useState(false);
  const [exporting, setExporting] = useState(false);
  const invalidRange = Boolean(filters.from && filters.to && filters.from > filters.to);
  const site = useQuery(siteQuery);
  const route = movements ? 'stats/revenue/movements' : 'stats/revenue';
  const change = (v: Params) => {
    filter(v);
    setPage(1);
  };
  const q = useQuery({
    enabled: !invalidRange,
    queryKey: ['desk', route, filters, page, locale],
    queryFn: () => request<Row>('get', route, { query: { ...filters, page, pageSize: 20 } }),
  });
  const summary = isRow(q.data?.summary) ? q.data.summary : {},
    detail = isRow(q.data?.items) ? q.data.items : {},
    series = rowsOf(q.data?.series);
  const mixedCounts =
    movements &&
    !filters.direction &&
    typeof detail.total === 'number' &&
    typeof summary.paidCount === 'number' &&
    detail.total >= summary.paidCount
      ? { total: detail.total, paid: summary.paidCount, refunded: detail.total - summary.paidCount }
      : null;
  const cells = (keys: string[]) =>
    keys.map((k) => ({
      title: k === 'paidAt' ? pick(['付款时间（北京）', 'Paid at (UTC+8)']) : label(k, locale),
      key: k,
      render: (_: unknown, r: Row) =>
        k === 'paidAt' ? (
          settlementTime(r[k]) || '—'
        ) : k === 'paidAmount' && isRow(r.paidAmount) ? (
          <Money amount={Number(r.paidAmount.amount)} currency={String(r.paidAmount.currency)} />
        ) : k.endsWith('Base') && typeof r[k] === 'number' ? (
          money(r[k], 'CNY', locale, 2)
        ) : (
          display(r[k], locale)
        ),
    }));
  const movementColumns = [
    ...cells(['refNo', 'source']),
    {
      key: 'movementAt',
      title: pick(['发生时间（北京）', 'Time (UTC+8)']),
      render: (_: unknown, r: Row) =>
        new Date(String(r.movementAt)).toLocaleString(locale, {
          timeZone: 'Asia/Shanghai',
          hour12: false,
        }),
    },
    {
      key: 'direction',
      title: pick(['方向', 'Direction']),
      render: (_: unknown, r: Row) =>
        r.direction === 'PAID' ? pick(['收款', 'Payment']) : pick(['退款', 'Refund']),
    },
    {
      key: 'amount',
      title: pick(['原币金额', 'Original amount']),
      render: (_: unknown, r: Row) =>
        String(r.currency) +
        ' ' +
        money(Number(r.amount), String(r.currency), locale, Number(r.exponent)),
    },
    {
      key: 'amountBase',
      title: pick(['折合人民币', 'CNY']),
      render: (_: unknown, r: Row) => money(Number(r.amountBase), 'CNY', locale, 2),
    },
  ];
  const exportReport = async () => {
    if (invalidRange || exporting || !q.isSuccess || q.isFetching) return;
    setExporting(true);
    try {
      await downloadExport(
        '/api/admin/v1/' + route + '/export',
        { ...filters, lang: locale },
        movements ? 'movements.xlsx' : 'revenue.xlsx',
      );
    } catch (e) {
      void message.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  };
  const range =
    !filters.from && !filters.to
      ? pick(['全部日期', 'All dates'])
      : [filters.from || pick(['最早', 'First']), filters.to || pick(['至今', 'Present'])].join(
          ' – ',
        );
  const amounts =
    filters.direction === 'REFUND'
      ? ['refundBase', 'netBase']
      : filters.direction === 'PAID'
        ? ['paidBase']
        : ['paidBase', 'refundBase', 'netBase'];
  const period = filters.groupBy === 'month' ? pick(['按月', 'Monthly']) : pick(['按日', 'Daily']);
  const direction =
    filters.direction === 'REFUND'
      ? pick(['仅退款', 'Refunds only'])
      : filters.direction === 'PAID'
        ? pick(['仅收款', 'Payments only'])
        : pick(['收款与退款', 'Payments and refunds']);
  const exportName =
    filters.direction === 'REFUND'
      ? pick(['导出退款流水', 'Export refunds'])
      : filters.direction === 'PAID'
        ? pick(['导出收款流水', 'Export payments'])
        : pick(['导出收退款流水', 'Export transactions']);
  const origin =
    filters.source === 'REGISTRATION'
      ? pick(['赛事报名', 'Registrations'])
      : filters.source === 'ORDER'
        ? pick(['商品订单', 'Shop orders'])
        : pick(['全部来源', 'All sources']);
  return (
    <section className="revenue-desk">
      <Radio.Group
        aria-label={pick(['明细日期口径', 'Detail date basis'])}
        optionType="button"
        buttonStyle="solid"
        value={movements ? 'movement' : 'receipt'}
        options={[
          { value: 'receipt', label: pick(['收款日订单', 'Receipts']) },
          { value: 'movement', label: pick(['发生日流水', 'Transactions']) },
        ]}
        onChange={(event) => {
          setMovements(event.target.value === 'movement');
          change({ ...filters, currency: undefined, direction: undefined });
        }}
      />
      <div className="revenue-note">
        {movements
          ? pick([
              '收款按付款时间，线下退款按登记时间，均为北京时间。退款合计显示退回金额，退款流水记为负数。',
              'Payments use the paid date and offline refunds the recorded date (UTC+8). Refund totals show amounts returned. Refunds appear as negative transactions.',
            ])
          : pick([
              '明细按付款日筛选，汇总中的退款按退款日统计，线下退款以登记日为准。跨期退款请查看发生日流水。',
              'Receipts use payment dates. Summary refunds use refund dates, including the recording date for offline refunds. See Transactions for cross-period refunds.',
            ])}
      </div>
      <Button
        className="revenue-toggle"
        aria-controls={optionsId}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? pick(['收起筛选', 'Hide filters']) : pick(['日期与筛选', 'Dates and filters'])}
      </Button>
      <div className="revenue-options" id={optionsId} data-open={expanded}>
        <Filters
          path="stats/revenue"
          keys={['from', 'to', 'source', 'groupBy']}
          values={filters}
          onChange={(v) => {
            filter(v);
            setPage(1);
          }}
        />
        {movements && (
          <div className="revenue-extra">
            <label>
              {pick(['流水方向', 'Direction'])}
              <Select
                aria-label={pick(['流水方向', 'Direction'])}
                allowClear
                placeholder={pick(['收款与退款', 'All movements'])}
                value={filters.direction || undefined}
                onChange={(direction) => change({ ...filters, direction })}
                options={[
                  { value: 'PAID', label: pick(['收款', 'Payments']) },
                  { value: 'REFUND', label: pick(['退款', 'Refunds']) },
                ]}
              />
            </label>
            <label>
              {pick(['原币币种', 'Currency'])}
              <Select
                aria-label={pick(['原币币种', 'Currency'])}
                allowClear
                showSearch
                placeholder={pick(['全部币种', 'All currencies'])}
                value={filters.currency || undefined}
                onChange={(currency) => change({ ...filters, currency })}
                options={site.data?.currencies.map((c) => ({ value: c.code, label: c.code }))}
              />
            </label>
          </div>
        )}
      </div>
      <div className="revenue-scope">
        <span role="status">
          {invalidRange
            ? pick(['结束日期不能早于开始日期。', 'End date must not precede start date.'])
            : [range, period, origin, direction, filters.currency].filter(Boolean).join(' · ')}
        </span>
        {Object.entries(filters).some(
          ([name, value]) => Boolean(value) && (name !== 'source' || value !== 'ALL'),
        ) && (
          <Button onClick={() => change({ source: 'ALL' })}>
            {pick(['重置筛选', 'Reset filters'])}
          </Button>
        )}
        {q.isFetching && <span role="status">{pick(['正在更新明细…', 'Updating details…'])}</span>}
        {can('revenue:export') && (
          <Button
            loading={exporting}
            disabled={!q.isSuccess || q.isFetching || invalidRange}
            onClick={exportReport}
          >
            {movements
              ? exportName +
                (detail.total != null && q.isSuccess && !q.isFetching
                  ? pick([' · ' + String(detail.total) + ' 笔', ' · ' + String(detail.total)])
                  : '')
              : pick(['导出营收明细', 'Export revenue'])}
          </Button>
        )}
      </div>
      {q.isError && (
        <Alert
          type="error"
          message={q.error.message}
          action={<Button onClick={() => void q.refetch()}>{pick(['重试', 'Retry'])}</Button>}
        />
      )}
      {!invalidRange && !q.isError && (
        <>
          <Card
            loading={q.isPending}
            title={
              movements
                ? pick(['所选流水汇总 · 人民币', 'Transactions · CNY'])
                : pick(['收支汇总 · 人民币', 'Payment and refund totals · CNY'])
            }
          >
            {!movements && (
              <p className="revenue-note">
                {pick([
                  '收款按付款日，退款按退款日。线下退款以登记日为准。',
                  'Payments use the payment date. Refunds use the refund date, or the recording date for offline refunds.',
                ])}
              </p>
            )}
            {movements && (filters.from || filters.to) && Number(summary.refundBase) > 0 && (
              <p className="revenue-note">
                {pick([
                  '线下退款按登记日（北京时间）计入，原收款可能在所选日期之外。',
                  'Offline refunds use the recording date (UTC+8). The original payment may fall outside this period.',
                ])}
              </p>
            )}
            <Descriptions
              column={{ xs: 1, sm: 2, md: 2, lg: 4 }}
              items={[filters.direction === 'REFUND' ? 'refundCount' : 'paidCount', ...amounts].map(
                (k) =>
                  k === 'paidCount' && mixedCounts
                    ? {
                        key: k,
                        label: pick(['流水笔数', 'Transactions']),
                        children: (
                          <span className="revenue-counts">
                            {pick([
                              `共 ${mixedCounts.total} 笔 · 收款 ${mixedCounts.paid} 笔 · 退款 ${mixedCounts.refunded} 笔`,
                              `${mixedCounts.total} total · ${mixedCounts.paid} payments · ${mixedCounts.refunded} refunds`,
                            ])}
                          </span>
                        ),
                      }
                    : {
                        key: k,
                        label:
                          k === 'refundCount'
                            ? pick(['退款笔数', 'Refund count'])
                            : k === 'refundBase'
                              ? pick(['已退款总额', 'Total refunded'])
                              : k === 'netBase' && filters.direction
                                ? pick(['所选流水净额', 'Filtered net'])
                                : label(k, locale),
                        children:
                          k === 'refundCount'
                            ? display(detail.total, locale)
                            : k === 'paidCount'
                              ? display(summary[k], locale)
                              : summary[k] != null
                                ? new Intl.NumberFormat(locale, {
                                    style: 'currency',
                                    currency: 'CNY',
                                  }).format(Number(summary[k]) / 100)
                                : '—',
                      },
              )}
            />
          </Card>
          <details className="revenue-breakdown">
            <summary className="xm-disclosure">
              {pick(['查看原币与分期汇总', 'Currency and period breakdown'])}
            </summary>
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
              columns={cells(['date', ...amounts])}
            />
          </details>
          <h3>
            {movements
              ? pick(['发生日流水明细', 'Transactions by date'])
              : pick(['按收款日列出原订单', 'Original orders by payment date'])}
          </h3>
          {!movements && Number(detail.total) === 0 && Number(summary.refundBase) > 0 && (
            <Alert
              type="info"
              showIcon
              message={pick([
                '这段时间没有新收款，汇总包含跨期退款。',
                'No new receipts in this period. The summary includes refunds for earlier receipts.',
              ])}
              action={
                <Button
                  onClick={() => {
                    setMovements(true);
                    change({ ...filters, direction: 'REFUND' });
                  }}
                >
                  {pick(['查看退款流水', 'View refunds'])}
                </Button>
              }
            />
          )}
          <Table
            className="revenue-entries"
            loading={q.isFetching}
            dataSource={rowsOf(detail)}
            rowKey={(r) => String(r.source) + String(r.refNo) + String(r.direction)}
            scroll={{ x: 'max-content' }}
            columns={(movements
              ? movementColumns
              : cells([
                  'refNo',
                  'source',
                  'buyerName',
                  'summary',
                  'paidAmount',
                  'paidAmountBase',
                  'refundAmountBase',
                  'paidAt',
                  'status',
                ])
            ).map((column) => ({
              ...column,
              render: (_: unknown, r: Row) => (
                <>
                  <span className="revenue-key" aria-hidden="true">
                    {column.title}
                  </span>
                  <span>{column.render(_, r)}</span>
                </>
              ),
            }))}
            pagination={{
              pageSize: 20,
              current: page,
              total: Number(detail.total ?? 0),
              showSizeChanger: false,
              onChange: setPage,
            }}
          />
        </>
      )}
    </section>
  );
}
