import { SocialDesk } from './SocialDesk';
import { PaymentRecords, Reconciliation } from './PaymentRecords';
import { useImageCrop } from '@xmarching/image-editor';
import { imageAccept } from '../content/ImageUpload';
import { useRef, useState } from 'react';
import { Alert, App, Button, Descriptions, Select, Space, Tabs } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../auth';
import { uploadFile, openPreview } from '../content/content';
import { useI18n } from '../i18n';
import type { MenuNode } from '../menu';
import { lessonResource, resources, skuResource, voteItems, voteRecords } from './catalog';
import { describe, FormSheet, ResourceTable } from './Resources';
import { FxDesk, RevenueDesk, SettingsDesk } from './Operations';
import { display, fieldsFor, isRow, recordKey, request, type Params, type Row } from './model';
import { VideoPanel } from './VideoPanel';
import { WEB_ORIGIN } from '../config';
import { SourcesReport } from './Marketing';

function Snapshot({ route, keys = {} }: { route: string; keys?: Params }) {
  const { locale } = useI18n(),
    q = useQuery({
      queryKey: ['desk', route, keys, locale],
      queryFn: () => request<Row>('get', route, { keys }),
    });
  return q.isError ? (
    <Alert type="error" message={q.error.message} />
  ) : (
    <Descriptions column={1} bordered items={q.data ? describe(q.data, locale) : []} />
  );
}
function TranslationDesk() {
  const { modal } = App.useApp();
  const { pick, locale } = useI18n(),
    cache = useQueryClient(),
    [targetLocale, selectLocale] = useState('en'),
    [operation, setOperation] = useState<'run' | 'review' | null>(null),
    [task, select] = useState<string | null>(null),
    [target, setTarget] = useState<Row>({});
  const route = 'translations/' + operation,
    schema = fieldsFor(route, 'post');
  const detail = useQuery({
    queryKey: ['desk', 'translation-task', task],
    enabled: !!task,
    queryFn: () => request<Row>('get', 'translations/tasks/{id}', { keys: { id: task! } }),
    refetchInterval: (q) =>
      ['QUEUED', 'RUNNING'].includes(String(q.state.data?.status)) ? 1500 : false,
  });
  function buttons(row: Row) {
    return (
      <Space>
        {(['run', 'review'] as const).map((k) => (
          <Button
            key={k}
            onClick={() => {
              setTarget(row);
              setOperation(k);
            }}
          >
            {k === 'run'
              ? pick(['提交翻译', 'Translate'])
              : pick(['校对状态', 'Review translation'])}
          </Button>
        ))}
      </Space>
    );
  }
  return (
    <>
      <ResourceTable
        resource={resources['/settings/translations']}
        initialFilters={{ locale: 'en' }}
        onFiltersChange={(f) => selectLocale(String(f.locale ?? 'en'))}
        extra={buttons({})}
        rowChildren={buttons}
      />
      {task && (
        <section>
          <h3>{pick(['翻译任务', 'Translation task'])}</h3>
          {detail.isError && <Alert type="error" message={detail.error.message} />}
          <Descriptions column={1} items={detail.data ? describe(detail.data, locale) : []} />
        </section>
      )}
      {operation && (
        <FormSheet
          title={
            operation === 'run'
              ? pick(['机器翻译', 'Machine translation'])
              : pick(['校对译文', 'Review translation'])
          }
          schema={schema}
          initial={{
            entityType: target.entityType ?? 'ARTICLE',
            entityId: target.entityId ?? '',
            ...(operation === 'run'
              ? { targetLocales: [targetLocale], overwrite: false }
              : { locale: targetLocale, reviewed: true }),
          }}
          close={() => setOperation(null)}
          beforeSubmit={(draft) =>
            operation !== 'run' || draft.overwrite !== true
              ? Promise.resolve(true)
              : new Promise<boolean>((resolve) =>
                  modal.confirm({
                    title: pick(['确认强制覆盖已有译文？', 'Overwrite existing translations?']),
                    content: pick([
                      '这会覆盖人工稿及已审校保护的内容。请先对照原文、当前译文和术语；如只需补缺项，请取消并关闭覆盖选项。',
                      'This can replace manual and review-protected text. Compare source, current translations and glossary first. To fill gaps only, cancel and turn overwrite off.',
                    ]),
                    okButtonProps: { danger: true },
                    onOk: () => resolve(true),
                    onCancel: () => resolve(false),
                  }),
                )
          }
          submit={async (body) => {
            const r = await request<Row>('post', route, { body });
            if (operation === 'run') select(String(r.taskId ?? r.id));
            await cache.invalidateQueries({ queryKey: ['desk'] });
          }}
        />
      )}
    </>
  );
}
function FilePicker() {
  const { can } = useAuth(),
    { pick, locale } = useI18n(),
    cache = useQueryClient(),
    { message } = App.useApp();
  const [purpose, setPurpose] = useState<'CONTENT_IMAGE' | 'QR_CODE' | 'DOCUMENT' | 'BANNER_IMAGE'>(
      'CONTENT_IMAGE',
    ),
    [busy, setBusy] = useState(false);
  const crop = useImageCrop(locale, 'admin'),
    input = useRef<HTMLInputElement>(null);
  if (!can('file:write')) return null;
  return (
    <Space wrap>
      {crop.dialog}
      <Select
        disabled={busy}
        aria-label={pick(['文件用途', 'File purpose'])}
        value={purpose}
        onChange={setPurpose}
        options={[
          { value: 'CONTENT_IMAGE', label: pick(['内容图片', 'Content image']) },
          { value: 'BANNER_IMAGE', label: pick(['轮播图片', 'Banner image']) },
          { value: 'QR_CODE', label: pick(['客服二维码', 'QR code']) },
          { value: 'DOCUMENT', label: pick(['文档', 'Document']) },
        ]}
      />
      <Button loading={busy} onClick={() => input.current?.click()}>
        {pick(['上传素材', 'Upload file'])}
      </Button>
      <input
        ref={input}
        hidden
        accept={purpose === 'DOCUMENT' ? '.pdf' : imageAccept(purpose)}
        type="file"
        disabled={busy}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          try {
            const file =
              purpose === 'DOCUMENT' ? f : await crop.editFile(f, { qr: purpose === 'QR_CODE' });
            if (!file) return;
            await uploadFile(file, purpose);
            await cache.invalidateQueries({ queryKey: ['desk', 'files'] });
            message.success(pick(['素材已入库', 'File saved']));
          } catch (error) {
            message.error((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Space>
  );
}
function Preview({
  type,
  row,
}: {
  type: 'expert' | 'base' | 'product' | 'team' | 'work';
  row: Row;
}) {
  const { pick, locale } = useI18n(),
    { message } = App.useApp(),
    image = row.photoFileId;
  return (
    <Space direction="vertical">
      {type === 'expert' && isRow(image) && typeof image.url === 'string' && (
        <div className="desk-portrait">
          <img src={image.url} alt={display(row.name, locale)} />
          <img
            className="desk-portrait-ink"
            src={WEB_ORIGIN + '/brand/portrait-brush.svg'}
            alt=""
          />
        </div>
      )}
      <Button
        onClick={() =>
          openPreview(type, recordKey(row), locale).catch((e) => message.error(e.message))
        }
      >
        {pick(['预览官网资料', 'Preview public profile'])}
      </Button>
    </Space>
  );
}
/** 把本季已确认报名的队伍一次加入人气投票候选。 */
function ImportTeams({ campaign }: { campaign: Row }) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp(),
    cache = useQueryClient(),
    [busy, setBusy] = useState(false);
  if (!can('vote:write')) return null;
  return (
    <Button
      loading={busy}
      disabled={!campaign.seasonId || campaign.status === 'CANCELLED'}
      title={
        campaign.seasonId
          ? undefined
          : pick(['先给投票活动选择赛季', 'Set the campaign season first'])
      }
      onClick={async () => {
        setBusy(true);
        try {
          const r = await request<Row>('post', 'vote-campaigns/{id}/items/import-teams', {
            keys: { id: recordKey(campaign) },
          });
          message.success(
            pick([
              `新增 ${r.created} 支队伍，已有 ${r.existing} 支，跳过未发布档案 ${r.skipped} 支`,
              `Added ${r.created}, already listed ${r.existing}, skipped ${r.skipped} unpublished`,
            ]),
          );
          await cache.invalidateQueries({ queryKey: ['desk'] });
        } catch (e) {
          message.error((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {pick(['导入本季已确认报名的队伍', 'Import confirmed teams of the season'])}
    </Button>
  );
}
export function DeskPage({ node }: { node: MenuNode }) {
  const { pick } = useI18n(),
    [params] = useSearchParams(),
    path = node.path;
  const { can } = useAuth();
  const workshop = (courseId: string, lessonId?: string) =>
    can('ecosystem_learning:read') && (
      <Link
        to={
          '/learning/workshop?' +
          new URLSearchParams({ courseId, ...(lessonId ? { lessonId } : {}) })
        }
      >
        {pick(lessonId ? ['编辑课时', 'Open lesson'] : ['编排课程', 'Workshop'])}
      </Link>
    );
  const initialFilters = Object.fromEntries(
    [...params].filter(([k]) => ['status', 'q', 'from', 'to'].includes(k)),
  );
  let panel;
  if (path === '/settings/social') panel = <SocialDesk />;
  else if (path === '/settings/customer-services')
    panel = (
      <Tabs
        items={[
          {
            key: 'services',
            label: pick(['客服设置', 'Service settings']),
            children: <ResourceTable resource={resources[path]} />,
          },
          {
            key: 'events',
            label: pick(['咨询来源', 'Conversation context']),
            children: (
              <>
                <Alert
                  type="info"
                  showIcon
                  message={pick([
                    '显示近 30 天的场景和对象编号。无欢迎语资格时只保留来源；投递待核对不会自动重发。',
                    'Shows 30 days of context. When a welcome message is unavailable, only context is recorded; uncertain delivery is not resent.',
                  ])}
                />
                <ResourceTable
                  resource={{
                    list: 'customer-service-events',
                    columns: [
                      'createdAt',
                      'serviceId',
                      'kfId',
                      'customerId',
                      'scene',
                      'targetId',
                      'status',
                      'errorCode',
                    ],
                  }}
                />
              </>
            ),
          },
        ]}
      />
    );
  else if (path === '/settings/notification-templates')
    panel = (
      <Tabs
        items={[
          {
            key: 'templates',
            label: pick(['通知模板', 'Templates']),
            children: (
              <>
                <Alert
                  type="info"
                  showIcon
                  message={pick([
                    '服务号选 WECHAT_SUBSCRIBE：正文填 JSON，如 {"thing1":"有新的学习提醒","date2":"{{date}}"}；只发送静态文案和日期。用户须主动订阅，每次授权最多发一条；测试也遵守此规则。',
                    'WECHAT_SUBSCRIBE uses JSON static fields, e.g. {"thing1":"Learning update","date2":"{{date}}"}. A native user subscription is required for each message, including tests.',
                  ])}
                />
                <ResourceTable resource={resources[path]} />
              </>
            ),
          },
          {
            key: 'delivery',
            label: pick(['服务号投递', 'WeChat sends']),
            children: (
              <>
                <Alert
                  type="info"
                  showIcon
                  message={pick([
                    'ACCEPTED 仅表示接口受理；UNCERTAIN 须人工核对，不自动重发。原生回执没有可核实的本地记录关联，单独展示，不推断用户已收到。',
                    'ACCEPTED is API acceptance only. Uncertain sends are not retried. Native receipts are shown separately; delivery is not inferred.',
                  ])}
                />
                <ResourceTable
                  resource={{
                    list: 'wechat-notices',
                    columns: [
                      'createdAt',
                      'userId',
                      'notificationId',
                      'templateId',
                      'status',
                      'errorCode',
                    ],
                  }}
                />
              </>
            ),
          },
          {
            key: 'receipts',
            label: pick(['原生回执', 'Native receipts']),
            children: (
              <ResourceTable
                resource={{
                  list: 'wechat-notices/receipts',
                  columns: ['createdAt', 'templateId', 'vendorMessageId', 'result'],
                }}
              />
            ),
          },
        ]}
      />
    );
  else if (path === '/settings/site') panel = <SettingsDesk />;
  else if (path === '/settings/currencies') panel = <FxDesk />;
  else if (path === '/revenue')
    panel = (
      <Tabs
        items={[
          { key: 'revenue', label: pick(['营收统计', 'Revenue']), children: <RevenueDesk /> },
          {
            key: 'reconciliation',
            label: pick(['支付对账', 'Payment reconciliation']),
            children: <Reconciliation />,
          },
          {
            key: 'sources',
            label: pick(['来源与转化', 'Acquisition sources']),
            children: <SourcesReport />,
          },
        ]}
      />
    );
  else if (path === '/settings/translations') panel = <TranslationDesk />;
  else {
    const resource = resources[path];
    const detail = (row: Row) => {
      const id = recordKey(row);
      switch (path) {
        case '/orders':
          return <PaymentRecords id={id} type="orders" status={String(row.status)} order={row} />;
        case '/shop/products':
          return (
            <Tabs
              items={[
                {
                  key: 'sku',
                  label: 'SKU',
                  children: <ResourceTable resource={skuResource} keys={{ productId: id }} />,
                },
                {
                  key: 'inventory',
                  label: pick(['库存流水', 'Stock history']),
                  children: (
                    <ResourceTable
                      resource={{
                        list: 'inventory-logs',
                        columns: ['skuId', 'delta', 'stockAfter', 'reason', 'remark', 'createdAt'],
                      }}
                      initialFilters={{ productId: id }}
                    />
                  ),
                },
                {
                  key: 'preview',
                  label: pick(['预览', 'Preview']),
                  children: <Preview type="product" row={row} />,
                },
              ]}
            />
          );
        case '/learning/courses':
          return (
            <Tabs
              items={[
                {
                  key: 'lessons',
                  label: pick(['课时与视频', 'Lessons and videos']),
                  children: (
                    <ResourceTable
                      resource={lessonResource}
                      initialFilters={{ courseId: id }}
                      rowAction={(lesson) => workshop(id, String(lesson.id))}
                      rowChildren={(lesson) => (
                        <VideoPanel work={lesson} base="lessons" permission="course:write" />
                      )}
                    />
                  ),
                },
              ]}
            />
          );
        case '/review/votes':
          return (
            <Tabs
              defaultActiveKey={params.get('moderation') === 'FLAGGED' ? 'records' : 'items'}
              items={[
                {
                  key: 'items',
                  label: pick(['候选队伍与作品', 'Candidates']),
                  children: (
                    <ResourceTable
                      resource={voteItems}
                      keys={{ id }}
                      extra={<ImportTeams campaign={row} />}
                    />
                  ),
                },
                {
                  key: 'records',
                  label: pick(['投票复核', 'Vote review']),
                  children: (
                    <ResourceTable
                      resource={voteRecords}
                      keys={{ id }}
                      initialFilters={
                        params.get('moderation') === 'FLAGGED' ? { status: 'FLAGGED' } : undefined
                      }
                    />
                  ),
                },
                {
                  key: 'stats',
                  label: pick(['投票统计', 'Vote statistics']),
                  children: <Snapshot route="vote-campaigns/{id}/stats" keys={{ id }} />,
                },
              ]}
            />
          );
        case '/review/works':
          return (
            <>
              <VideoPanel work={row} />
              <Preview type="work" row={row} />
            </>
          );
        case '/review/teams':
          return <Preview type="team" row={row} />;
        case '/about/experts':
          return <Preview type="expert" row={row} />;
        case '/about/bases':
          return <Preview type="base" row={row} />;
        case '/settings/files':
          return typeof row.url === 'string' ? (
            <a href={row.url} target="_blank" rel="noreferrer">
              {pick(['打开公开素材', 'Open public asset'])}
            </a>
          ) : null;
        default:
          return null;
      }
    };
    panel = (
      <ResourceTable
        key={path}
        resource={resource}
        initialFilters={initialFilters}
        rowChildren={detail}
        rowAction={path === '/learning/courses' ? (row) => workshop(String(row.id)) : undefined}
        extra={path === '/settings/files' ? <FilePicker /> : undefined}
      />
    );
  }
  if (path === '/members/users')
    panel = (
      <Tabs
        items={[
          { key: 'users', label: pick(['注册用户', 'Users']), children: panel },
          {
            key: 'stats',
            label: pick(['注册统计', 'Registration statistics']),
            children: <Snapshot route="stats/users" />,
          },
        ]}
      />
    );
  return (
    <PageContainer className="event-desk" title={pick(node.name)}>
      {panel}
    </PageContainer>
  );
}
