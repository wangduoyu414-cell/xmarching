import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { PageContainer } from '@ant-design/pro-components';
import {
  DownloadOutlined,
  EditOutlined,
  FileExcelOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { Alert, App, Button, Popconfirm, Skeleton, Tabs, Tag } from 'antd';
import { ApiError } from '@xmarching/api-types';
import { downloadExport } from '../../api';
import { useAuth } from '../../auth';
import { useI18n, type Bilingual } from '../../i18n';
import { ReferenceSelect } from '../Fields';
import { display } from '../model';
import { ImportReceipt } from './ImportReceipt';
import { ResultDiff } from './ResultDiff';
import { ResultEditor } from './ResultEditor';
import { PublicationTable, ResultsTable } from './ResultTables';
import { useResultWorkspace } from './useResultWorkspace';
import type { ResultWorkspace } from './workspace';
import './results.css';

export function ResultsDesk({ name }: { name: Bilingual }) {
  const { pick } = useI18n();
  const { can, me } = useAuth();
  const [params, setParams] = useSearchParams();
  const eventId = params.get('eventId') ?? '';
  const id = /^[0-9A-HJKMNP-TV-Z]{26}$/.test(eventId) ? eventId : '';
  const select = (value: unknown) => {
    const next = new URLSearchParams(params);
    if (value) next.set('eventId', String(value));
    else next.delete('eventId');
    setParams(next, { replace: true });
  };
  return (
    <PageContainer className="event-desk results-desk" title={pick(name)}>
      <div className="results-layout">
        <div className="result-event">
          <strong>{pick(['选择赛事', 'Select event'])}</strong>
          <ReferenceSelect
            resource="events"
            labelText={pick(['选择赛事', 'Select event'])}
            value={id || null}
            onChange={select}
          />
        </div>
        {id ? (
          <WorkspacePanel key={[id, me?.id, can('result:write')].join('/')} id={id} />
        ) : (
          <section className="results-empty">
            <FileExcelOutlined />
            <h3>{pick(['选择赛事查看成绩', 'Select an event to view results'])}</h3>
            <p>
              {can('result:write')
                ? pick([
                    '查看工作稿与正式成绩，核对队伍可公开的内容后发布。',
                    'Review draft and official results and check team permissions before publishing.',
                  ])
                : pick([
                    '可查看成绩明细和队伍公开范围。',
                    'View results and team publication permissions.',
                  ])}
            </p>
          </section>
        )}
      </div>
    </PageContainer>
  );
}

function WorkspacePanel({ id }: { id: string }) {
  const { pick, locale } = useI18n();
  const { can, me } = useAuth();
  const { message } = App.useApp();
  const canWrite = can('result:write');
  const canImport = canWrite && can('file:write');
  const { query, event, draft, refresh } = useResultWorkspace(id, me?.id, canWrite, locale);
  const [snapshot, edit] = useState<ResultWorkspace | null>(null);
  const [tab, setTab] = useState('working');
  const fileInput = useRef<HTMLInputElement>(null);
  const workspace = query.data;
  const names = useMemo(
    () => ({
      teams: new Map((workspace?.publication ?? []).map((r) => [r.teamId, r.name])),
      divisions: new Map(
        (event.data?.divisions ?? []).map((d) => [d.code, display(d.name, locale)]),
      ),
    }),
    [workspace?.publication, event.data, locale],
  );
  if (query.isPending) return <Skeleton active paragraph={{ rows: 4 }} />;
  if (!workspace)
    return (
      <Alert
        type="error"
        showIcon
        message={query.error?.message ?? pick(['无法读取成绩', 'Results unavailable'])}
        action={
          <Button onClick={() => void query.refetch()} loading={query.isFetching}>
            {pick(['重试', 'Retry'])}
          </Button>
        }
      />
    );
  const publication = workspace.publication ?? [];
  const blocked = publication.filter((r) => r.hasResult && !r.visible);
  const disabled = draft.isPending || query.isFetching || query.isError || !!snapshot;
  const receipt = canWrite && workspace.lastImport;
  const retry = !!receipt && (!!receipt.errors.length || !receipt.imported);
  const conflict = draft.error instanceof ApiError && draft.error.code === 'VERSION_CONFLICT';
  const fileError = draft.error instanceof ApiError && draft.error.code === 'VALIDATION_FAILED';
  const importLabel = retry
    ? pick(['上传修正表', 'Upload corrected rows'])
    : pick(['导入成绩草稿', 'Import draft results']);
  return (
    <>
      {query.isError && (
        <Alert
          type="error"
          showIcon
          message={query.error.message}
          action={
            <Button onClick={() => void query.refetch()} loading={query.isFetching}>
              {pick(['重试', 'Retry'])}
            </Button>
          }
        />
      )}
      <div className="results-toolbar">
        <div>
          <Tag
            color={
              workspace.hasDraft ? 'warning' : workspace.official.length ? 'success' : 'default'
            }
          >
            {workspace.hasDraft
              ? pick(['修订中', 'Revising'])
              : workspace.official.length
                ? pick(['已发布', 'Published'])
                : pick(['未发布', 'Unpublished'])}
          </Tag>
          <span>
            {pick([
              `工作稿 ${workspace.working.length} 条 · 正式成绩 ${workspace.official.length} 条`,
              `${workspace.working.length} working · ${workspace.official.length} official`,
            ])}
          </span>
        </div>
        {canWrite && (
          <div>
            <Button
              icon={<DownloadOutlined />}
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
            {canImport && (
              <>
                <input
                  ref={fileInput}
                  hidden
                  disabled={disabled}
                  aria-label={importLabel}
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file || disabled) return;
                    if (!/\.xlsx$/i.test(file.name) || !file.size || file.size > 5 * 1024 * 1024) {
                      message.error(
                        pick([
                          '请选择非空且不超过 5 MB 的 .xlsx 表格。',
                          'Choose a non-empty .xlsx workbook up to 5 MB.',
                        ]),
                      );
                      return;
                    }
                    setTab('working');
                    draft.mutate({ kind: 'import', file, expectedRevision: workspace.revision });
                  }}
                />
                <Button
                  disabled={disabled}
                  icon={<UploadOutlined />}
                  loading={draft.isPending && draft.variables?.kind === 'import'}
                  onClick={() => fileInput.current?.click()}
                >
                  {importLabel}
                </Button>
              </>
            )}
            <Button
              type="primary"
              icon={<EditOutlined />}
              disabled={disabled}
              onClick={() => {
                draft.reset();
                edit(workspace);
              }}
            >
              {pick(['编辑 / 发布成绩', 'Edit or publish results'])}
            </Button>
          </div>
        )}
      </div>
      {canImport && (
        <details className="result-guide">
          <summary>
            {pick([
              'Excel 填写说明 · 最多 5,000 行，5 MB',
              'Excel instructions · up to 5,000 rows, 5 MB',
            ])}
          </summary>
          <p>
            {pick([
              '使用模板首张工作表，保留表头，只填写纯文本或数字。按组别和队伍更新工作稿，未列出的行保留。导入不会直接发榜。',
              'Keep the first sheet and its headings. Enter plain text or numbers. Matching teams and divisions update the draft. Other entries are kept. Imports are never published automatically.',
            ])}
          </p>
          <p>
            {pick([
              '可在「公开名单」中复制队伍编号。不分组别可留空，分项成绩使用 JSON 数组或留空。',
              'Copy team IDs from the publication roster. Leave the division blank for overall standings. Use a JSON array for captions or leave blank.',
            ])}
          </p>
          {names.divisions.size > 0 && (
            <div>
              {[...names.divisions].map(([code, title]) => (
                <Tag key={code}>
                  {title} · {code}
                </Tag>
              ))}
            </div>
          )}
        </details>
      )}
      {draft.error && (
        <Alert
          type={conflict ? 'warning' : 'error'}
          showIcon
          message={
            conflict
              ? pick([
                  '成绩已被其他人员更新，本次操作未生效。',
                  'The results changed. Your action was not applied.',
                ])
              : fileError
                ? pick([
                    '未能读取表格，请使用模板并保留原始表头。',
                    'Could not read the workbook. Use the template and preserve the headers.',
                  ])
                : draft.error.message
          }
          description={
            conflict &&
            pick(['请核对最新工作稿，再重新操作。', 'Check the latest draft before trying again.'])
          }
          action={
            <Button disabled={disabled} onClick={() => draft.reset()}>
              {pick(['知道了', 'Dismiss'])}
            </Button>
          }
        />
      )}
      {receipt && !draft.isPending && !query.isError && (
        <ImportReceipt key={receipt.createdAt} receipt={receipt} />
      )}
      {workspace.hasDraft && (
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
                onConfirm={() => {
                  setTab('working');
                  draft.mutate({ kind: 'discard', expectedRevision: workspace.revision });
                }}
              >
                <Button
                  disabled={disabled}
                  loading={draft.isPending && draft.variables?.kind === 'discard'}
                >
                  {pick(['放弃草稿', 'Discard draft'])}
                </Button>
              </Popconfirm>
            )
          }
        />
      )}
      {blocked.length > 0 && (
        <Alert
          type="warning"
          showIcon
          message={pick([
            `${blocked.length} 支队伍尚未获准公开。可保存工作稿，发布前请核对名单。`,
            `${blocked.length} teams lack publication permission. You can save a draft while checking the roster.`,
          ])}
          action={
            <Button onClick={() => setTab('publication')}>
              {pick(['核对名单', 'Review roster'])}
            </Button>
          }
        />
      )}
      <Tabs
        activeKey={!workspace.hasDraft && tab === 'diff' ? 'working' : tab}
        onChange={setTab}
        items={[
          {
            key: 'working',
            label: pick(['成绩明细', 'Results']),
            children: <ResultsTable workspace={workspace} names={names} />,
          },
          {
            key: 'publication',
            label: pick([
              `公开名单 · ${publication.length}`,
              `Publication roster · ${publication.length}`,
            ]),
            children: <PublicationTable rows={publication} />,
          },
          ...(workspace.hasDraft
            ? [
                {
                  key: 'diff',
                  label: pick(['修订对比', 'Revisions']),
                  children: (
                    <ResultDiff
                      official={workspace.official}
                      next={workspace.working}
                      names={names}
                    />
                  ),
                },
              ]
            : []),
        ]}
      />
      {canWrite && snapshot && (
        <ResultEditor
          key={snapshot.revision}
          id={id}
          snapshot={snapshot}
          names={names}
          close={() => edit(null)}
          saved={refresh}
          reload={edit}
        />
      )}
    </>
  );
}
