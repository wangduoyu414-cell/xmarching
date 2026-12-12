import { navigationOwner } from '../navigation-memory';
import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Form, Space, Tabs } from 'antd';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ResourceTable } from '../management/Resources';
import { RecordFields, ReferenceSelect } from '../management/Fields';
import { fieldsFor, request, type Row } from '../management/model';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useRetryKey } from './shared';
const write = 'ecosystem_season:write';
function Evidence({ row }: { row: Row }) {
  const { pick } = useI18n(),
    { message } = App.useApp();
  return (
    <Space wrap>
      {((row.evidenceFileIds ?? []) as string[]).map((fileId, i) => (
        <Button
          key={fileId}
          onClick={async () => {
            try {
              const f = await request<{ url: string }>('get', 'inquiries/{id}/files/{fileId}', {
                keys: { id: String(row.id), fileId },
              });
              window.open(f.url, '_blank', 'noopener');
            } catch (e) {
              message.error((e as Error).message);
            }
          }}
        >
          {pick(['查看证据', 'View evidence'])} {i + 1}
        </Button>
      ))}
    </Space>
  );
}
function ResultsSettings() {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp();
  const [eventId, setEventId] = useState(''),
    [draft, setDraft] = useState<Row>(),
    [busy, setBusy] = useState(false);
  const retryKey = useRetryKey(),
    route = 'events/{id}/results-settings';
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '成绩首次公开时自动记录发布时间；编辑分数不会重启冷静期。',
          'The first public release starts the cooldown; score edits do not restart it.',
        ])}
      />
      <ReferenceSelect
        resource="events"
        value={eventId}
        labelText={pick(['赛事', 'Event'])}
        onChange={(v) => {
          setEventId(String(v ?? ''));
          setDraft(undefined);
        }}
      />
      <Button
        disabled={!eventId || busy}
        onClick={async () => {
          setBusy(true);
          try {
            setDraft(await request<Row>('get', route, { keys: { id: eventId } }));
          } catch (e) {
            message.error((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {pick(['读取赛事资料', 'Load event settings'])}
      </Button>
      {draft && (
        <Form layout="vertical">
          <RecordFields
            schema={fieldsFor(route, 'patch')}
            value={draft}
            onChange={setDraft}
            language={locale === 'en' ? 'en' : 'zh-CN'}
            labels={{
              judgeNames: ['评委姓名（逐项填写）', 'Judge names'],
              scoringExplanation: ['评分说明', 'Scoring explanation'],
            }}
          />
          {can(write) && (
            <Button
              type="primary"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const body = {
                    judgeNames: draft.judgeNames,
                    scoringExplanation: draft.scoringExplanation,
                    version: draft.version,
                  };
                  setDraft(
                    await request<Row>('patch', route, {
                      keys: { id: eventId },
                      body,
                      idempotencyKey: retryKey({ eventId, ...body }),
                    }),
                  );
                  message.success(pick(['已保存', 'Saved']));
                } catch (e) {
                  message.error((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {pick(['保存', 'Save'])}
            </Button>
          )}
        </Form>
      )}
    </Space>
  );
}
export function InquiriesPage() {
  const { pick } = useI18n(),
    { can, me } = useAuth();
  const location = useLocation(),
    navigate = useNavigate();
  const state = location.state as { source?: string; owner?: string; recordId?: string } | null;
  const fromInbox = state?.source === 'inbox' && state.owner === navigationOwner(me);
  const recordId =
    fromInbox && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(state?.recordId ?? '')
      ? state!.recordId
      : undefined;
  return (
    <PageContainer
      title={pick(['成绩问询', 'Results inquiries'])}
      extra={
        fromInbox ? (
          <Button onClick={() => navigate(-1)}>{pick(['返回待办', 'Back to inbox'])}</Button>
        ) : undefined
      }
    >
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert
          showIcon
          type="info"
          message={pick([
            '问询正文与证据仅相关认证领队和处理人员可见。公开汇总必须另写匿名摘要，赛季结束后才展示。',
            'Inquiries and evidence are private. Write a separate anonymous summary for publication after the season ends.',
          ])}
        />
        <Space>
          {can('ecosystem_foundation:read') && (
            <Link to="/ecosystem/policies">
              {pick(['冷静期与期限设置', 'Cooldown and deadlines'])}
            </Link>
          )}
          {can('ecosystem_moderation:read') && (
            <Link to="/ecosystem/moderation">
              {pick(['审核与关键词', 'Moderation and keywords'])}
            </Link>
          )}
        </Space>
        <Tabs
          items={[
            {
              key: 'inquiries',
              label: pick(['问询处理', 'Inquiries']),
              children: (
                <ResourceTable
                  navigationKey={recordId ? 'inquiries:task:' + recordId : 'inquiries'}
                  initialRecordId={recordId}
                  resource={{
                    list: 'inquiries',
                    detail: 'inquiries/{id}',
                    columns: ['item', 'eventId', 'teamId', 'status', 'answerDueAt', 'overdue'],
                    filters: ['eventId', 'status'],
                    labels: {
                      item: ['问询分项', 'Score item'],
                      question: ['问题', 'Question'],
                      answer: ['答复', 'Answer'],
                      evidenceFileIds: ['私密证据', 'Private evidence'],
                      answerDueAt: ['答复期限', 'Answer due'],
                      publicSummary: ['人工匿名摘要', 'Edited anonymous summary'],
                      publishAnonymized: [
                        '允许赛季结束后公开摘要',
                        'Publish summary after the season',
                      ],
                    },
                    actions: [
                      {
                        title: ['编辑 / 撤下摘要', 'Edit / Withdraw summary'],
                        route: 'inquiries/{id}/publication',
                        method: 'patch',
                        permission: write,
                        idempotent: true,
                        allowed: (r) => ['ANSWERED', 'CLOSED'].includes(String(r.status)),
                        fields: ['publishAnonymized', 'publicSummary'],
                      },
                      {
                        title: ['答复', 'Answer'],
                        route: 'inquiries/{id}/answer',
                        method: 'post',
                        permission: write,
                        idempotent: true,
                        allowed: (r) => ['SUBMITTED', 'ACCEPTED'].includes(String(r.status)),
                        prepare: (r) => ({
                          ...r,
                          answer: '',
                          publicSummary: '',
                          publishAnonymized: false,
                        }),
                        fields: ['answer', 'publishAnonymized', 'publicSummary'],
                      },
                      {
                        title: ['受理 / 拒绝 / 归档', 'Accept / Reject / Close'],
                        route: 'inquiries/{id}/action',
                        method: 'post',
                        permission: write,
                        idempotent: true,
                        allowed: (r) =>
                          ['SUBMITTED', 'ACCEPTED', 'ANSWERED'].includes(String(r.status)),
                        prepare: (r) => ({
                          ...r,
                          action:
                            r.status === 'ANSWERED'
                              ? 'CLOSE'
                              : r.status === 'SUBMITTED'
                                ? 'ACCEPT'
                                : 'REJECT',
                          reason: '',
                        }),
                        fields: ['action', 'reason'],
                      },
                    ],
                  }}
                  rowChildren={(r) => <Evidence row={r} />}
                />
              ),
            },
            ...(can('event:read')
              ? [
                  {
                    key: 'settings',
                    label: pick(['评分资料', 'Scoring information']),
                    children: <ResultsSettings />,
                  },
                ]
              : []),
          ]}
        />
      </Space>
    </PageContainer>
  );
}
