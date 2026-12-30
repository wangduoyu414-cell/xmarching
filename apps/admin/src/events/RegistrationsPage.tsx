import './registrations.css';
import { useListReturn, useReturnRow } from '../useListReturn';
import { navigationOwner } from '../navigation-memory';
import { DocumentList } from '../management/DocumentList';
import { RegistrationChecklist, EventChecklistPolicy } from './RegistrationChecklist';
import { RegistrationPublication } from './RegistrationPublication';
import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Input,
  List,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Timeline,
} from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Schemas } from '@xmarching/api-types';
import { call, client, downloadExport } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { settlementTime } from '../management/settlement-time';
import { PaymentRecords } from '../management/PaymentRecords';
import { ReceiptFields } from './ReceiptFields';
import { useReceiptReview } from './useReceiptReview';
import { FormSheet, Money } from '../management/Resources';
import { payload } from '../management/Fields';
import { fieldsFor, isRow, request } from '../management/model';
type Entry = Schemas['AdminRegistrationDto'];
type Action = 'APPROVE' | 'REJECT';
function RegistrationWorkspace() {
  const { pick, locale } = useI18n(),
    { can, me } = useAuth(),
    error = useApiErrorHandler(),
    cache = useQueryClient();
  const location = useLocation(),
    navigate = useNavigate();
  const origin = location.state as { source?: string; owner?: string } | null;
  const fromInbox = origin?.source === 'inbox' && origin.owner === navigationOwner(me);
  const fromEvents = origin?.source === 'events' && origin.owner === navigationOwner(me);
  const [params, setParams] = useSearchParams(),
    eventId = params.get('eventId') ?? undefined;
  const scope = `registrations:${eventId ?? 'all'}:${params.get('status') ?? ''}`;
  const [context, setContext, owner] = useListReturn(scope, {
    page: 1,
    status: ([
      'SUBMITTED',
      'AWAITING_PAYMENT',
      'CONFIRMED',
      'REJECTED',
      'CANCELLED',
      'REFUNDED',
    ].includes(params.get('status') ?? '')
      ? params.get('status')
      : undefined) as Entry['status'] | undefined,
    q: '',
    anchor: undefined as string | undefined,
  });
  const { page, status, q } = context;
  const setPage = (page: number) => setContext((state) => ({ ...state, page, anchor: undefined }));
  const setStatus = (status: Entry['status'] | undefined) =>
    setContext((state) => ({ ...state, status, anchor: undefined }));
  const keyword = (q: string) => setContext((state) => ({ ...state, q, anchor: undefined }));
  const [open, setOpen] = useState<string | null>(null);
  const select = (id: string | null) => {
    setOpen(id);
    if (id) setContext((state) => ({ ...state, anchor: id }));
  };
  const [billing, setBilling] = useState<'CONFIRM_PAYMENT' | 'CANCEL' | 'REFUND' | null>(null);
  const reviewReceipt = useReceiptReview();
  const [action, setAction] = useState<Action | null>(null),
    [reason, setReason] = useState(''),
    [exporting, setExporting] = useState(false);
  const names = {
    SUBMITTED: pick(['待审核', 'Submitted']),
    AWAITING_PAYMENT: pick(['待缴费', 'Awaiting payment']),
    CONFIRMED: pick(['已确认', 'Confirmed']),
    REJECTED: pick(['未通过', 'Rejected']),
    CANCELLED: pick(['已取消', 'Cancelled']),
    REFUNDED: pick(['已退款', 'Refunded']),
  };
  const query = { page, pageSize: 20, q: q || undefined, eventId, status, lang: locale };
  const list = useQuery({
    queryKey: ['registrations', query, owner],
    queryFn: () => call(() => client.GET('/api/admin/v1/registrations', { params: { query } })),
  });
  const returnRef = useReturnRow(owner + scope, context.anchor, !!list.data && !list.isFetching);
  const stats = useQuery({
    queryKey: ['registration-stats', eventId, locale, owner],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/registrations/stats', {
          params: { query: { eventId, lang: locale } },
        }),
      ),
  });
  const detail = useQuery({
    queryKey: ['registration', open, locale, owner],
    enabled: !!open,
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/registrations/{id}', { params: { path: { id: open! } } }),
      ),
  });
  const review = useMutation({
    mutationFn: async () =>
      call(() =>
        client.POST('/api/admin/v1/registrations/{id}/transition', {
          params: { path: { id: open! } },
          body: { action: action!, reason: action === 'REJECT' ? reason.trim() : undefined },
        }),
      ),
    onSuccess: async () => {
      setAction(null);
      setReason('');
      await Promise.all(
        ['registration', 'registrations', 'registration-stats', 'dashboard'].map((k) =>
          cache.invalidateQueries({ queryKey: [k] }),
        ),
      );
    },
    onError: async (e) => {
      error(e);
      await detail.refetch();
    },
  });
  const online = useQuery({
    queryKey: ['desk', 'payment-history', 'registrations', open, owner],
    enabled: !!open && ['AWAITING_PAYMENT', 'CONFIRMED'].includes(detail.data?.status ?? ''),
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/registrations/{id}/payments', {
          params: { path: { id: open! } },
        }),
      ),
  });
  const billingNames = {
    CONFIRM_PAYMENT: pick(['确认线下收款', 'Record offline payment']),
    CANCEL: pick(['取消报名', 'Cancel registration']),
    REFUND: pick(['登记线下退款', 'Record offline refund']),
  };
  const download = async () => {
    setExporting(true);
    try {
      await downloadExport(
        '/api/admin/v1/registrations/export',
        { q: query.q, status, eventId, lang: locale },
        'registrations.xlsx',
      );
    } catch (e) {
      error(e);
    } finally {
      setExporting(false);
    }
  };
  const attachment = async (id: string) => {
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      const { url } = await call(() =>
        client.GET('/api/admin/v1/files/{id}/url', { params: { path: { id } } }),
      );
      if (tab) tab.location.replace(url);
      else window.location.assign(url);
    } catch (e) {
      tab?.close();
      error(e);
    }
  };
  const d = detail.data,
    title = pick(['赛事报名', 'Event registrations']);
  return (
    <div ref={returnRef}>
      <PageContainer
        className="event-desk"
        title={title}
        extra={
          <Space>
            {fromInbox && (
              <Button onClick={() => navigate(-1)}>{pick(['返回待办', 'Back to inbox'])}</Button>
            )}
            {fromEvents && (
              <Button onClick={() => navigate(-1)}>
                {pick(['返回赛事列表', 'Back to events'])}
              </Button>
            )}
            {can('registration:export') && (
              <Button loading={exporting} onClick={() => void download()}>
                {pick(['导出筛选结果', 'Export results'])}
              </Button>
            )}
          </Space>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          {eventId && can('event:read') && <EventChecklistPolicy id={eventId} owner={owner} />}
          {stats.isError && (
            <Alert
              type="error"
              message={stats.error.message}
              action={
                <Button onClick={() => void stats.refetch()}>{pick(['重试', 'Retry'])}</Button>
              }
            />
          )}
          {stats.data && (
            <div className="registration-stats">
              <details>
                <summary className="xm-disclosure">
                  <strong>{pick(['报名统计', 'Registration statistics'])}</strong>
                  <span>
                    {pick(['已确认', 'Confirmed'])} {stats.data.confirmedTeams}{' '}
                    {pick(['队', 'teams'])} · {stats.data.confirmedMembers}{' '}
                    {pick(['人', 'members'])}
                  </span>
                </summary>
                <div className="registration-breakdown">
                  <h3>{pick(['按状态', 'By status'])}</h3>
                  <List
                    size="small"
                    dataSource={Object.entries(stats.data.byStatus)}
                    renderItem={([s, n]) => (
                      <List.Item>
                        {names[s as Entry['status']]} · {n}
                      </List.Item>
                    )}
                  />
                  <h3>{pick(['按组别', 'By division'])}</h3>
                  <List
                    size="small"
                    dataSource={stats.data.byDivision}
                    renderItem={(v) => (
                      <List.Item>
                        {v.name} · {v.teams} {pick(['队', 'teams'])} / {v.members}{' '}
                        {pick(['人', 'members'])}
                      </List.Item>
                    )}
                  />
                  <h3>{pick(['按国家或地区', 'By country or region'])}</h3>
                  <List
                    size="small"
                    dataSource={stats.data.byCountry}
                    renderItem={(v) => (
                      <List.Item>
                        {v.country} · {v.teams} {pick(['队', 'teams'])}
                      </List.Item>
                    )}
                  />
                </div>
              </details>
            </div>
          )}
          <div className="registration-tools">
            {eventId && (
              <Tag
                closable
                onClose={() => {
                  setParams({});
                  setPage(1);
                }}
              >
                {list.data?.items[0]?.event.name ?? eventId}
              </Tag>
            )}
            <Input.Search
              aria-label={pick(['队伍、报名号、领队', 'Team, entry or leader'])}
              defaultValue={q}
              allowClear
              placeholder={pick(['队伍、报名号、领队', 'Team, number or leader'])}
              onSearch={(v) => {
                keyword(v);
                setPage(1);
              }}
            />
            <Select
              aria-label={pick(['报名状态', 'Entry status'])}
              value={status}
              allowClear
              placeholder={pick(['全部状态', 'All statuses'])}
              options={Object.entries(names).map(([value, label]) => ({ value, label }))}
              onChange={(s) => {
                setStatus(s);
                setPage(1);
              }}
            />
          </div>
          {list.isError && <Alert type="error" message={list.error.message} />}
          <Table<Entry>
            className="registration-table"
            rowKey="id"
            loading={list.isLoading}
            scroll={{ x: 750 }}
            dataSource={list.data?.items}
            pagination={{
              current: page,
              pageSize: 20,
              total: list.data?.total,
              onChange: setPage,
              showSizeChanger: false,
            }}
            columns={[
              {
                title: pick(['队伍 / 报名号', 'Team / Entry']),
                render: (_, r) => (
                  <>
                    <Button type="link" onClick={() => select(r.id)}>
                      {r.teamName}
                    </Button>
                    <br />
                    {r.no}
                  </>
                ),
              },
              {
                title: pick(['赛事 / 组别', 'Event / division']),
                render: (_, r) => (
                  <>
                    {r.event.name}
                    <br />
                    {r.division?.name}
                  </>
                ),
              },
              {
                title: pick(['人数', 'Members']),
                dataIndex: 'memberCount',
                render: (n: number) => (
                  <>
                    {n}
                    <span className="registration-unit">{pick([' 人', ' members'])}</span>
                  </>
                ),
              },
              { title: pick(['状态', 'Status']), render: (_, r) => <Tag>{names[r.status]}</Tag> },
              {
                title: pick(['提交时间（北京）', 'Submitted (UTC+8)']),
                render: (_, r) => settlementTime(r.submittedAt) || '—',
              },
            ]}
          />
        </Space>
        <Drawer
          rootClassName="event-sheet"
          width="min(660px,100vw)"
          open={!!open}
          title={
            d ? (
              <span className="registration-heading">
                {d.teamName}
                <Tag>{names[d.status]}</Tag>
              </span>
            ) : (
              title
            )
          }
          onClose={() => select(null)}
        >
          {detail.isError && <Alert message={detail.error.message} type="error" />}
          {d && (
            <>
              {['AWAITING_PAYMENT', 'CONFIRMED'].includes(d.status) && d.teamId && (
                <RegistrationChecklist key={d.id} id={d.id} owner={owner} />
              )}
              <Descriptions
                column={1}
                bordered
                size="small"
                items={[
                  [pick(['报名号', 'Entry number']), d.no],
                  [pick(['状态', 'Status']), names[d.status]],
                  [
                    pick(['赛事 / 组别', 'Event / division']),
                    d.event.name + ' · ' + (d.division?.name ?? '—'),
                  ],
                  [pick(['国家地区 / 城市', 'Country / city']), d.country.name + ' · ' + d.city],
                  [pick(['单位', 'Organization']), d.organization],
                  [
                    pick(['领队', 'Leader']),
                    [
                      d.leaderName,
                      d.leaderPhone.countryCode + ' ' + d.leaderPhone.number,
                      d.leaderEmail,
                    ].join(' · '),
                  ],
                  [pick(['参赛人数', 'Members']), d.memberCount],
                  [
                    pick(['需要邀请函', 'Invitation letter requested']),
                    d.needInvitationLetter ? pick(['是', 'Yes']) : pick(['否', 'No']),
                  ],
                  [
                    pick(['已收金额', 'Amount paid']),
                    d.paidAmount ? (
                      <Money amount={d.paidAmount.amount} currency={d.paidAmount.currency} />
                    ) : (
                      '—'
                    ),
                  ],
                  [
                    pick(['退款金额', 'Amount refunded']),
                    d.refundAmount ? (
                      <Money amount={d.refundAmount.amount} currency={d.refundAmount.currency} />
                    ) : (
                      '—'
                    ),
                  ],
                  [pick(['付款时间（北京）', 'Paid at (UTC+8)']), settlementTime(d.paidAt) || null],
                  [
                    pick(['退款时间（北京）', 'Refunded at (UTC+8)']),
                    settlementTime(d.refundedAt) || null,
                  ],
                  [pick(['节目', 'Program']), d.programTitle],
                  [
                    pick(['报价（人民币）', 'Quoted fee (CNY)']),
                    new Intl.NumberFormat(locale, { style: 'currency', currency: 'CNY' }).format(
                      d.quote.finalBase / 100,
                    ),
                  ],
                  [pick(['备注', 'Notes']), d.remark],
                  [pick(['审核原因', 'Review reason']), d.rejectReason],
                  [
                    pick(['队伍照片', 'Team photo']),
                    d.teamPhoto?.url ? (
                      <img src={d.teamPhoto.url} alt="" style={{ maxWidth: 240, maxHeight: 160 }} />
                    ) : null,
                  ],
                  [pick(['队伍简介', 'Team introduction']), d.teamIntro],
                  [
                    pick(['队伍档案', 'Team profile']),
                    d.teamSlug
                      ? pick([
                          '已关联独立公开的队伍档案，报名审核不修改其公开资料',
                          'Linked to an independently published profile; approval does not change its public details',
                        ])
                      : pick([
                          '审核通过只建立内部草稿；公开许可和团队权限分别处理',
                          'Approval creates an internal draft; publication and team roles are separate',
                        ]),
                  ],
                ].map(([label, children]) => ({ label, children: children ?? '—' }))}
              />
              {d.attachments.length > 0 && (
                <List
                  header={pick(['报名材料', 'Entry documents'])}
                  dataSource={d.attachments}
                  renderItem={(a) => (
                    <List.Item>
                      {
                        <Button type="link" onClick={() => void attachment(a.id)}>
                          {a.name}
                        </Button>
                      }
                    </List.Item>
                  )}
                />
              )}
              <details className="registration-history">
                <summary className="xm-disclosure">
                  {pick(['报名处理记录', 'Entry history'])} · {d.statusLogs.length}
                </summary>
                <Timeline
                  style={{ marginTop: 18 }}
                  items={d.statusLogs.map((log) => ({
                    children: (
                      <>
                        {names[log.status as Entry['status']] ?? log.status} ·{' '}
                        {settlementTime(log.at)} (UTC+8) {log.remark}
                      </>
                    ),
                  }))}
                />
              </details>
              {d.status === 'SUBMITTED' && can('registration:process') && (
                <Space>
                  <Button type="primary" onClick={() => setAction('APPROVE')}>
                    {pick(['通过审核', 'Approve'])}
                  </Button>
                  <Button
                    danger
                    onClick={() => {
                      setReason('');
                      setAction('REJECT');
                    }}
                  >
                    {pick(['驳回', 'Reject'])}
                  </Button>
                </Space>
              )}
              {can('registration:process') && (
                <Space wrap className="registration-actions">
                  {d.status === 'AWAITING_PAYMENT' &&
                    online.isSuccess &&
                    !online.data?.some((p) => p.blocksOffline) && (
                      <Button type="primary" onClick={() => setBilling('CONFIRM_PAYMENT')}>
                        {billingNames.CONFIRM_PAYMENT}
                      </Button>
                    )}
                  {['SUBMITTED', 'AWAITING_PAYMENT'].includes(d.status) && (
                    <Button danger onClick={() => setBilling('CANCEL')}>
                      {billingNames.CANCEL}
                    </Button>
                  )}
                  {d.status === 'CONFIRMED' &&
                    d.paidAmount &&
                    online.isSuccess &&
                    !online.data?.some((p) => p.blocksOffline) && (
                      <Button danger onClick={() => setBilling('REFUND')}>
                        {billingNames.REFUND}
                      </Button>
                    )}
                  {['CONFIRMED', 'AWAITING_PAYMENT'].includes(d.status) &&
                    online.data?.some((p) => p.blocksOffline) && (
                      <Alert
                        type="info"
                        showIcon
                        message={pick([
                          '已有线上支付记录，请先核对下方支付进度，暂不可登记线下收退。',
                          'Review the online payment below. Offline entries are currently unavailable.',
                        ])}
                      />
                    )}
                  {online.isError && <Alert type="error" message={online.error.message} />}
                </Space>
              )}
              <PaymentRecords id={d.id} type="registrations" status={d.status} />
              {d.teamId && can('registration:process') && can('result:write') && (
                <RegistrationPublication key={d.id} entry={d} />
              )}
              {['CONFIRMED', 'AWAITING_PAYMENT'].includes(d.status) && (
                <details className="registration-history">
                  <summary className="xm-disclosure">
                    {pick(['赛后资料', 'Post-event documents'])}
                  </summary>
                  <DocumentList
                    route="registrations/{id}/documents"
                    keys={{ id: d.id }}
                    permission="registration:process"
                    purpose="REGISTRATION_DOCUMENT"
                    accept="application/pdf,image/jpeg,image/png,audio/mpeg,audio/mp4,.m4a"
                    kinds={[
                      { value: 'CERTIFICATE', label: ['获奖证书', 'Certificate'] },
                      { value: 'JUDGE_AUDIO', label: ['评委录音点评', 'Judge recording'] },
                      { value: 'OTHER', label: ['其他资料', 'Other'] },
                    ]}
                    hint={[
                      '上传后领队会收到通知，可在官网“我的报名”下载（私有文件，链接 5 分钟有效）。',
                      'The team leader is notified and downloads from My registrations (private, 5-minute links).',
                    ]}
                  />
                </details>
              )}
            </>
          )}
        </Drawer>
        {billing &&
          d &&
          (() => {
            const route = 'registrations/{id}/transition',
              all = fieldsFor(route, 'post');
            const field = { CONFIRM_PAYMENT: 'payment', REFUND: 'refund', CANCEL: 'reason' }[
              billing
            ];
            const refund = billing === 'REFUND' && d.paidAmount;
            const schema = { properties: { [field]: all.properties![field] }, required: [field] };
            return (
              <FormSheet
                key={d.id + billing}
                title={billingNames[billing]}
                submitLabel={
                  billing === 'REFUND'
                    ? pick(['核对退款金额', 'Review refund'])
                    : billingNames[billing]
                }
                schema={schema}
                hideLanguage
                labels={{
                  payment: ['到账凭证', 'Payment receipt'],
                  refund: ['退款凭证', 'Refund record'],
                  reason: [
                    '取消原因（领队可见）',
                    'Cancellation reason (visible to the team leader)',
                  ],
                }}
                initial={
                  billing === 'CONFIRM_PAYMENT'
                    ? { payment: { currency: d.quote.display.currency } }
                    : {}
                }
                close={() => setBilling(null)}
                reviewSummary={
                  billing === 'CANCEL'
                    ? undefined
                    : (draft) => {
                        const record = draft[field];
                        if (
                          !isRow(record) ||
                          typeof record.amount !== 'number' ||
                          !Number.isSafeInteger(record.amount)
                        )
                          return null;
                        const currency = refund ? refund.currency : record.currency;
                        if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency))
                          return null;
                        return (
                          <span role="status">
                            {refund ? pick(['本次退回', 'Refund']) : pick(['本次实收', 'Received'])}{' '}
                            ·{' '}
                            <b>
                              <Money amount={record.amount} currency={currency} /> {currency}
                            </b>
                            {!refund && (
                              <span className="receipt-time">
                                {pick(['付款时间（北京）', 'Paid at (UTC+8)'])} ·{' '}
                                {settlementTime(record.paidAt) || pick(['待填写', 'Not set'])}
                              </span>
                            )}
                          </span>
                        );
                      }
                }
                renderFields={
                  billing === 'CANCEL'
                    ? undefined
                    : (draft, update) => (
                        <ReceiptFields
                          schema={all.properties![field]}
                          refundCurrency={refund ? refund.currency : undefined}
                          draft={draft}
                          update={update}
                        />
                      )
                }
                beforeSubmit={billing === 'CANCEL' ? undefined : (draft) => reviewReceipt(d, draft)}
                submit={async (draft) => {
                  const body = payload(schema, draft);
                  const receipt = body[field];
                  if (isRow(receipt) && receipt.amountBase == null) delete receipt.amountBase;
                  await request('post', route, {
                    keys: { id: d.id },
                    body: { action: billing, ...body },
                  });
                  await Promise.all(
                    [
                      'registration',
                      'registrations',
                      'registration-stats',
                      'dashboard',
                      'desk',
                      'registration-payment',
                    ].map((k) => cache.invalidateQueries({ queryKey: [k] })),
                  );
                }}
              >
                <p>
                  {d.no} · {d.teamName}
                </p>
                {billing === 'CONFIRM_PAYMENT' && (
                  <Alert
                    type="info"
                    showIcon
                    message={
                      <>
                        {pick(['报名报价', 'Quoted fee'])} · <Money {...d.quote.display} />
                      </>
                    }
                    className="registration-billing-note"
                    description={pick([
                      '按凭证填写实收金额。人民币按元填，100 元填 100。切换币种会清空金额。备注仅供内部核对。',
                      'Match the receipt. For CNY 100, enter 100. Changing currency clears amounts. Notes are internal.',
                    ])}
                  />
                )}
                {refund && (
                  <Alert
                    type="warning"
                    showIcon
                    message={
                      <>
                        {pick(['实收', 'Received'])} · <Money {...refund} /> · {refund.currency}
                      </>
                    }
                    className="registration-billing-note"
                    description={pick([
                      '按凭证填写退款金额，人民币按元填。部分退款也会结束报名并释放名额，之后无法再次退款。备注仅供内部核对。',
                      'Match the refund receipt. Even a partial refund ends the registration and releases the place. No further refund can be recorded. Notes are internal.',
                    ])}
                  />
                )}
              </FormSheet>
            );
          })()}
        <Modal
          open={!!action}
          title={
            action === 'APPROVE'
              ? pick(['通过这笔报名？', 'Approve this entry?'])
              : pick(['驳回这笔报名', 'Reject this entry'])
          }
          confirmLoading={review.isPending}
          okText={
            action === 'APPROVE' ? pick(['确认通过', 'Approve']) : pick(['确认驳回', 'Reject'])
          }
          cancelText={pick(['返回核对', 'Review details'])}
          okButtonProps={{
            danger: action === 'REJECT',
            disabled: d?.status !== 'SUBMITTED' || (action === 'REJECT' && !reason.trim()),
          }}
          onOk={() => review.mutate()}
          onCancel={() => setAction(null)}
        >
          <p>
            {d?.teamName} · {d?.no}
          </p>
          {action === 'APPROVE' && (
            <p>
              {pick([
                '仅通过报名与名额审核，不公开队照、简介，也不授予团队管理权限。',
                'Approves entry and quota only. Photos, introductions and team management roles require separate decisions.',
              ])}
            </p>
          )}
          {action === 'REJECT' && (
            <>
              <p>
                {pick([
                  '请说明需要补正的内容，领队可见。',
                  'Describe what the team leader needs to correct.',
                ])}
              </p>
              <Input.TextArea
                aria-label={pick(['驳回原因', 'Reason for rejection'])}
                placeholder={pick(['填写给领队的原因', 'Reason for the team leader'])}
                maxLength={200}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </>
          )}
        </Modal>
      </PageContainer>
    </div>
  );
}

export function RegistrationsPage() {
  const { me } = useAuth();
  const [params] = useSearchParams();
  return (
    <RegistrationWorkspace
      key={
        navigationOwner(me) +
        ':' +
        (params.get('eventId') ?? '') +
        ':' +
        (params.get('status') ?? '')
      }
    />
  );
}
