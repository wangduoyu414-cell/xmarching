import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, DatePicker, Input, Select, Space, Table, Tag } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import type { components } from '@xmarching/api-types';
import { ReferenceSelect } from '../management/Fields';
import { request } from '../management/model';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useRetryKey } from './shared';
type Member = components['schemas']['GraduationMemberDto'];
export function AlumniPage() {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message, modal } = App.useApp(),
    retry = useRetryKey();
  const [team, setTeam] = useState(''),
    [state, setState] = useState('CURRENT'),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<Member[]>([]),
    [show, setShow] = useState(''),
    [date, setDate] = useState(dayjs()),
    [reason, setReason] = useState(''),
    [busy, setBusy] = useState(false);
  // 换团队、状态或页码时清空勾选：渲染期比较前后值（React 推荐写法），不在 effect 里 setState
  const selKey = `${team}|${state}|${page}`;
  const [selKeySeen, setSelKeySeen] = useState(selKey);
  if (selKeySeen !== selKey) {
    setSelKeySeen(selKey);
    setSelected([]);
  }
  const data = useQuery({
    queryKey: ['alumni', team, state, page],
    enabled: !!team,
    queryFn: () =>
      request<{ items: Member[]; total: number }>('get', 'teams/{id}/graduations', {
        keys: { id: team },
        query: { state, page, pageSize: 50 },
      }),
  });
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      setSelected([]);
      await data.refetch();
      message.success(pick(['已保存', 'Saved']));
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <PageContainer title={pick(['毕业与校友', 'Graduation and alumni'])}>
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          message={pick([
            '批量毕业会结束本团成员权限，生成私密校友记录。本人可领取纪念海报并选择是否订阅本团机会；关联“最后一场”须已有本人确认署名。',
            'Graduation ends current team membership access and creates a private alumni record. Members can claim a poster and opt in to team opportunities; a final show requires confirmed participation.',
          ])}
        />
        <Space wrap>
          <ReferenceSelect
            resource="teams"
            value={team}
            labelText={pick(['乐团', 'Team'])}
            onChange={(v) => {
              setTeam(String(v ?? ''));
              setPage(1);
              setShow('');
            }}
          />
          <Select
            value={state}
            onChange={(v) => {
              setState(v);
              setPage(1);
            }}
            options={[
              { value: 'CURRENT', label: pick(['在团成员', 'Current members']) },
              { value: 'ALUMNI', label: pick(['已毕业', 'Alumni']) },
              { value: 'ALL', label: pick(['全部', 'All']) },
            ]}
          />
          <Button disabled={!team} onClick={() => data.refetch()}>
            {pick(['刷新', 'Refresh'])}
          </Button>
        </Space>
        {can('ecosystem_schools:write') && (
          <Space wrap>
            <DatePicker
              value={date}
              maxDate={dayjs()}
              allowClear={false}
              onChange={(v) => v && setDate(v)}
              aria-label={pick(['毕业日期', 'Graduation date'])}
            />
            {can('ecosystem_graph:read') && (
              <ReferenceSelect
                resource="shows"
                value={show}
                labelText={pick(['最后一场（可选）', 'Final show (optional)'])}
                fixedQuery={{ scopeId: team, status: 'PUBLISHED' }}
                onChange={(v) => setShow(String(v ?? ''))}
              />
            )}
            <Input
              value={reason}
              maxLength={500}
              placeholder={pick([
                '填写标记或撤销依据',
                'Reason for recording or reversing graduation',
              ])}
              onChange={(e) => setReason(e.target.value)}
              style={{ width: 320 }}
            />
            <Button
              type="primary"
              loading={busy}
              disabled={!selected.length || !reason.trim()}
              onClick={() =>
                modal.confirm({
                  title: pick(['确认批量毕业', 'Confirm graduation']),
                  content: pick([
                    `将为 ${selected.length} 位成员生成私密毕业记录，并结束在团权限。`,
                    `Create private graduation records and end team access for ${selected.length} members.`,
                  ]),
                  onOk: () =>
                    run(() => {
                      const body = {
                        members: selected.map((m) => ({ id: m.id, version: m.version })),
                        graduatedAt: date.startOf('day').toISOString(),
                        ...(show ? { lastShowId: show } : {}),
                        reason,
                      };
                      return request('post', 'teams/{id}/graduations', {
                        keys: { id: team },
                        body,
                        idempotencyKey: retry(body),
                      });
                    }),
                })
              }
            >
              {pick(['标记所选成员毕业', 'Graduate selected members'])}
            </Button>
          </Space>
        )}
        {data.isError && <Alert type="error" message={(data.error as Error).message} />}
        <Table<Member>
          rowKey="id"
          loading={data.isFetching || busy}
          dataSource={data.data?.items ?? []}
          pagination={{
            current: page,
            pageSize: 50,
            total: data.data?.total ?? 0,
            onChange: setPage,
            showSizeChanger: false,
          }}
          rowSelection={
            can('ecosystem_schools:write')
              ? {
                  selectedRowKeys: selected.map((m) => m.id),
                  onChange: (_, rows) => setSelected(rows),
                  getCheckboxProps: (r) => ({
                    disabled:
                      !!r.graduatedAt || !['MEMBER', 'LEADER', 'SECTION_LEADER'].includes(r.role),
                  }),
                }
              : undefined
          }
          columns={[
            { title: pick(['成员', 'Member']), dataIndex: 'displayName' },
            {
              title: pick(['身份', 'Role']),
              dataIndex: 'role',
              render: (v) => <Tag>{v === 'ALUMNI' ? pick(['校友', 'Alumni']) : v}</Tag>,
            },
            {
              title: pick(['毕业时间', 'Graduated']),
              dataIndex: 'graduatedAt',
              render: (v) => (v ? dayjs(v).format('YYYY-MM-DD') : '—'),
            },
            { title: pick(['最后一场', 'Final show']), dataIndex: 'lastShowTitle' },
            {
              title: pick(['操作', 'Actions']),
              render: (_, row) =>
                row.graduatedAt && can('ecosystem_schools:write') ? (
                  <Button
                    disabled={!reason.trim()}
                    onClick={() =>
                      run(() => {
                        const body = { version: row.version, reason };
                        return request('post', 'team-members/{id}/graduation/revoke', {
                          keys: { id: row.id },
                          body,
                          idempotencyKey: retry({ id: row.id, ...body }),
                        });
                      })
                    }
                  >
                    {pick(['撤销毕业记录', 'Reverse graduation'])}
                  </Button>
                ) : null,
            },
          ]}
        />
      </Space>
    </PageContainer>
  );
}
