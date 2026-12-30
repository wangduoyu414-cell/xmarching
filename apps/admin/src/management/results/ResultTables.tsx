import { useState } from 'react';
import { Alert, Input, Table, Tag, Typography } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { useI18n, type Bilingual } from '../../i18n';
import { display } from '../model';
import { resultValue } from './resultValue';
import type { ResultWorkspace } from './workspace';

export interface ResultNames {
  teams: Map<string, string>;
  divisions: Map<string, string>;
}
type Publication = NonNullable<ResultWorkspace['publication']>[number];
const registrationStates: Record<string, Bilingual> = {
  SUBMITTED: ['已提交', 'Submitted'],
  AWAITING_PAYMENT: ['待缴费', 'Awaiting payment'],
  CONFIRMED: ['已确认', 'Confirmed'],
  REJECTED: ['已拒绝', 'Rejected'],
  CANCELLED: ['已取消', 'Cancelled'],
  REFUNDED: ['已退款', 'Refunded'],
};
export function ResultsTable({
  workspace,
  names,
}: {
  workspace: ResultWorkspace;
  names: ResultNames;
}) {
  const { pick, locale } = useI18n();
  const [filter, setFilter] = useState('');
  const { teams, divisions } = names;
  const restrictedTeams = new Set(
    workspace.publication?.filter((r) => !r.visible).map((r) => r.teamId),
  );
  const status = (row: ResultWorkspace['working'][number]) =>
    restrictedTeams.has(row.teamId)
      ? pick(['不公开', 'Private'])
      : row.published
        ? pick(['已发布', 'Published'])
        : pick(['工作稿', 'Draft']);
  const query = filter.trim().toLowerCase();
  const rows = workspace.working.filter(
    (row) =>
      !query ||
      [
        row.teamId,
        teams.get(row.teamId),
        row.divisionCode,
        divisions.get(row.divisionCode ?? ''),
      ].some((v) => v?.toLowerCase().includes(query)),
  );
  const search = pick(['搜索队名、编号或组别', 'Search team, ID or division']);
  return (
    <>
      {workspace.working.length > 0 && (
        <Input
          allowClear
          aria-label={search}
          className="result-search"
          prefix={<SearchOutlined />}
          placeholder={search}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      <Table
        size="small"
        rowKey="id"
        pagination={{
          defaultPageSize: 25,
          hideOnSinglePage: true,
          showSizeChanger: true,
          responsive: true,
        }}
        dataSource={rows}
        locale={{
          emptyText: query
            ? pick(['没有匹配的成绩', 'No matching results'])
            : pick(['本场暂无成绩', 'No results for this event yet']),
        }}
        expandable={{
          expandedRowRender: (r) => (
            <dl className="result-details">
              <dt>{pick(['队伍编号', 'Team ID'])}</dt>
              <dd>
                <Typography.Text copyable>{r.teamId}</Typography.Text>
              </dd>
              <dt>{pick(['组别代码', 'Division code'])}</dt>
              <dd>{r.divisionCode || '—'}</dd>
              <dt>{pick(['节目编号', 'Programme ID'])}</dt>
              <dd>{r.showId || '—'}</dd>
              <dt>{pick(['奖项', 'Award'])}</dt>
              <dd>
                {resultValue('award', r.award, locale)}{' '}
                {r.awardLabel && display(r.awardLabel, locale)}
              </dd>
              <dt>{pick(['分项成绩', 'Captions'])}</dt>
              <dd>{resultValue('captions', r.captions, locale)}</dd>
              <dt>{pick(['发布状态', 'Status'])}</dt>
              <dd>{status(r)}</dd>
            </dl>
          ),
        }}
        columns={[
          {
            title: pick(['名次', 'Place']),
            dataIndex: 'place',
            width: 64,
            align: 'center',
            sorter: (a, b) => a.place - b.place,
          },
          {
            title: pick(['队伍 / 组别', 'Team / Division']),
            render: (_, r) => (
              <>
                <strong>{teams.get(r.teamId) ?? r.teamId}</strong>
                <div className="admin-meta">
                  {divisions.get(r.divisionCode ?? '') ||
                    r.divisionCode ||
                    pick(['不分组别', 'Overall'])}
                </div>
              </>
            ),
          },
          {
            title: pick(['总分', 'Score']),
            render: (_, r) => <strong>{r.totalScore}</strong>,
            width: 92,
            align: 'right',
            sorter: (a, b) => a.totalScore - b.totalScore,
          },
          {
            title: pick(['奖项', 'Award']),
            responsive: ['md'],
            render: (_, r) =>
              r.awardLabel && display(r.awardLabel, locale) !== '—'
                ? display(r.awardLabel, locale)
                : resultValue('award', r.award, locale),
          },
          {
            title: pick(['分项成绩', 'Captions']),
            responsive: ['xl'],
            render: (_, r) => (
              <span className="result-captions">{resultValue('captions', r.captions, locale)}</span>
            ),
          },
          {
            title: pick(['发布状态', 'Status']),
            responsive: ['lg'],
            width: 110,
            render: (_, r) => (
              <Tag color={r.published && !restrictedTeams.has(r.teamId) ? 'success' : 'default'}>
                {status(r)}
              </Tag>
            ),
          },
        ]}
      />
    </>
  );
}

export function PublicationTable({ rows }: { rows: Publication[] }) {
  const { pick } = useI18n();
  const priority = (row: Publication) => (row.hasResult ? (row.visible ? 2 : 0) : 1);
  const sorted = [...rows].sort((a, b) => priority(a) - priority(b));
  const missing = rows.filter((r) => !r.hasResult && r.registrationStatus === 'CONFIRMED').length;
  return (
    <>
      <p className="admin-meta">
        {pick([
          '仅队名许可不展示照片。站外队伍沿用已公开档案。撤回授权后，已有正式成绩原样保留并停止公开，该队新增成绩需重新取得授权。',
          'Name-only permission excludes photos. External teams use their published profiles. After withdrawal, existing results stay private and unchanged. New entries require permission.',
        ])}
      </p>
      {missing > 0 && (
        <Alert
          type="info"
          showIcon
          message={pick([
            `${missing} 支已确认队伍还没有成绩，请核对名单。`,
            `${missing} confirmed teams have no result yet. Check the roster.`,
          ])}
        />
      )}
      <Table
        rowKey="teamId"
        size="small"
        pagination={{ defaultPageSize: 25, hideOnSinglePage: true, responsive: true }}
        dataSource={sorted}
        columns={[
          {
            title: pick(['队伍 / 报名', 'Team / Entry']),
            render: (_, r) => (
              <>
                <Typography.Text
                  strong
                  copyable={{
                    text: r.teamId,
                    tooltips: [pick(['复制队伍编号', 'Copy team ID']), pick(['已复制', 'Copied'])],
                  }}
                >
                  {r.name}
                </Typography.Text>
                <div className="admin-meta">
                  {r.registrationStatus
                    ? pick(registrationStates[r.registrationStatus] ?? ['其他状态', 'Other status'])
                    : pick(['站外参赛', 'External entry'])}
                </div>
              </>
            ),
          },
          {
            title: pick(['公榜范围', 'Visibility']),
            render: (_, r) =>
              !r.visible ? (
                <Tag color={r.hasResult ? 'error' : 'default'}>{pick(['不公开', 'Private'])}</Tag>
              ) : r.mode === 'NAME' ? (
                pick(['仅队名与成绩', 'Name and results only'])
              ) : (
                pick(['既有公开档案', 'Public profile'])
              ),
          },
          {
            title: pick(['工作稿', 'Draft']),
            render: (_, r) =>
              r.hasResult ? pick(['已录入', 'Entered']) : pick(['未录入', 'Missing']),
          },
        ]}
      />
    </>
  );
}
