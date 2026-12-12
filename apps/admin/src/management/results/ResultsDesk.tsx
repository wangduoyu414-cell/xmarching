import { useState } from 'react';
import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Descriptions, Popconfirm, Space, Table } from 'antd';
import { downloadExport } from '../../api';
import { useAuth } from '../../auth';
import { useI18n, type Bilingual } from '../../i18n';
import { ReferenceSelect } from '../Fields';
import { describe } from '../Resources';
import { label, type Row } from '../model';
import { ResultDiff } from './ResultDiff';
import { ResultEditor } from './ResultEditor';
import { resultValue } from './resultValue';
import { useResultWorkspace } from './useResultWorkspace';
import type { ResultWorkspace } from './workspace';

export function ResultsDesk({ name }: { name: Bilingual }) {
  const { pick } = useI18n();
  const [id, select] = useState('');
  return (
    <PageContainer className="event-desk" title={pick(name)}>
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <ReferenceSelect
          resource="events"
          labelText={pick(['选择赛事', 'Select event'])}
          value={id || null}
          onChange={(v) => select(String(v ?? ''))}
        />
        {/* A late upload response must never appear in a different event's workspace. */}
        {id && <WorkspacePanel key={id} id={id} />}
      </Space>
    </PageContainer>
  );
}

const columns = [
  'place',
  'award',
  'divisionCode',
  'teamId',
  'showId',
  'totalScore',
  'captions',
  'published',
];

function WorkspacePanel({ id }: { id: string }) {
  const { pick, locale } = useI18n();
  const { can } = useAuth();
  const { message } = App.useApp();
  const { query, draft, refresh } = useResultWorkspace(id);
  const [snapshot, edit] = useState<ResultWorkspace | null>(null);
  const workspace = query.data;
  const publication = (
    workspace as
      | (ResultWorkspace & {
          publication?: {
            teamId: string;
            name: string;
            registrationStatus: string | null;
            mode: string;
            visible: boolean;
            hasResult: boolean;
            photoVisible: boolean;
          }[];
        })
      | undefined
  )?.publication;
  const canWrite = can('result:write');
  const disabled = !workspace || draft.isPending || query.isFetching || query.isError || !!snapshot;
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {canWrite && (
        <Space wrap>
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
          {can('file:write') && (
            <label>
              {pick(['导入成绩草稿', 'Import draft results'])}
              <input
                disabled={disabled}
                type="file"
                accept=".xlsx"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file && workspace)
                    draft.mutate({ kind: 'import', file, expectedRevision: workspace.revision });
                }}
              />
            </label>
          )}
          <Button
            disabled={disabled}
            onClick={() => {
              if (workspace) {
                draft.reset();
                edit(workspace);
              }
            }}
          >
            {pick(['编辑 / 发布成绩', 'Edit or publish results'])}
          </Button>
        </Space>
      )}
      {query.error && (
        <Alert
          type="error"
          message={query.error.message}
          action={
            <Button onClick={() => void query.refetch()} loading={query.isFetching}>
              {pick(['重试', 'Retry'])}
            </Button>
          }
        />
      )}
      {draft.error && <Alert type="error" message={draft.error.message} />}
      {publication && (
        <section>
          <h3>{pick(['发榜前核对公开名单', 'Check publication permissions'])}</h3>
          <p>
            {pick([
              '待缴与已确认分别显示。仅队名许可不带照片；整队不公开时，含该队成绩的发布会被拒绝。站外队伍沿用已公开档案。',
              'Payment and confirmation are shown separately. Name-only permission excludes photos. Publishing a restricted team is blocked. External teams use their published profiles.',
            ])}
          </p>
          <Table
            rowKey="teamId"
            size="small"
            pagination={false}
            dataSource={publication}
            columns={[
              { title: pick(['队伍', 'Team']), dataIndex: 'name' },
              {
                title: pick(['报名状态', 'Registration']),
                render: (_, row) => row.registrationStatus ?? pick(['站外参赛', 'External entry']),
              },
              {
                title: pick(['公榜范围', 'Public scope']),
                render: (_, row) =>
                  !row.visible
                    ? pick(['不公开', 'Not public'])
                    : row.mode === 'NAME'
                      ? pick(['仅队名与成绩', 'Name and results only'])
                      : pick(['既有公开档案', 'Existing public profile']),
              },
              {
                title: pick(['工作稿有成绩', 'Result in draft']),
                render: (_, row) =>
                  row.hasResult ? pick(['有', 'Yes']) : pick(['无，请核对', 'No; check roster']),
              },
            ]}
          />
        </section>
      )}
      {draft.data && <Descriptions column={1} items={describe(draft.data, locale)} />}
      {workspace?.hasDraft && (
        <>
          <Alert
            type="info"
            showIcon
            message={pick([
              '正在查看修订草稿，官网仍显示上次发布的成绩。',
              'Viewing a draft. The previous results remain public.',
            ])}
            action={
              canWrite && (
                <Popconfirm
                  key={workspace.revision}
                  disabled={disabled}
                  title={pick(['放弃本场全部未发布修订？', 'Discard all unpublished revisions?'])}
                  onConfirm={() =>
                    draft.mutate({ kind: 'discard', expectedRevision: workspace.revision })
                  }
                >
                  <Button disabled={disabled}>{pick(['放弃草稿', 'Discard draft'])}</Button>
                </Popconfirm>
              )
            }
          />
          <ResultDiff official={workspace.official} next={workspace.working} />
        </>
      )}
      <Table<Row>
        loading={query.isFetching || draft.isPending}
        rowKey={(r) => String(r.id)}
        pagination={{ defaultPageSize: 25, showSizeChanger: true }}
        scroll={{ x: 'max-content' }}
        dataSource={workspace?.working ?? []}
        columns={columns.map((k) => ({
          title: label(k, locale),
          key: k,
          render: (_, r) => resultValue(k, r[k], locale),
        }))}
      />
      {canWrite && snapshot && (
        <ResultEditor id={id} snapshot={snapshot} close={() => edit(null)} saved={refresh} />
      )}
    </Space>
  );
}
