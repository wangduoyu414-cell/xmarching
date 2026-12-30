import { useExitGuard } from '../content/useExitGuard';
import { EditorialActions } from '../content/EditorialActions';
import { focusEditorialError } from '../content/editorial-errors';
import { EditorVersionNotice } from '../content/EditorVersionNotice';
import { useEditorSnapshot } from '../content/useEditorSnapshot';
import { navigationOwner } from '../navigation-memory';
import { TranslationReadiness } from '../content/TranslationReadiness';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Col,
  ConfigProvider,
  Empty,
  Form,
  Input,
  List,
  Modal,
  Result,
  Row,
  Skeleton,
  Space,
  Switch,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams, useSearchParams } from 'react-router';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { webUrl } from '../config';
import {
  cleanText,
  openPreview,
  pickText,
  sameText,
  useContentLocales,
  type ContentPage,
  type LText,
  type TranslationStatus,
} from '../content/content';
import { LocaleTabs } from '../content/LocaleTabs';
import { RichTextEditor } from '../content/LazyRichTextEditor';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { formatDateTime } from '../utils';
import { hasUnpublishedChanges, PAGE_PATHS } from './PagesPage';
import { dailyAboutTab, pageReturnPath } from './dailyContent';

interface FormValues {
  title: LText;
  content: LText;
  requiresConsent: boolean;
}

interface PublishValues {
  changeNote?: string;
  requireReconsent: boolean;
}

/**
 * 编辑单页或协议。保存只改草稿；发布后生成新版本，官网才显示新内容（04 文档 §6）。
 * 需要用户同意的协议发布时可以要求重新同意，已同意旧版本的用户会被要求再次确认。
 */
export function PageEditPage() {
  const { key = '' } = useParams();
  const { me } = useAuth();
  return <PageEditPageWorkspace key={navigationOwner(me) + ':' + (key ?? 'new')} />;
}
function PageEditPageWorkspace() {
  const { key = '' } = useParams();
  const { t, pick } = useI18n();
  const { can, me } = useAuth();
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const returnPath = pageReturnPath(key, search.get('from'), can);
  const fromDaily = returnPath === dailyAboutTab;
  const back = () => void navigate(returnPath, { replace: fromDaily });
  const queryClient = useQueryClient();
  const handleError = useApiErrorHandler();
  const { locales, defaultLocale, loading: localesLoading } = useContentLocales();
  const [form] = Form.useForm<FormValues>();
  const [publishForm] = Form.useForm<PublishValues>();
  const [activeLocale, setActiveLocale] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishSnapshot, setPublishSnapshot] = useState<ContentPage | null>(null);
  const [busy, showBusy] = useState(false);
  const saving = useRef(false);
  const setBusy = (value: boolean) => {
    saving.current = value;
    showBusy(value);
  };
  const [uploading, setUploading] = useState(false);
  const locked = busy || uploading;
  const dirtyRef = useRef(false);
  const [dirty, setDirtyState] = useState(false);
  const setDirty = useCallback((value: boolean) => {
    dirtyRef.current = value;
    setDirtyState(value);
  }, []);
  const canWrite = can('page:write') || (key === 'ABOUT_INTRO' && can('page:ABOUT_INTRO:write'));
  const canPublish =
    can('page:publish') || (key === 'ABOUT_INTRO' && can('page:ABOUT_INTRO:publish'));
  const locale = activeLocale ?? defaultLocale;
  const owner = navigationOwner(me);
  const editorScope = owner + ':' + (key ?? 'new');

  const pageQuery = useQuery({
    queryKey: ['content-page', key, owner],
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/pages/{key}', { params: { path: { key } } })),
  });
  const [page, acceptSnapshot] = useEditorSnapshot(editorScope, pageQuery.data, dirty || locked);
  const versions = useQuery({
    queryKey: ['content-page', key, 'versions'],
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/pages/{key}/versions', { params: { path: { key } } })),
  });

  const loaded = useRef<string | null>(null);
  useEffect(() => {
    if (!page) return;
    const marker = `${page.key}:${page.version}`;
    if (loaded.current === marker) return;
    if (loaded.current) form.resetFields();
    loaded.current = marker;
    form.setFieldsValue({
      title: page.title,
      content: page.content,
      requiresConsent: page.requiresConsent,
    });
    setDirty(false);
  }, [page, form, setDirty]);

  useExitGuard(dirty, locked);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      (dirtyRef.current || uploading || saving.current) &&
      currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (locked) {
      message.info(pick(['操作进行中，请稍后再离开。', 'Wait for this operation to finish.']));
      blocker.reset();
      return;
    }
    const confirm = modal.confirm({
      title: t('content.leaveTitle'),
      content: t('content.leaveConfirm'),
      okText: t('content.leave'),
      onOk: () => blocker.proceed(),
      onCancel: () => blocker.reset(),
    });
    return () => confirm.destroy();
  }, [blocker, locked, message, modal, pick, t]);
  useEffect(() => {
    if (!dirty && !locked) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, locked]);

  const currentDraft = Form.useWatch([], form) as unknown as Record<string, unknown> | undefined;
  const requiresConsent = Form.useWatch('requiresConsent', form);

  const reloadLatest = async () => {
    const { data } = await pageQuery.refetch({ throwOnError: true });
    if (!data) return;
    acceptSnapshot(data);
    form.resetFields();
    form.setFieldsValue({
      title: data.title,
      content: data.content,
      requiresConsent: data.requiresConsent,
    });
    setPublishing(false);
    setDirty(false);
  };

  const showError = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') {
      modal.warning({
        title: t('content.conflictTitle'),
        content: t('content.conflict'),
        okText: t('content.reload'),
        onOk: reloadLatest,
      });
      return;
    }
    if (!focusEditorialError(form, error, locales, setActiveLocale)) handleError(error);
  };

  const save = async (): Promise<ContentPage | null> => {
    if (!page || !canWrite || locked) return null;
    try {
      await form.validateFields();
    } catch (failure) {
      focusEditorialError(form, failure, locales, setActiveLocale);
      message.error(t('content.fixErrors'));
      return null;
    }
    const values = form.getFieldsValue(true) as FormValues;
    setBusy(true);
    try {
      const saved = await call(() =>
        client.PATCH('/api/admin/v1/pages/{key}', {
          params: { path: { key } },
          body: {
            version: page.version,
            title: cleanText(values.title, locales),
            content: cleanText(values.content, locales),
            ...(can('page:write') ? { requiresConsent: values.requiresConsent } : {}),
          },
        }),
      );
      queryClient.setQueryData(['content-page', key, owner], saved);
      acceptSnapshot(saved);
      setDirty(false);
      message.success(t('pages.draftSaved'));
      return saved;
    } catch (error) {
      showError(error);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saved = async () => (locked ? null : dirty ? save() : page);
  const saveDraft = async () => {
    if (await save()) {
      if (fromDaily) back();
    }
  };

  const preview = async () => {
    if (await saved()) openPreview('page', key, locale).catch(handleError);
  };

  const startPublish = async () => {
    const current = await saved();
    if (!current) return;
    setPublishSnapshot(current);
    publishForm.resetFields();
    setPublishing(true);
  };

  const publish = async (values: PublishValues) => {
    setBusy(true);
    try {
      await call(() =>
        client.POST('/api/admin/v1/pages/{key}/publish', {
          params: { path: { key } },
          body: {
            expectedVersion: publishSnapshot!.version,
            changeNote: values.changeNote?.trim() || undefined,
            requireReconsent: can('page:publish') && !!values.requireReconsent,
          },
        }),
      );
      setPublishing(false);
      message.success(t('pages.publishedDone'));
      await Promise.all([pageQuery.refetch(), versions.refetch()]);
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  };

  if (pageQuery.isError && !page)
    return (
      <Result
        status="404"
        title={t('pages.notFound')}
        extra={
          <Button onClick={back}>
            {fromDaily ? pick(['返回日常编辑', 'Back to daily editing']) : t('pages.backToList')}
          </Button>
        }
      />
    );
  if (localesLoading || !page) return <Skeleton active style={{ padding: 24 }} />;

  const sitePath = PAGE_PATHS[page.key];
  const latest = versions.data?.reduce<(typeof versions.data)[number] | undefined>(
    (found, item) => (!found || item.versionNo > found.versionNo ? item : found),
    undefined,
  );
  // 草稿和官网当前版本不一样：有发布记录时按内容比较，否则按时间粗略判断
  const changed = latest
    ? !sameText(latest.title, page.title) || !sameText(latest.content, page.content)
    : hasUnpublishedChanges(page);

  return (
    <PageContainer
      title={pickText(page.title, defaultLocale)}
      subTitle={<code>{page.key}</code>}
      onBack={back}
      backIcon={<ArrowLeftOutlined />}
    >
      {!locked && dirty && page && pageQuery.data && pageQuery.data.version > page.version && (
        <EditorVersionNotice reload={reloadLatest} />
      )}
      <Row gutter={24}>
        <Col xs={24} xl={17}>
          <Form<FormValues>
            form={form}
            layout="vertical"
            disabled={!canWrite || busy}
            onValuesChange={() => setDirty(true)}
          >
            <Card>
              <LocaleTabs
                locales={locales}
                value={locale}
                onChange={locked ? () => {} : setActiveLocale}
                status={page.translationStatus as Record<string, TranslationStatus>}
              />
              {locales.map((item) => (
                <div key={item.code} hidden={item.code !== locale}>
                  <Form.Item
                    name={['title', item.code]}
                    label={t('pages.titleField')}
                    rules={
                      item.isDefault
                        ? [{ required: true, whitespace: true, message: t('common.required') }]
                        : []
                    }
                  >
                    <Input maxLength={100} showCount />
                  </Form.Item>
                  <Form.Item
                    name={['content', item.code]}
                    label={t('pages.content')}
                    rules={
                      item.isDefault ? [{ required: true, message: t('common.required') }] : []
                    }
                  >
                    {item.code === locale ? (
                      <RichTextEditor
                        onBusy={setUploading}
                        disabled={!canWrite || busy}
                        minHeight={480}
                      />
                    ) : (
                      <Input.TextArea />
                    )}
                  </Form.Item>
                </div>
              ))}
            </Card>
            <Card size="small" style={{ marginTop: 16 }}>
              <Form.Item
                name="requiresConsent"
                label={t('pages.requiresConsent')}
                valuePropName="checked"
                extra={t('pages.requiresConsentHint')}
                style={{ marginBottom: 0 }}
              >
                <Switch disabled={!can('page:write') || busy} />
              </Form.Item>
            </Card>
          </Form>
        </Col>
        <Col xs={24} xl={7}>
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Card title={t('content.publishCard')} size="small">
              <Space direction="vertical" style={{ width: '100%' }}>
                <Typography.Text>
                  {page.currentVersion > 0
                    ? t('pages.currentVersionAt', {
                        no: page.currentVersion,
                        time: formatDateTime(page.publishedAt),
                      })
                    : t('pages.neverPublished')}
                </Typography.Text>
                {page.currentVersion > 0 && (dirty || changed) && (
                  <Alert type="warning" showIcon message={t('pages.unpublishedHint')} />
                )}
                {canWrite && (
                  <Button block disabled={locked} loading={busy} onClick={() => void saveDraft()}>
                    {fromDaily
                      ? pick(['保存草稿并返回', 'Save draft and return'])
                      : t('pages.saveDraft')}
                  </Button>
                )}
                {fromDaily && (
                  <Button block disabled={locked} onClick={back}>
                    {dirty ? t('common.cancel') : pick(['返回日常编辑', 'Back to daily editing'])}
                  </Button>
                )}
                <Button block disabled={locked} onClick={() => void preview()}>
                  {t('common.preview')}
                </Button>
                <EditorialActions
                  kind="page"
                  id={key}
                  version={page.version}
                  disabled={dirty || locked}
                  onChanged={() => Promise.all([reloadLatest(), versions.refetch()])}
                />
                {canPublish && (
                  <Button
                    type="primary"
                    block
                    disabled={locked}
                    onClick={() => void startPublish()}
                  >
                    {t('pages.publish')}
                  </Button>
                )}
                {sitePath && page.currentVersion > 0 && (
                  <Button block href={webUrl(locale, sitePath)} target="_blank">
                    {t('pages.viewOnSite')}
                  </Button>
                )}
                <Typography.Text className="admin-meta">
                  {t('content.lastUpdated', {
                    time: formatDateTime(page.updatedAt),
                    name: page.updatedByName ?? '—',
                  })}
                </Typography.Text>
              </Space>
            </Card>
            <TranslationReadiness
              kind="PAGE"
              record={page}
              language={locale}
              draft={currentDraft}
              dirty={dirty}
              onSelectLanguage={locked ? undefined : setActiveLocale}
              onRefresh={pageQuery.refetch}
            />
            <Card title={t('pages.history')} size="small">
              {versions.data?.length ? (
                <List
                  size="small"
                  dataSource={[...versions.data].sort((a, b) => b.versionNo - a.versionNo)}
                  renderItem={(item) => (
                    <List.Item>
                      <Space direction="vertical" size={2} style={{ width: '100%' }}>
                        <Space size={6} wrap>
                          <strong>{t('pages.versionNo', { no: item.versionNo })}</strong>
                          {item.requireReconsent && (
                            <Tag color="purple">{t('pages.reconsentTag')}</Tag>
                          )}
                          <Typography.Text className="admin-meta">
                            {formatDateTime(item.publishedAt)}
                          </Typography.Text>
                        </Space>
                        {item.changeNote && (
                          <Typography.Text type="secondary">{item.changeNote}</Typography.Text>
                        )}
                      </Space>
                    </List.Item>
                  )}
                />
              ) : (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('pages.noHistory')} />
              )}
            </Card>
          </Space>
        </Col>
      </Row>
      <ConfigProvider componentDisabled={false}>
        <Modal
          title={t('pages.publishTitle', { no: page.currentVersion + 1 })}
          open={publishing}
          confirmLoading={busy}
          okText={t('pages.publish')}
          onCancel={() => setPublishing(false)}
          onOk={() => publishForm.submit()}
          destroyOnHidden
        >
          <Form<PublishValues>
            form={publishForm}
            layout="vertical"
            initialValues={{ requireReconsent: false }}
            onFinish={(values) => void publish(values)}
          >
            <Typography.Paragraph type="secondary">{t('pages.publishHint')}</Typography.Paragraph>
            <TranslationReadiness kind="PAGE" record={publishSnapshot ?? page} publication />
            <Form.Item name="changeNote" label={t('pages.changeNote')}>
              <Input.TextArea autoSize={{ minRows: 2 }} maxLength={200} showCount />
            </Form.Item>
            {requiresConsent && can('page:publish') && (
              <Form.Item
                name="requireReconsent"
                valuePropName="checked"
                extra={t('pages.requireReconsentHint')}
              >
                <Checkbox>{t('pages.requireReconsent')}</Checkbox>
              </Form.Item>
            )}
          </Form>
        </Modal>
      </ConfigProvider>
    </PageContainer>
  );
}
