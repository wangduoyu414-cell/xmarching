import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Form, Modal, Space, Tag, Typography } from 'antd';
import { ApiError, type Schemas } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { webUrl } from '../config';
import { openPreview, pickText, useContentLocales } from '../content/content';
import { ImageUpload, PlacementPreview } from '../content/ImageUpload';
import { TranslationReadiness } from '../content/TranslationReadiness';
import { useDialogGuard, type ReportDialogStatus } from '../content/useDialogLeave';
import { revisionTranslationRecord, translationFields } from '../content/translation-readiness';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { eventDraftAccess, eventDraftFields, type Draft, type EventCopy } from './eventDraft';
import { eventTime, LanguageSelect, TextField } from './EventFields';

type Event = Schemas['AdminEventDto'];
type Snapshot = { draft: Draft; live: Event };
const route = '/api/admin/v1/events/{id}/editorial-draft';

export function EventDraftTag() {
  const { pick } = useI18n();
  return <Tag color="orange">{pick(['图文待审', 'Revision pending'])}</Tag>;
}

interface DialogProps {
  id: string;
  close: () => void;
  reportStatus: ReportDialogStatus;
}

export function EventDraftDialog({ id, close, reportStatus }: DialogProps) {
  const { pick } = useI18n();
  const cache = useQueryClient();
  const queryKey = ['event-editorial-draft', id];
  const params = { path: { id } };
  const q = useQuery({
    queryKey,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async (): Promise<Snapshot> => {
      const [draft, live] = await Promise.all([
        call(() => client.GET(route, { params })),
        call(() => client.GET('/api/admin/v1/events/{id}', { params })),
      ]);
      return { draft, live };
    },
  });
  const { locales, loading } = useContentLocales();
  const ready = locales.some((locale) => locale.isDefault);
  const reload = async () => {
    await Promise.all([q.refetch(), cache.invalidateQueries({ queryKey: ['content-locales'] })]);
  };
  if (!q.data || !ready)
    return (
      <Modal open title={pick(['赛事图文改稿', 'Event revision'])} onCancel={close} footer={null}>
        {loading || q.isFetching ? (
          pick(['正在读取…', 'Loading…'])
        ) : (
          <Alert
            type="error"
            message={q.error?.message ?? pick(['语言清单不可用', 'Languages unavailable'])}
            action={<Button onClick={reload}>{pick(['重试', 'Retry'])}</Button>}
          />
        )}
      </Modal>
    );
  return (
    <Editor
      key={q.dataUpdatedAt}
      {...q.data}
      loading={q.isFetching}
      loadError={q.error?.message}
      reportStatus={reportStatus}
      close={close}
      reload={reload}
      saved={(draft) => cache.setQueryData(queryKey, { live: q.data.live, draft })}
    />
  );
}

function Editor({
  draft,
  live,
  close,
  reportStatus,
  reload,
  saved,
  loading,
  loadError,
}: Snapshot & {
  close: () => void;
  reportStatus: ReportDialogStatus;
  reload: () => Promise<void>;
  saved: (draft: Draft) => void;
  loading: boolean;
  loadError?: string;
}) {
  const { pick } = useI18n(),
    { can } = useAuth();
  const { message, modal } = App.useApp(),
    errors = useApiErrorHandler();
  const cache = useQueryClient();
  const { locales, defaultLocale } = useContentLocales();
  const [form] = Form.useForm<EventCopy>();
  const [language, setLanguage] = useState(defaultLocale);
  const [dirty, setDirty] = useState(false);
  const [reviewing, setReviewing] = useState(draft.hasDraft);
  const [pending, setPending] = useState<'save' | 'apply' | 'discard' | 'preview'>();
  const [uploading, setUploading] = useState(false);
  const [versionConflict, setVersionConflict] = useState(false);
  const busy = !!pending || uploading || loading;
  const leave = useDialogGuard(reportStatus, dirty, busy);
  const conflict = versionConflict || live.version !== draft.eventVersion || !!loadError;
  const access = eventDraftAccess(can, draft, live, locales, { dirty, reviewing, conflict, busy });
  const edit = access.editable && !access.stale && !reviewing;
  const params = { path: { id: live.id } };
  const projected = revisionTranslationRecord(live, draft.fields, translationFields.EVENT, locales);
  const refreshLists = () => {
    void cache.invalidateQueries({ queryKey: ['events'] });
    void cache.invalidateQueries({ queryKey: ['daily-content', 'event'] });
  };
  const update = async (action: 'save' | 'apply' | 'discard' | 'preview') => {
    if (!access[action]) return;
    setPending(action);
    try {
      if (action === 'preview') {
        await openPreview('event', live.id, language, {
          eventVersion: draft.eventVersion,
          draftVersion: draft.draftVersion,
        });
        return;
      }
      if (action === 'save') {
        const fields = eventDraftFields(draft.fields, form.getFieldsValue(true), locales);
        const body = { ...access.versions, fields };
        saved(await call(() => client.PUT(route, { params, body })));
        message.success(
          pick(['改稿已保存，官网内容未变', 'Revision saved. Live content is unchanged.']),
        );
      } else {
        const options = { params, body: access.versions };
        if (action === 'apply') {
          await call(() => client.POST('/api/admin/v1/events/{id}/editorial-draft/apply', options));
          message.success(pick(['赛事图文已发布', 'Event revision published']));
        } else {
          await call(() =>
            client.POST('/api/admin/v1/events/{id}/editorial-draft/discard', options),
          );
          message.success(
            pick([
              '改稿已退回并清除，官网内容未变',
              'Revision discarded. Live content is unchanged.',
            ]),
          );
        }
        close();
      }
      refreshLists();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') {
        setVersionConflict(true);
        refreshLists();
      }
      errors(error);
    } finally {
      setPending(undefined);
    }
  };
  const confirm = (action: 'apply' | 'discard') =>
    modal.confirm({
      title:
        action === 'apply'
          ? pick(['发布已核对的全部语言图文？', 'Publish reviewed content in all languages?'])
          : pick(['退稿并清除已保存改稿？', 'Reject and delete the saved revision?']),
      content:
        action === 'apply'
          ? pick([
              '仅替换名称、摘要、封面和介绍。赛程、报名及归档状态保持不变。',
              'Only the name, summary, cover and description change. Schedule, registration and archive status stay unchanged.',
            ])
          : pick([
              '请先复制需要保留的内容。退稿后将从当前官网版本重新编辑。',
              'Copy anything you want to keep first. Editing will restart from the live version.',
            ]),
      okButtonProps: { danger: action === 'discard' },
      onOk: () => update(action),
    });
  const cover = draft.cover ? (
    <PlacementPreview placement="event" value={draft.cover} />
  ) : (
    <span>{pick(['无封面', 'No cover'])}</span>
  );
  const codes = new Set([
    ...locales.map((locale) => locale.code),
    ...Object.keys(draft.fields.name),
    ...Object.keys(draft.fields.summary),
    ...Object.keys(draft.fields.description),
  ]);
  return (
    <Modal
      open
      width={960}
      title={pick(['赛事图文改稿', 'Event revision']) + ' · ' + pickText(live.name, defaultLocale)}
      onCancel={() => leave(close)}
      footer={
        <Space wrap>
          <Button disabled={busy} onClick={() => leave(close)}>
            {pick(['关闭', 'Close'])}
          </Button>
          <Button disabled={busy} onClick={() => leave(reload, 'reload')}>
            {pick(['重新读取', 'Reload'])}
          </Button>
          {edit && (
            <Button
              type="primary"
              loading={pending === 'save'}
              disabled={!access.save}
              onClick={() => form.submit()}
            >
              {pick(['保存改稿', 'Save revision'])}
            </Button>
          )}
          {edit && draft.hasDraft && (
            <Button disabled={busy || dirty || conflict} onClick={() => setReviewing(true)}>
              {pick(['审核已保存改稿', 'Review saved revision'])}
            </Button>
          )}
          {reviewing && access.editable && !access.stale && (
            <Button disabled={busy || conflict} onClick={() => setReviewing(false)}>
              {pick(['继续编辑', 'Continue editing'])}
            </Button>
          )}
          {reviewing && can('event:publish') && (
            <>
              <Button
                danger
                disabled={!access.discard}
                loading={pending === 'discard'}
                onClick={() => confirm('discard')}
              >
                {pick(['退稿', 'Reject revision'])}
              </Button>
              <Button
                type="primary"
                disabled={!access.apply}
                loading={pending === 'apply'}
                onClick={() => confirm('apply')}
              >
                {pick(['确认发布此改稿', 'Publish reviewed revision'])}
              </Button>
            </>
          )}
        </Space>
      }
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Space wrap>
          {draft.hasDraft && <EventDraftTag />}
          {live.status === 'ARCHIVED' && <Tag>{pick(['已归档', 'Archived'])}</Tag>}
          {pick(['线上版本', 'Live version'])} {live.version}
          {draft.hasDraft && (
            <span>
              {pick(['改稿版本', 'Revision'])} {draft.draftVersion}
            </span>
          )}
          <span>
            {eventTime(live.startAt, live.timezone).slice(0, 16).replace('T', ' ')} ·{' '}
            {live.timezone}
          </span>
        </Space>
        <Alert
          type={conflict || access.stale ? 'warning' : 'info'}
          showIcon
          message={
            conflict
              ? pick([
                  '版本核对失败。请先复制需要保留的修改，再重新读取。',
                  'Version check failed. Copy any unsaved edits before reloading.',
                ])
              : access.stale
                ? pick([
                    `改稿基于旧版本 ${draft.baseVersion}，不能发布。请先复制需要保留的内容，由发布人员退稿后重新编辑。`,
                    `This revision is based on an older version (${draft.baseVersion}). Copy any edits you need before a publisher discards it.`,
                  ])
                : edit
                  ? pick([
                      '保存改稿不会更新官网。保存后请核对所有语言的图文，由发布人员确认上线。',
                      'Saving leaves the live event unchanged. Review all languages before a publisher confirms publication.',
                    ])
                  : draft.hasDraft
                    ? pick([
                        '正在审核已保存的图文。请核对各语言中的日期、地点与官网版本。',
                        'Review the saved revision. Check dates and locations against the live event in each language.',
                      ])
                    : pick(['暂无待审改稿。', 'No pending revision.'])
          }
          description={
            (conflict || access.stale) && (
              <Space direction="vertical">
                {loadError}
                <Typography.Text
                  copyable={{
                    text: () =>
                      JSON.stringify(
                        edit && dirty
                          ? eventDraftFields(draft.fields, form.getFieldsValue(true), locales)
                          : draft.fields,
                        null,
                        2,
                      ),
                  }}
                >
                  {pick(['复制所有语言图文（含 HTML）', 'Copy all languages including HTML'])}
                </Typography.Text>
              </Space>
            )
          }
        />
        <Space wrap>
          <LanguageSelect value={language} onChange={setLanguage} disabled={busy} />
          <Button
            href={webUrl(language, '/events/' + encodeURIComponent(live.slug))}
            target="_blank"
            rel="noreferrer"
          >
            {pick(['查看官网原文', 'View live event'])}
          </Button>
          {draft.hasDraft && (
            <>
              <Button
                disabled={!access.preview}
                loading={pending === 'preview'}
                onClick={() => void update('preview')}
              >
                {pick(['官网预览此改稿', 'Preview this revision on site'])}
              </Button>
              <Typography.Text type="secondary">
                {pick([
                  '预览链接 30 分钟内有效。赛事或改稿更新后，请重新读取并预览。',
                  'Preview links expire after 30 minutes or when the event or revision changes. Reload to preview again.',
                ])}
              </Typography.Text>
            </>
          )}
        </Space>
        {edit ? (
          <Form
            form={form}
            layout="vertical"
            disabled={busy || conflict}
            initialValues={{ ...draft.fields, cover: draft.cover ?? undefined }}
            onValuesChange={() => setDirty(true)}
            onFinish={() => void update('save')}
            onFinishFailed={() => setLanguage(defaultLocale)}
          >
            <TextField
              path={['name']}
              language={language}
              label={pick(['赛事名称', 'Event name'])}
              required
            />
            <TextField
              path={['summary']}
              language={language}
              label={pick(['摘要', 'Summary'])}
              kind="long"
            />
            {can('file:content') || can('file:write') ? (
              <Form.Item name="cover" label={pick(['封面', 'Cover'])}>
                <ImageUpload
                  placement="event"
                  savedId={draft.cover?.id ?? null}
                  onBusy={setUploading}
                />
              </Form.Item>
            ) : (
              cover
            )}
            <TextField
              path={['description']}
              language={language}
              label={pick(['赛事介绍与章程', 'Description and rules'])}
              kind="rich"
              readOnly={busy || conflict}
              onBusy={setUploading}
            />
          </Form>
        ) : (
          <>
            {cover}
            {[...codes].map((code) => (
              <section key={code} lang={code}>
                <Typography.Title level={4}>
                  {locales.find((l) => l.code === code)?.name ?? code} ·{' '}
                  {draft.fields.name[code] || '—'}
                </Typography.Title>
                <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>
                  {draft.fields.summary[code] || '—'}
                </Typography.Paragraph>
                {draft.fields.description[code] && (
                  <iframe
                    title={code + ' ' + pick(['赛事介绍', 'Event description'])}
                    sandbox=""
                    srcDoc={draft.fields.description[code]}
                    style={{ width: '100%', height: 300, border: '1px solid #ddd' }}
                  />
                )}
              </section>
            ))}
          </>
        )}
        {!conflict && !access.stale && (
          <TranslationReadiness
            kind="EVENT"
            record={projected}
            dirty={dirty}
            language={language}
            publication={reviewing}
            onSelectLanguage={busy ? undefined : setLanguage}
          />
        )}
      </Space>
    </Modal>
  );
}
