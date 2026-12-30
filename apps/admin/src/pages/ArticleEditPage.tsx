import { useExitGuard } from '../content/useExitGuard';
import { ArticleDraftDialog } from '../content/ArticleDraftDialog';
import type { DialogStatus } from '../content/useDialogLeave';
import { articleAccess, withdrawalRevisionHint } from '../content/articleAccess';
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
  Col,
  Collapse,
  ConfigProvider,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Result,
  Row,
  Select,
  Skeleton,
  Space,
  Switch,
  Checkbox,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams, useSearchParams } from 'react-router';
import { call, client, MAX_PAGE_SIZE } from '../api';
import { useAuth } from '../auth';
import {
  cleanText,
  openPreview,
  pickText,
  useContentLocales,
  type Article,
  type LText,
  type TranslationStatus,
} from '../content/content';
import { ImageUpload, type ImageValue } from '../content/ImageUpload';
import { LocaleTabs } from '../content/LocaleTabs';
import { RichTextEditor } from '../content/LazyRichTextEditor';
import { StatusTag } from '../content/StatusTag';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { formatDateTime } from '../utils';
import { useArticleCategories } from '../content/articleCategories';
import { articleReturnPath } from '../content/articleNavigation';

interface FormValues {
  title: LText;
  summary: LText;
  content: LText;
  seoTitle: LText;
  seoDescription: LText;
  slug: string;
  categoryCode?: string;
  seasonId?: string | null;
  cover: ImageValue | null;
  author?: string;
  tags: string[];
  pinned: boolean;
  hasActivity: boolean;
  activityTime?: [Dayjs, Dayjs];
  activityTimezone?: string;
  activityLocation: LText;
  /** 费用，单位元（后端存分） */
  activityPrice?: number | null;
  activityQuota?: number | null;
  activityOnline: boolean;
  activityClosesAt?: Dayjs | null;
  activityCollect: boolean;
  activityMaxPer: number;
}

const TIMEZONES = [
  'Asia/Shanghai',
  'Asia/Hong_Kong',
  'Asia/Taipei',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Asia/Singapore',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
];

/** 新文章的网址别名默认用日期加随机串，编辑可以改成有意义的英文 */
function defaultSlug(): string {
  return `${dayjs().format('YYYYMMDD')}-${Math.random().toString(36).slice(2, 6)}`;
}

function toForm(article: Article): FormValues {
  const activity = article.activity;
  return {
    title: article.title,
    summary: article.summary,
    content: article.content,
    seoTitle: article.seo.title,
    seoDescription: article.seo.description,
    slug: article.slug,
    categoryCode: article.categoryCode,
    seasonId: article.seasonId,
    cover: article.coverFileId
      ? { id: article.coverFileId.id, url: article.coverFileId.url }
      : null,
    author: article.author ?? '',
    tags: article.tags,
    pinned: article.pinned,
    hasActivity: !!activity,
    activityTime:
      activity?.startAt && activity.endAt
        ? [dayjs(activity.startAt), dayjs(activity.endAt)]
        : undefined,
    activityTimezone: activity?.timezone ?? 'Asia/Shanghai',
    activityLocation: activity?.location ?? {},
    activityPrice: activity?.priceBase != null ? activity.priceBase / 100 : null,
    activityQuota: activity?.quota ?? null,
    activityOnline: activity?.registrationMode === 'ONLINE',
    activityClosesAt: activity?.registrationClosesAt ? dayjs(activity.registrationClosesAt) : null,
    activityCollect: activity?.collectParticipants ?? false,
    activityMaxPer: activity?.maxPerEnrollment ?? 10,
  };
}

const EMPTY: FormValues = {
  title: {},
  summary: {},
  content: {},
  seoTitle: {},
  seoDescription: {},
  slug: '',
  cover: null,
  tags: [],
  pinned: false,
  hasActivity: false,
  activityOnline: false,
  activityCollect: false,
  activityMaxPer: 10,
  activityTimezone: 'Asia/Shanghai',
  activityLocation: {},
};

/** 新建或编辑文章：各语言内容在同一页切换填写，不分语言的设置放右侧 */
export function ArticleEditPage() {
  const { id } = useParams();
  const { me } = useAuth();
  return <ArticleEditPageWorkspace key={navigationOwner(me) + ':' + (id ?? 'new')} />;
}
function ArticleEditPageWorkspace() {
  const { id } = useParams();
  const { t, pick } = useI18n();
  const { can, me } = useAuth();
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const returnPath = articleReturnPath(search.get('from'), can);
  const fromDaily = returnPath !== '/articles/list';
  const back = () => void navigate(returnPath, { replace: fromDaily });
  const backLabel = fromDaily
    ? pick(['返回日常编辑', 'Back to daily editing'])
    : t('articles.backToList');
  const queryClient = useQueryClient();
  const handleError = useApiErrorHandler();
  const { locales, defaultLocale, loading: localesLoading } = useContentLocales();
  const [form] = Form.useForm<FormValues>();
  const [activeLocale, setActiveLocale] = useState<string | null>(null);
  // 是否有没保存的修改。离开页面的拦截在导航那一刻读取，要用 ref 拿到最新值
  const dirtyRef = useRef(false);
  const [dirty, setDirtyState] = useState(false);
  const setDirty = useCallback((value: boolean) => {
    dirtyRef.current = value;
    setDirtyState(value);
  }, []);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const busy = submitting || uploading;
  const savedPath = useRef<string | null>(null);
  const [seoOpen, setSeoOpen] = useState<string | undefined>();
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [revisionStatus, reportStatus] = useState<DialogStatus>('idle');
  const [scheduling, setScheduling] = useState(false);
  const [scheduleAt, setScheduleAt] = useState<Dayjs | null>(null);
  const hasWrite = can('article:write');
  const locale = activeLocale ?? defaultLocale;
  const owner = navigationOwner(me);
  const editorScope = owner + ':' + (id ?? 'new');

  const articleQuery = useQuery({
    queryKey: ['article', id, owner],
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/articles/{id}', { params: { path: { id: id! } } })),
    enabled: !!id,
  });
  const [article, acceptSnapshot] = useEditorSnapshot(
    editorScope,
    articleQuery.data,
    dirty || busy || revisionStatus !== 'idle',
  );
  const categories = useArticleCategories(
    hasWrite ? 'all' : article ? { code: article.categoryCode } : undefined,
  );
  const { canPublish, canRevise } = articleAccess(
    can,
    categories.data?.find((item) => item.code === article?.categoryCode)?.channel,
  );
  const canOpenRevision =
    article?.status === 'PUBLISHED' && (canRevise || (canPublish && article.hasDraft));
  const canWrite =
    !article?.hasDraft &&
    hasWrite &&
    (canPublish || !['PUBLISHED', 'SCHEDULED'].includes(article?.status ?? ''));

  const seasons = useQuery({
    queryKey: ['seasons', 'all'],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/seasons', {
          params: { query: { page: 1, pageSize: MAX_PAGE_SIZE } },
        }),
      ),
    enabled: can('season:read'),
    select: (data) => data.items,
  });

  // 载入（或保存后拿到新版本）时把内容填进表单；同一版本不重复填，免得覆盖正在编辑的内容
  const loaded = useRef<string | null>(null);
  useEffect(() => {
    if (!article) return;
    const key = `${article.id}:${article.version}`;
    if (loaded.current === key) return;
    if (loaded.current) form.resetFields();
    loaded.current = key;
    form.setFieldsValue(toForm(article));
    setDirty(false);
  }, [article, form, setDirty]);
  useEffect(() => {
    // 新建：填默认值（setFieldsValue 不算用户修改，不会标记为未保存）
    if (!id) form.setFieldsValue({ ...EMPTY, slug: defaultSlug() });
  }, [id, form]);

  // 有没保存的修改时，离开页面先确认
  const leaveLocked = busy || revisionStatus === 'busy';
  useExitGuard(dirty || revisionStatus === 'dirty', leaveLocked);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    // Creating a new article replaces this route with the saved article's editor.
    if (savedPath.current === nextLocation.pathname) return false;
    return (
      leaveLocked ||
      revisionStatus === 'dirty' ||
      (dirtyRef.current && currentLocation.pathname !== nextLocation.pathname)
    );
  });
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (leaveLocked) {
      message.info(pick(['操作进行中，请稍后再离开。', 'Wait for this operation to finish.']));
      blocker.reset();
      return;
    }
    const confirmation = modal.confirm({
      title: t('content.leaveTitle'),
      content: t('content.leaveConfirm'),
      okText: t('content.leave'),
      onOk: () => blocker.proceed(),
      onCancel: () => blocker.reset(),
    });
    return () => confirmation.destroy();
  }, [blocker, modal, t, leaveLocked, message, pick]);
  useEffect(() => {
    if (!dirty && !busy && revisionStatus === 'idle') return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy, revisionStatus]);

  const currentDraft = Form.useWatch([], form) as unknown as Record<string, unknown> | undefined;
  const categoryCode = Form.useWatch('categoryCode', form);
  const hasActivity = Form.useWatch('hasActivity', form);
  const activityOnline = Form.useWatch('activityOnline', form);
  const channel = categories.data?.find((item) => item.code === categoryCode)?.channel;

  const reloadLatest = async () => {
    const { data } = await articleQuery.refetch({ throwOnError: true });
    if (!data) return;
    acceptSnapshot(data);
    form.resetFields();
    form.setFieldsValue(toForm(data));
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
    if (!focusEditorialError(form, error, locales, setActiveLocale, setSeoOpen)) handleError(error);
  };

  /** 校验并保存；校验不通过时切到出错的语言。返回保存后的文章，失败返回 null */
  const save = async (): Promise<Article | null> => {
    if (busy || !canWrite) return null;
    setSubmitting(true);
    try {
      await form.validateFields();
    } catch (failure) {
      setSubmitting(false);
      focusEditorialError(form, failure, locales, setActiveLocale, setSeoOpen);
      message.error(t('content.fixErrors'));
      return null;
    }
    const values = form.getFieldsValue(true) as FormValues;
    const body = {
      slug: values.slug.trim(),
      categoryCode: values.categoryCode ?? '',
      seasonId: values.seasonId ?? null,
      title: cleanText(values.title, locales),
      summary: cleanText(values.summary, locales),
      content: cleanText(values.content, locales),
      coverFileId: values.cover?.id ?? null,
      author: values.author?.trim() || null,
      tags: values.tags.map((tag) => tag.trim()).filter(Boolean),
      pinned: values.pinned,
      activity: values.hasActivity
        ? {
            startAt: values.activityTime?.[0]?.toISOString() ?? null,
            endAt: values.activityTime?.[1]?.toISOString() ?? null,
            timezone: values.activityTimezone || null,
            location: cleanText(values.activityLocation, locales),
            priceBase: values.activityPrice != null ? Math.round(values.activityPrice * 100) : null,
            priceOverrides: article?.activity?.priceOverrides ?? null,
            quota: values.activityQuota ?? null,
            registrationMode: (values.activityOnline ? 'ONLINE' : 'CONTACT') as
              'ONLINE' | 'CONTACT',
            registrationClosesAt: values.activityClosesAt?.toISOString() ?? null,
            collectParticipants: !!values.activityCollect,
            maxPerEnrollment: values.activityMaxPer ?? 10,
          }
        : null,
      seo: {
        title: cleanText(values.seoTitle, locales),
        description: cleanText(values.seoDescription, locales),
      },
      // 列表排序由置顶和发布时间决定，这里保持原值
      sort: article?.sort ?? 0,
    };
    try {
      const saved = article
        ? await call(() =>
            client.PATCH('/api/admin/v1/articles/{id}', {
              params: { path: { id: article.id } },
              body: { ...body, version: article.version },
            }),
          )
        : await call(() => client.POST('/api/admin/v1/articles', { body }));
      queryClient.setQueryData(['article', saved.id, owner], saved);
      acceptSnapshot(saved);
      setDirty(false);
      message.success(t('common.saved'));
      if (!article) {
        savedPath.current = `/articles/list/${saved.id}`;
        void navigate(savedPath.current, { replace: true });
      }
      return saved;
    } catch (error) {
      showError(error);
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  /** 预览、发布前先保存未保存的修改 */
  const saved = async (): Promise<Article | null> => {
    if (busy) return null;
    return dirty || !article ? save() : article;
  };

  const runAction = async (action: (current: Article) => Promise<unknown>, done: string) => {
    const current = await saved();
    if (!current) return;
    setSubmitting(true);
    try {
      await action(current);
      message.success(done);
      await articleQuery.refetch();
    } catch (error) {
      showError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const publish = async (scheduledAt?: Dayjs) => {
    const current = await saved();
    if (!current) return;
    modal.confirm({
      title: scheduledAt ? t('content.schedule') : t('content.publishNow'),
      width: 760,
      content: <TranslationReadiness kind="ARTICLE" record={current} publication />,
      onOk: async () => {
        setSubmitting(true);
        try {
          await call(() =>
            client.POST('/api/admin/v1/articles/{id}/publish', {
              params: { path: { id: current.id } },
              body: {
                expectedVersion: current.version,
                ...(scheduledAt ? { scheduledAt: scheduledAt.toISOString() } : {}),
              },
            }),
          );
          message.success(scheduledAt ? t('content.scheduled') : t('content.published'));
          await articleQuery.refetch();
        } catch (error) {
          showError(error);
          throw error;
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  const offline = () =>
    modal.confirm({
      title: t('content.offline'),
      content:
        t('articles.offlineConfirm', { title: pickText(article?.title, defaultLocale) }) +
        (article?.hasDraft ? ' ' + pick(withdrawalRevisionHint) : ''),
      onOk: () =>
        runAction(
          (current) =>
            call(() =>
              client.POST('/api/admin/v1/articles/{id}/offline', {
                params: { path: { id: current.id } },
                body: { expectedVersion: current.version },
              }),
            ),
          t('content.offlined'),
        ),
    });

  const preview = async () => {
    const current = await saved();
    if (current) openPreview('article', current.id, locale).catch(handleError);
  };

  if (id && articleQuery.isError)
    return (
      <Result
        status="404"
        title={t('articles.notFound')}
        extra={<Button onClick={back}>{backLabel}</Button>}
      />
    );
  if (localesLoading || (id && !article)) return <Skeleton active style={{ padding: 24 }} />;

  const status = article?.status;
  const canGoLive = status === 'DRAFT' || status === 'OFFLINE' || !status;

  return (
    <PageContainer
      title={article ? pickText(article.title, defaultLocale) : t('articles.create')}
      onBack={back}
      backIcon={<ArrowLeftOutlined />}
    >
      {categories.isError && <Alert type="error" showIcon message={categories.error.message} />}
      {!busy &&
        dirty &&
        article &&
        articleQuery.data &&
        articleQuery.data.version > article.version && (
          <EditorVersionNotice reload={reloadLatest} />
        )}
      {hasWrite && !canWrite && (
        <Alert
          type="info"
          showIcon
          message={
            article?.hasDraft ? pick(['另有待审改稿', 'Pending revision']) : t('content.offline')
          }
          description={
            article?.hasDraft
              ? pick([
                  '请打开改稿，核对待审版本后继续编辑。',
                  'Open the revision to review or continue editing.',
                ])
              : pick([
                  '此文章已发布或等待定时发布，请由发布人员撤回后再修改。',
                  'Ask a publisher to withdraw this live or scheduled article before editing.',
                ])
          }
          style={{ marginBottom: 16 }}
        />
      )}
      <Form<FormValues>
        form={form}
        layout="vertical"
        disabled={!canWrite || busy}
        onValuesChange={() => setDirty(true)}
      >
        <Row gutter={24}>
          <Col xs={24} xl={17}>
            <Card>
              <LocaleTabs
                locales={locales}
                value={locale}
                onChange={setActiveLocale}
                status={article?.translationStatus as Record<string, TranslationStatus> | undefined}
              />
              {locales.map((item) => (
                <div key={item.code} hidden={item.code !== locale}>
                  <Form.Item
                    name={['title', item.code]}
                    label={t('articles.titleField')}
                    rules={
                      item.isDefault
                        ? [{ required: true, whitespace: true, message: t('common.required') }]
                        : []
                    }
                  >
                    <Input maxLength={200} showCount />
                  </Form.Item>
                  <Form.Item
                    name={['summary', item.code]}
                    label={t('articles.summary')}
                    extra={t('articles.summaryHint')}
                  >
                    <Input.TextArea
                      autoSize={{ minRows: 2, maxRows: 4 }}
                      maxLength={500}
                      showCount
                    />
                  </Form.Item>
                  <Form.Item
                    name={['content', item.code]}
                    label={t('articles.content')}
                    rules={
                      item.isDefault ? [{ required: true, message: t('common.required') }] : []
                    }
                  >
                    <RichTextEditor disabled={!canWrite || busy} onBusy={setUploading} />
                  </Form.Item>
                  {hasActivity && (
                    <Form.Item
                      name={['activityLocation', item.code]}
                      label={t('articles.activityLocation')}
                    >
                      <Input maxLength={200} />
                    </Form.Item>
                  )}
                  <Collapse
                    activeKey={seoOpen === item.code ? ['seo'] : []}
                    onChange={(keys) => setSeoOpen(keys.length ? item.code : undefined)}
                    ghost
                    items={[
                      {
                        key: 'seo',
                        forceRender: true,
                        label: t('articles.seo'),
                        children: (
                          <>
                            <Form.Item
                              name={['seoTitle', item.code]}
                              label={t('articles.seoTitle')}
                              extra={t('articles.seoTitleHint')}
                            >
                              <Input maxLength={80} showCount />
                            </Form.Item>
                            <Form.Item
                              name={['seoDescription', item.code]}
                              label={t('articles.seoDescription')}
                              extra={t('articles.seoDescriptionHint')}
                            >
                              <Input.TextArea autoSize maxLength={200} showCount />
                            </Form.Item>
                          </>
                        ),
                      },
                    ]}
                  />
                </div>
              ))}
            </Card>
          </Col>
          <Col xs={24} xl={7}>
            <Space direction="vertical" size={16} style={{ width: '100%' }}>
              {/* 只读的人也能预览：这一块不跟随表单的禁用状态 */}
              <ConfigProvider componentDisabled={false}>
                <Card title={t('content.publishCard')} size="small">
                  <Space direction="vertical" style={{ width: '100%' }}>
                    <div>
                      {status ? (
                        <StatusTag status={status} scheduledAt={article?.scheduledAt} />
                      ) : (
                        <Typography.Text type="secondary">{t('content.unsaved')}</Typography.Text>
                      )}
                      {article?.publishedAt && status === 'PUBLISHED' && (
                        <Typography.Text className="admin-meta">
                          {formatDateTime(article.publishedAt)}
                        </Typography.Text>
                      )}
                    </div>
                    {status === 'PUBLISHED' && (
                      <Alert type="info" showIcon message={t('articles.liveHint')} />
                    )}
                    {canWrite && (
                      <Button
                        type="primary"
                        block
                        disabled={busy}
                        loading={submitting}
                        onClick={() => void save()}
                      >
                        {t('common.save')}
                      </Button>
                    )}
                    <Button
                      block
                      disabled={busy || (!article && !canWrite)}
                      onClick={() => void preview()}
                    >
                      {t('common.preview')}
                    </Button>
                    {article && (
                      <EditorialActions
                        kind="article"
                        readOnly={!canPublish && !canRevise}
                        id={article.id}
                        version={article.version}
                        disabled={dirty || busy}
                        onChanged={reloadLatest}
                      />
                    )}
                    {article && canOpenRevision && (
                      <Button block disabled={dirty || busy} onClick={() => setRevisionOpen(true)}>
                        {article.hasDraft
                          ? pick(['打开待审改稿', 'Open revision'])
                          : pick(['另存改稿', 'Edit revision'])}
                      </Button>
                    )}
                    {article && canOpenRevision && revisionOpen && (
                      <ArticleDraftDialog
                        id={article.id}
                        reportStatus={reportStatus}
                        close={() => {
                          setRevisionOpen(false);
                          void reloadLatest();
                        }}
                      />
                    )}
                    {canPublish && canGoLive && (
                      <Space.Compact block>
                        <Button block disabled={busy} onClick={() => void publish()}>
                          {t('content.publishNow')}
                        </Button>
                        <Button disabled={busy} onClick={() => setScheduling(true)}>
                          {t('content.schedule')}
                        </Button>
                      </Space.Compact>
                    )}
                    {canPublish && !canGoLive && (
                      <Button block danger disabled={busy} onClick={offline}>
                        {t('content.offline')}
                      </Button>
                    )}
                    {fromDaily && (
                      <Button block disabled={busy} onClick={back}>
                        {backLabel}
                      </Button>
                    )}
                    {article && (
                      <Typography.Text className="admin-meta">
                        {t('content.lastUpdated', {
                          time: formatDateTime(article.updatedAt),
                          name: article.updatedByName ?? '—',
                        })}
                      </Typography.Text>
                    )}
                  </Space>
                </Card>
                <TranslationReadiness
                  kind="ARTICLE"
                  record={article ?? {}}
                  language={locale}
                  draft={currentDraft}
                  dirty={dirty}
                  onSelectLanguage={busy ? undefined : setActiveLocale}
                  onRefresh={busy ? undefined : articleQuery.refetch}
                />
              </ConfigProvider>
              <Card title={t('articles.settings')} size="small">
                <Form.Item
                  name="categoryCode"
                  label={t('articles.category')}
                  rules={[{ required: true, message: t('common.required') }]}
                >
                  <Select
                    loading={categories.isLoading}
                    options={categories.data?.map((item) => ({
                      value: item.code,
                      label: `${pickText(item.name as LText, defaultLocale)} · ${t(`categories.channel.${item.channel}`)}`,
                    }))}
                  />
                </Form.Item>
                <Form.Item
                  name="slug"
                  label={t('articles.slug')}
                  extra={t('articles.slugHint')}
                  rules={[
                    { required: true, message: t('common.required') },
                    { pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, message: t('articles.slugHint') },
                    { min: 3, max: 80, message: t('articles.slugHint') },
                  ]}
                >
                  <Input addonBefore="/learning/" />
                </Form.Item>
                <Form.Item name="cover" label={t('articles.cover')}>
                  <ImageUpload
                    placement="article"
                    savedId={article?.coverFileId?.id ?? null}
                    hint={t('articles.coverHint')}
                    onBusy={setUploading}
                  />
                </Form.Item>
                <Form.Item name="tags" label={t('articles.tags')} extra={t('articles.tagsHint')}>
                  <Select mode="tags" open={false} tokenSeparators={[',', '，']} />
                </Form.Item>
                <Form.Item name="author" label={t('articles.author')} rules={[{ max: 50 }]}>
                  <Input />
                </Form.Item>
                {seasons.data && (
                  <Form.Item
                    name="seasonId"
                    label={t('articles.season')}
                    extra={t('articles.seasonHint')}
                  >
                    <Select
                      allowClear
                      options={seasons.data.map((season) => ({
                        value: season.id,
                        label: `${season.year} · ${pickText(season.name as LText, defaultLocale)}`,
                      }))}
                    />
                  </Form.Item>
                )}
                <Form.Item
                  name="pinned"
                  label={t('articles.pinned')}
                  valuePropName="checked"
                  extra={t('articles.pinnedHint')}
                >
                  <Switch />
                </Form.Item>
              </Card>
              {(channel === 'LEARNING' || hasActivity) && (
                <Card title={t('articles.activity')} size="small">
                  <Form.Item
                    name="hasActivity"
                    valuePropName="checked"
                    extra={t('articles.activityHint')}
                  >
                    <Switch
                      checkedChildren={t('articles.activityOn')}
                      unCheckedChildren={t('articles.activityOff')}
                    />
                  </Form.Item>
                  {hasActivity && (
                    <>
                      <Form.Item name="activityTime" label={t('articles.activityTime')}>
                        <DatePicker.RangePicker
                          showTime={{ format: 'HH:mm' }}
                          format="YYYY-MM-DD HH:mm"
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                      <Form.Item name="activityTimezone" label={t('articles.activityTimezone')}>
                        <Select
                          showSearch
                          options={TIMEZONES.map((zone) => ({ value: zone, label: zone }))}
                        />
                      </Form.Item>
                      <Form.Item
                        name="activityPrice"
                        label={t('articles.activityPrice')}
                        extra={t('articles.activityPriceHint')}
                      >
                        <InputNumber
                          min={0}
                          precision={2}
                          addonBefore="¥"
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                      <Form.Item
                        name="activityQuota"
                        label={t('articles.activityQuota')}
                        extra={t('articles.activityQuotaHint')}
                      >
                        <InputNumber min={0} precision={0} style={{ width: '100%' }} />
                      </Form.Item>
                      <Form.Item
                        name="activityOnline"
                        valuePropName="checked"
                        label={t('articles.activityOnline')}
                        extra={t('articles.activityOnlineHint')}
                      >
                        <Switch />
                      </Form.Item>
                      {activityOnline && (
                        <>
                          <Form.Item name="activityClosesAt" label={t('articles.activityClosesAt')}>
                            <DatePicker
                              showTime={{ format: 'HH:mm' }}
                              format="YYYY-MM-DD HH:mm"
                              style={{ width: '100%' }}
                            />
                          </Form.Item>
                          <Form.Item name="activityMaxPer" label={t('articles.activityMaxPer')}>
                            <InputNumber min={1} max={50} precision={0} style={{ width: '100%' }} />
                          </Form.Item>
                          <Form.Item
                            name="activityCollect"
                            valuePropName="checked"
                            extra={t('articles.activityCollectHint')}
                          >
                            <Checkbox>{t('articles.activityCollect')}</Checkbox>
                          </Form.Item>
                        </>
                      )}
                    </>
                  )}
                </Card>
              )}
            </Space>
          </Col>
        </Row>
      </Form>
      <Modal
        title={t('content.schedule')}
        open={scheduling}
        okButtonProps={{ disabled: busy || !scheduleAt }}
        onCancel={() => setScheduling(false)}
        onOk={() => {
          setScheduling(false);
          if (scheduleAt) void publish(scheduleAt);
        }}
      >
        <Typography.Paragraph type="secondary">{t('content.scheduleHint')}</Typography.Paragraph>
        <DatePicker
          showTime={{ format: 'HH:mm' }}
          format="YYYY-MM-DD HH:mm"
          value={scheduleAt}
          onChange={setScheduleAt}
          disabledDate={(day) => day.isBefore(dayjs(), 'day')}
          style={{ width: '100%' }}
        />
      </Modal>
    </PageContainer>
  );
}
