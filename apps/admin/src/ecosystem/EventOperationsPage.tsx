import { useQuery } from '@tanstack/react-query';
import { useListReturn } from '../useListReturn';
import { navigationOwner } from '../navigation-memory';
import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Card, Form, Space } from 'antd';
import { useState } from 'react';
import { Link } from 'react-router';
import { RecordFields, ReferenceSelect } from '../management/Fields';
import { fieldsFor, request, type Row } from '../management/model';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useRetryKey } from './shared';
import { Inbox } from './OperationsPage';
import { EventDutyImpact } from './EventDutyImpact';
export function EventOperationsPage() {
  const [context, setContext, owner] = useListReturn('event-operations', { id: '' });
  return (
    <EventOperationsWorkspace
      key={owner + ':' + context.id}
      id={context.id}
      selectEvent={(id) => setContext({ id })}
    />
  );
}
function EventOperationsWorkspace({
  id,
  selectEvent,
}: {
  id: string;
  selectEvent: (id: string) => void;
}) {
  const { pick, locale } = useI18n(),
    { can, me } = useAuth(),
    { message } = App.useApp(),
    retry = useRetryKey();
  const [edited, setDraft] = useState<Row>(),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const route = 'events/{id}/operations';
  // Persist only the selected event ID; returning always reads the current server record.
  const settings = useQuery({
    queryKey: ['event-operations', navigationOwner(me), id],
    enabled: !!id,
    gcTime: 0,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    queryFn: () => request<Row>('get', route, { keys: { id } }),
  });
  const draft = edited ?? settings.data;
  const fields = [
    'mode',
    'liveSessionId',
    'cdnUrl',
    'fallbackUrl',
    'notice',
    'escalation',
    'reason',
  ];
  return (
    <PageContainer title={pick(['赛期值守与直播', 'Event operations and broadcast'])}>
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <Alert
          showIcon
          type="info"
          message={pick([
            '直播默认关闭。填写负责人和升级联系办法，生成值守事项并分派；RTC 故障可切换已验收的 CDN，停止播出选 OFF。公开通知与内部联系信息分开填写。',
            'Broadcasts start disabled. Assign duty owners and escalation contacts; use a verified CDN during an RTC incident, or select OFF to stop. Public notices are separate from internal contacts.',
          ])}
        />
        <Space wrap>
          <ReferenceSelect
            resource="events"
            labelText={pick(['赛事', 'Event'])}
            value={id}
            onChange={(v) => {
              selectEvent(String(v ?? ''));
            }}
          />
          <Button
            disabled={!id || busy || settings.isFetching}
            onClick={async () => {
              setBusy(true);
              try {
                const { data } = await settings.refetch({ throwOnError: true });
                setDraft(data);
              } catch (e) {
                message.error((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {pick(['读取设置', 'Load settings'])}
          </Button>
        </Space>
        {settings.isError && <Alert type="error" showIcon message={settings.error.message} />}
        {draft && (
          <Card title={String(draft.eventName)}>
            <Form layout="vertical" disabled={busy || settings.isFetching}>
              <RecordFields
                schema={fieldsFor(route, 'patch')}
                omit={['version']}
                value={draft}
                onChange={setDraft}
                language={locale === 'en' ? 'en' : 'zh-CN'}
                labels={{
                  mode: ['播出方式', 'Broadcast mode'],
                  liveSessionId: ['全站直播场次', 'Public live session'],
                  cdnUrl: ['主 CDN 播放地址（HTTPS）', 'Primary HTTPS CDN URL'],
                  fallbackUrl: ['备用 CDN 播放地址（HTTPS）', 'Fallback HTTPS CDN URL'],
                  notice: ['公开播出提示（多语言）', 'Public multilingual notice'],
                  escalation: [
                    '值守负责人、升级联系人与处理步骤（仅后台）',
                    'Duty lead, escalation contacts and steps (private)',
                  ],
                  reason: ['修改依据', 'Reason'],
                }}
              />
              {can('ecosystem_season:write') && (
                <Button
                  type="primary"
                  loading={busy || settings.isFetching}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const body = Object.fromEntries(
                        [...fields, 'version'].map((k) => [
                          k,
                          draft[k] ?? (k === 'reason' ? '' : ''),
                        ]),
                      );
                      setDraft(
                        await request<Row>('patch', route, {
                          keys: { id },
                          body,
                          idempotencyKey: retry({ id, body }),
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
                  {pick(['保存播出设置', 'Save broadcast settings'])}
                </Button>
              )}
            </Form>
          </Card>
        )}
        {draft && can('ecosystem_operations:read') && (
          <Card
            title={pick(['赛事值守待办', 'Event duty tasks'])}
            extra={
              can('ecosystem_season:write') && can('ecosystem_operations:write') ? (
                <Button
                  loading={busy || settings.isFetching}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await request('post', 'events/{id}/operations/prepare', {
                        keys: { id },
                        idempotencyKey: retry({ id, prepare: true }),
                      });
                      setRevision((v) => v + 1);
                    } catch (e) {
                      message.error((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {pick(['生成值守清单', 'Prepare duty tasks'])}
                </Button>
              ) : null
            }
          >
            <EventDutyImpact id={id} revision={revision} />
            <Inbox key={id + ':' + revision} eventId={id} />
          </Card>
        )}
        <Space wrap>
          <Link to="/ecosystem/live">{pick(['直播排期', 'Live sessions'])}</Link>
          <Link to="/ecosystem/content-packs">
            {pick(['内容包与参演卡', 'Content packs and participation cards'])}
          </Link>
          <Link to="/ecosystem/inquiries">{pick(['成绩与问询', 'Results and inquiries'])}</Link>
        </Space>
      </Space>
    </PageContainer>
  );
}
