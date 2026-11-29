import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Drawer, Input, Select, Space, Typography } from 'antd';
import { useState } from 'react';
import { ResourceTable } from '../management/Resources';
import { ReferenceSelect } from '../management/Fields';
import { request, type Row } from '../management/model';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useRetryKey } from './shared';
const route = 'events/{id}/content-pack';
const languages = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'es', 'fr', 'de'];
type Item = { type: string; targetId: string; title: string; sort: number };
type Pack = Row & {
  eventName: string;
  status: string;
  items: Item[];
  candidates: Item[];
  newsDrafts: Record<string, string>;
};
const keyFor = (item: Item) => item.type + ':' + item.targetId;
export function ContentPacksPage() {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp();
  const [eventId, setEventId] = useState(''),
    [draft, setDraft] = useState<Pack>(),
    [language, setLanguage] = useState('zh-CN'),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const retry = useRetryKey(),
    write = can('ecosystem_season:write');
  async function execute(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function reorder(index: number, delta: number) {
    if (!draft) return;
    const items = [...draft.items];
    [items[index], items[index + delta]] = [items[index + delta], items[index]];
    setDraft({ ...draft, items: items.map((item, sort) => ({ ...item, sort })) });
  }
  return (
    <PageContainer title={pick(['赛后内容包', 'Post-event content packs'])}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert
          showIcon
          type="info"
          message={pick([
            '赛后自动汇集公开素材。八语草稿须逐项人工核对后发布；参演卡依据已确认个人署名生成，默认仅本人可见。',
            'Review all eight language drafts before publishing. Participation cards use confirmed personal credits and start private.',
          ])}
        />
        {write && can('event:read') && (
          <Space wrap>
            <ReferenceSelect
              resource="events"
              value={eventId}
              labelText={pick(['赛事', 'Event'])}
              onChange={(v) => setEventId(String(v ?? ''))}
            />
            <Button
              loading={busy}
              disabled={!eventId}
              onClick={() =>
                execute(async () => {
                  setDraft(
                    await request<Pack>('post', route + '/generate', {
                      keys: { id: eventId },
                      idempotencyKey: retry({ eventId, action: 'generate' }),
                    }),
                  );
                  setRevision((v) => v + 1);
                })
              }
            >
              {pick(['生成 / 打开草稿', 'Generate / Open draft'])}
            </Button>
          </Space>
        )}
        <ResourceTable
          key={revision}
          resource={{
            list: 'content-packs',
            detail: route,
            columns: ['eventName', 'status', 'dueAt'],
            filters: ['status'],
            labels: {
              eventName: ['赛事', 'Event'],
              dueAt: ['48 小时时限', '48-hour deadline'],
              newsDrafts: ['新闻草稿', 'News drafts'],
              candidates: ['可用素材', 'Available sources'],
            },
            actions: [
              {
                title: ['审定并发布', 'Approve and publish'],
                route: route + '/publish',
                method: 'post',
                permission: 'ecosystem_season:write',
                idempotent: true,
                allowed: (r) => r.status === 'DRAFT',
                fields: [],
              },
              {
                title: ['撤下', 'Unpublish'],
                route: route + '/unpublish',
                method: 'post',
                permission: 'ecosystem_season:write',
                idempotent: true,
                allowed: (r) => r.status === 'PUBLISHED',
                fields: [],
              },
            ],
          }}
          rowChildren={(row) => (
            <Button
              loading={busy}
              onClick={() =>
                execute(async () =>
                  setDraft(await request<Pack>('get', route, { keys: { id: String(row.id) } })),
                )
              }
            >
              {pick(['编排与改稿', 'Arrange and edit'])}
            </Button>
          )}
        />
      </Space>
      <Drawer
        width={720}
        open={!!draft}
        onClose={() => setDraft(undefined)}
        title={draft?.eventName}
      >
        {draft && (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Alert
              type="info"
              message={pick([
                '发布前请核对署名与素材授权，并审定全部语言的新闻。已发布内容请先撤下再编辑。',
                'Check credits, source permissions and every language. Unpublish before editing a published pack.',
              ])}
            />
            <Typography.Text strong>
              {pick(['选取素材（保留当前顺序）', 'Select sources (preserve order)'])}
            </Typography.Text>
            <Select
              mode="multiple"
              style={{ width: '100%' }}
              disabled={!write || draft.status !== 'DRAFT' || busy}
              value={draft.items.map(keyFor)}
              options={draft.candidates.map((item) => ({
                value: keyFor(item),
                label: item.title + ' · ' + item.type,
              }))}
              onChange={(keys: string[]) => {
                const kept = draft.items.filter((item) => keys.includes(keyFor(item)));
                const added = draft.candidates.filter(
                  (item) =>
                    keys.includes(keyFor(item)) &&
                    !kept.some((old) => keyFor(old) === keyFor(item)),
                );
                setDraft({
                  ...draft,
                  items: [...kept, ...added].map((item, sort) => ({ ...item, sort })),
                });
              }}
            />
            {draft.items.map((item, index) => (
              <Space key={keyFor(item)}>
                <Typography.Text>
                  {index + 1}. {item.title}
                </Typography.Text>
                <Button
                  size="small"
                  disabled={!write || draft.status !== 'DRAFT' || busy || index === 0}
                  onClick={() => reorder(index, -1)}
                >
                  {pick(['上移', 'Up'])}
                </Button>
                <Button
                  size="small"
                  disabled={
                    !write || draft.status !== 'DRAFT' || busy || index === draft.items.length - 1
                  }
                  onClick={() => reorder(index, 1)}
                >
                  {pick(['下移', 'Down'])}
                </Button>
              </Space>
            ))}
            <Select
              aria-label={pick(['稿件语言', 'Draft language'])}
              value={language}
              onChange={setLanguage}
              options={languages.map((value) => ({ value, label: value }))}
            />
            <Input.TextArea
              aria-label={pick(['新闻稿', 'News draft'])}
              rows={12}
              maxLength={20000}
              showCount
              disabled={!write || draft.status !== 'DRAFT' || busy}
              value={draft.newsDrafts[language] ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  newsDrafts: { ...draft.newsDrafts, [language]: e.target.value },
                })
              }
            />
            {write && draft.status === 'DRAFT' && (
              <Button
                type="primary"
                loading={busy}
                onClick={() =>
                  execute(async () => {
                    const body = {
                      items: draft.items,
                      newsDrafts: draft.newsDrafts,
                      version: draft.version,
                    };
                    setDraft(
                      await request<Pack>('put', route, {
                        keys: { id: String(draft.id) },
                        body,
                        idempotencyKey: retry({ id: draft.id, ...body }),
                      }),
                    );
                    setRevision((v) => v + 1);
                    message.success(pick(['草稿已保存', 'Draft saved']));
                  })
                }
              >
                {pick(['保存草稿', 'Save draft'])}
              </Button>
            )}
          </Space>
        )}
      </Drawer>
    </PageContainer>
  );
}
