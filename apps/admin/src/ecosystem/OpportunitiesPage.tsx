import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Space, Tabs } from 'antd';
import { Link } from 'react-router';
import { ResourceTable, type Action } from '../management/Resources';
import { request, type Row } from '../management/model';
import { useI18n } from '../i18n';
const permission = 'ecosystem_matching:write';
function ApplicationFiles({ row }: { row: Row }) {
  const { message } = App.useApp(),
    { pick } = useI18n();
  return (
    <Space wrap>
      {(Array.isArray(row.attachments) ? row.attachments : []).map((id, i) => (
        <Button
          key={String(id)}
          onClick={async () => {
            try {
              const f = await request<Row>('get', 'applications/{id}/files/{fileId}', {
                keys: { id: String(row.id), fileId: String(id) },
              });
              window.open(String(f.url), '_blank', 'noopener,noreferrer');
            } catch (e) {
              message.error((e as Error).message);
            }
          }}
        >
          {pick(['私密附件', 'Private attachment'])} {i + 1}
        </Button>
      ))}
    </Space>
  );
}
function Applications({ opportunityId }: { opportunityId?: string }) {
  const action = (key: string, title: [string, string], statuses: string[]): Action => ({
    title,
    route: 'applications/{id}',
    method: 'patch',
    permission,
    idempotent: true,
    fields: ['reason'],
    prepare: (r) => ({ version: r.version, action: key }),
    allowed: (r) => statuses.includes(String(r.status)),
  });
  return (
    <ResourceTable
      initialFilters={opportunityId ? { opportunityId } : {}}
      resource={{
        list: 'applications',
        detail: 'applications/{id}',
        columns: ['opportunityId', 'applicantUserId', 'status', 'resumeConfirmedAt', 'createdAt'],
        filters: ['status'],
        actions: [
          action('VIEW', ['标为已查看', 'Mark viewed'], ['SUBMITTED']),
          action('SHORTLIST', ['列入候选', 'Shortlist'], ['SUBMITTED', 'VIEWED']),
          action('ACCEPT', ['录用', 'Accept'], ['SUBMITTED', 'VIEWED', 'SHORTLISTED']),
          action('DECLINE', ['婉拒', 'Decline'], ['SUBMITTED', 'VIEWED', 'SHORTLISTED']),
        ],
      }}
      rowChildren={(r) => <ApplicationFiles row={r} />}
    />
  );
}
export function OpportunitiesPage() {
  const { pick } = useI18n();
  return (
    <PageContainer title={pick(['机会与投递', 'Opportunities and applications'])}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '二手与租赁为成人联系信息，不收集或生成履历。价格/租金填“报酬”，起止时间填交付/租期，交易条件写入说明。商业机会须人工审核，未成年人只可投递本校、本团的非商业机会，并须家长同意。录用后由本人确认履历及可见范围。',
          'Used and rental listings connect adults without collecting resumes. Use compensation for price/rent, dates for availability and descriptions for terms. Commercial opportunities require manual review. Minors require affiliation and guardian consent for educational opportunities. Applicants confirm resume visibility after acceptance.',
        ])}
      />
      <Space style={{ marginTop: 16 }}>
        <Link to="/ecosystem/moderation">{pick(['审核与举报', 'Moderation and reports'])}</Link>
      </Space>
      <Tabs
        items={[
          {
            key: 'opportunities',
            label: pick(['机会', 'Opportunities']),
            children: (
              <ResourceTable
                resource={{
                  list: 'opportunities',
                  detail: 'opportunities/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['title', 'type', 'posterType', 'commercial', 'deadline', 'status'],
                  filters: ['q', 'type', 'status', 'posterType', 'posterId'],
                  createPreset: () => ({
                    posterType: 'ALLIANCE',
                    posterId: 'PLATFORM',
                    type: 'COMMERCIAL_GIG',
                    regionCode: 'CN-BJ',
                    acceptsMinors: false,
                    needsGuardianConsent: false,
                  }),
                  actions: [
                    {
                      title: ['审核决定', 'Review'],
                      route: 'opportunities/{id}/review',
                      method: 'post',
                      permission,
                      idempotent: true,
                      fields: ['decision', 'reason'],
                      prepare: (r) => ({ version: r.version }),
                      allowed: (r) => r.status === 'PENDING_REVIEW',
                    },
                    {
                      title: ['关闭机会', 'Close'],
                      route: 'opportunities/{id}/close',
                      method: 'post',
                      permission,
                      idempotent: true,
                      fields: ['reason'],
                      prepare: (r) => ({ version: r.version }),
                      allowed: (r) => ['PENDING_REVIEW', 'OPEN'].includes(String(r.status)),
                    },
                  ],
                }}
                rowChildren={(r) => <Applications opportunityId={String(r.id)} />}
              />
            ),
          },
          {
            key: 'applications',
            label: pick(['投递记录', 'Applications']),
            children: <Applications />,
          },
        ]}
      />
    </PageContainer>
  );
}
