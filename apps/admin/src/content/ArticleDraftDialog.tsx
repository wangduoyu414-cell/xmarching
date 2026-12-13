import { EditorialActions } from './EditorialActions';
import { useDialogGuard, type ReportDialogStatus } from './useDialogLeave';
import { focusEditorialError } from './editorial-errors';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Form, Input, Modal, Select, Space, Tag, Typography } from 'antd';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useApiErrorHandler } from '../errors';
import { request } from '../management/model';
import { revisionText, openPreview, useContentLocales, type LText } from './content';
import { ImageUpload, PlacementPreview, type ImageValue } from './ImageUpload';
import { RichTextEditor } from './LazyRichTextEditor';
import { TranslationReadiness } from './TranslationReadiness';
import {
  revisionReviewReady,
  revisionTranslationRecord,
  translationFields,
} from './translation-readiness';

interface DraftFields {
  title: LText;
  summary: LText;
  content: LText;
  coverFileId?: string | null;
  author?: string | null;
  tags: string[];
  seo: { title: LText; description: LText };
}
interface DraftView {
  articleVersion: number;
  baseVersion: number;
  draftVersion: number;
  hasDraft: boolean;
  fields: DraftFields;
  cover: ImageValue | null;
}
export function ArticleDraftTag() {
  return <Tag color="orange">{useI18n().pick(['改稿待审', 'Revision pending'])}</Tag>;
}

interface DialogProps {
  id: string;
  close: () => void;
  reportStatus: ReportDialogStatus;
}

export function ArticleDraftDialog({ id, close, reportStatus }: DialogProps) {
  const { pick } = useI18n();
  const q = useQuery({
    queryKey: ['article-editorial-draft', id],
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: () => request<DraftView>('get', 'articles/{id}/editorial-draft', { keys: { id } }),
  });
  return q.data ? (
    <DraftEditor
      key={q.dataUpdatedAt}
      id={id}
      initial={q.data}
      loading={q.isFetching}
      loadError={q.error?.message}
      reportStatus={reportStatus}
      close={close}
    />
  ) : (
    <Modal open title={pick(['文章改稿', 'Article revision'])} onCancel={close} footer={null}>
      {q.isError ? <Alert type="error" message={q.error.message} /> : pick(['加载中…', 'Loading…'])}
    </Modal>
  );
}
function DraftEditor({
  id,
  initial,
  close,
  reportStatus,
  loading,
  loadError,
}: DialogProps & {
  initial: DraftView;
  loading: boolean;
  loadError?: string;
}) {
  const { can } = useAuth(),
    { pick } = useI18n(),
    { message, modal } = App.useApp();
  const cache = useQueryClient(),
    errors = useApiErrorHandler();
  const { locales, defaultLocale } = useContentLocales();
  const live = useQuery({
    queryKey: ['article-editorial-live', id, initial.articleVersion],
    queryFn: () => request<Record<string, unknown>>('get', 'articles/{id}', { keys: { id } }),
  });
  const languagesReady = locales.some((locale) => locale.isDefault);
  const reviewReady =
    live.isSuccess && revisionReviewReady(initial.articleVersion, live.data, locales);
  const projected = live.data
    ? revisionTranslationRecord(
        live.data,
        { ...initial.fields },
        translationFields.ARTICLE,
        locales,
      )
    : undefined;
  const [form] = Form.useForm();
  const [language, setLanguage] = useState(defaultLocale);
  const [pending, setPending] = useState<'save' | 'apply' | 'discard'>();
  const [uploading, setUploading] = useState(false);
  const busy = !!pending || uploading || loading;
  const [dirty, setDirty] = useState(false),
    [preview, setPreview] = useState(false);
  const canEdit = can('article:content') || can('article:write');
  const stale = initial.hasDraft && initial.baseVersion !== initial.articleVersion;
  const locked = !canEdit || stale || busy;
  const leave = useDialogGuard(reportStatus, dirty, busy);
  const versions = { baseVersion: initial.articleVersion, draftVersion: initial.draftVersion };
  const refresh = async (data: DraftView) => {
    cache.setQueryData(['article-editorial-draft', id], data);
    await cache.invalidateQueries({ queryKey: ['daily-content', 'article'] });
  };
  const save = async () => {
    if (locked || !languagesReady) return;
    setPending('save');
    try {
      const values = await form.validateFields();
      const data = await request<DraftView>('put', 'articles/{id}/editorial-draft', {
        keys: { id },
        body: {
          ...versions,
          fields: {
            ...initial.fields,
            title: revisionText(initial.fields.title, values.title, locales),
            summary: revisionText(initial.fields.summary, values.summary, locales),
            content: revisionText(initial.fields.content, values.content, locales),
            seo: {
              title: revisionText(initial.fields.seo.title, values.seoTitle, locales),
              description: revisionText(
                initial.fields.seo.description,
                values.seoDescription,
                locales,
              ),
            },
            author: values.author?.trim() || null,
            tags: values.tags ?? [],
            coverFileId: (values.cover as ImageValue | null)?.id ?? null,
          },
        },
      });
      await refresh(data);
      message.success(
        pick(['改稿已保存，上线版本未变', 'Revision saved. Live article is unchanged.']),
      );
    } catch (error) {
      if (!focusEditorialError(form, error, locales, setLanguage)) errors(error);
    } finally {
      setPending(undefined);
    }
  };
  const apply = async () => {
    if (busy || !reviewReady || !preview || dirty || stale || !initial.hasDraft) return;
    setPending('apply');
    try {
      await request('post', 'articles/{id}/editorial-draft/apply', {
        keys: { id },
        body: versions,
      });
      await cache.invalidateQueries({ queryKey: ['daily-content', 'article'] });
      await cache.invalidateQueries({ queryKey: ['article-editorial-draft', id] });
      message.success(
        pick(['改稿已发布，原链接保持不变', 'Revision published at the original URL.']),
      );
      close();
    } catch (error) {
      errors(error);
    } finally {
      setPending(undefined);
    }
  };
  const discard = () =>
    modal.confirm({
      title: pick([
        '放弃已保存改稿，重新从上线版开始？',
        'Discard the saved revision and restart from the live article?',
      ]),
      onOk: async () => {
        setPending('discard');
        try {
          await refresh(
            await request<DraftView>('post', 'articles/{id}/editorial-draft/discard', {
              keys: { id },
              body: versions,
            }),
          );
        } catch (error) {
          errors(error);
          throw error;
        } finally {
          setPending(undefined);
        }
      },
    });
  const attemptClose = () => leave(close);
  const reload = () =>
    leave(() => cache.invalidateQueries({ queryKey: ['article-editorial-draft', id] }), 'reload');
  return (
    <Modal
      open
      width={960}
      title={pick(['已发布文章改稿', 'Revise published article'])}
      onCancel={attemptClose}
      footer={
        <Space wrap>
          <Button disabled={busy} onClick={attemptClose}>
            {pick(['关闭', 'Close'])}
          </Button>
          <Button disabled={busy} onClick={reload}>
            {pick(['重新读取', 'Reload'])}
          </Button>
          <EditorialActions
            kind="article"
            id={id}
            version={initial.articleVersion}
            draftVersion={initial.draftVersion}
            disabled={dirty || busy}
            onChanged={async () => {
              await cache.invalidateQueries({ queryKey: ['daily-content', 'article'] });
              await cache.invalidateQueries({ queryKey: ['article-editorial-draft', id] });
            }}
          />
          {canEdit && initial.hasDraft && (
            <Button disabled={busy} danger onClick={discard}>
              {pick(['放弃改稿', 'Discard revision'])}
            </Button>
          )}
          {canEdit && !preview && (
            <Button
              disabled={locked || !languagesReady}
              loading={pending === 'save'}
              onClick={() => void save()}
            >
              {pick(['另存改稿', 'Save revision'])}
            </Button>
          )}
          <Button
            disabled={!initial.hasDraft || dirty || busy || stale || !reviewReady}
            onClick={() => setPreview(true)}
          >
            {pick(['审核已保存改稿', 'Review saved revision'])}
          </Button>
          {can('article:publish') && (
            <Button
              type="primary"
              loading={pending === 'apply'}
              disabled={busy || !preview || dirty || stale || !initial.hasDraft || !reviewReady}
              onClick={() => void apply()}
            >
              {pick(['确认发布此改稿', 'Publish this reviewed revision'])}
            </Button>
          )}
        </Space>
      }
    >
      {loadError && <Alert type="error" message={loadError} />}
      <Alert
        showIcon
        type={stale ? 'warning' : 'info'}
        message={
          stale
            ? pick([
                '原文已变化，请放弃旧改稿并重新编辑。',
                'The live article changed. Discard this revision and start again.',
              ])
            : pick([
                '保存改稿不会改变访客看到的文章。发布前请审核已保存的全部内容。',
                'Saving a revision leaves the live article unchanged. Review all saved content before publishing.',
              ])
        }
      />
      {!reviewReady && (
        <Alert
          style={{ marginTop: 12 }}
          type="warning"
          showIcon
          message={pick([
            '语言清单或对应上线版本尚未核对，暂不能确认发布。',
            'The language list or matching live version is not confirmed. Publishing is unavailable.',
          ])}
          action={
            <Button
              onClick={() => {
                void live.refetch();
                void cache.invalidateQueries({ queryKey: ['content-locales'] });
              }}
            >
              {pick(['重新核对', 'Check again'])}
            </Button>
          }
        />
      )}
      {projected && languagesReady && (
        <div style={{ marginTop: 12 }}>
          <Typography.Paragraph type="secondary">
            {pick([
              '下方按已保存改稿推算发布后的多语状态；实际状态由服务端发布时重新计算。',
              'The checks below project language status after this saved revision is published. The server recalculates it when publishing.',
            ])}
          </Typography.Paragraph>
          <TranslationReadiness
            kind="ARTICLE"
            record={projected}
            language={language}
            dirty={dirty}
            publication={preview}
          />
        </div>
      )}
      <Typography.Paragraph style={{ marginTop: 12 }}>
        {pick(['上线版本', 'Live version'])} {initial.articleVersion} ·{' '}
        {pick(['改稿版本', 'Revision version'])} {initial.draftVersion}
        <Button
          type="link"
          onClick={() => void openPreview('article', id, defaultLocale).catch(errors)}
        >
          {pick(['查看上线原文', 'View live article'])}
        </Button>
      </Typography.Paragraph>
      {preview ? (
        <>
          <Button disabled={busy} onClick={() => setPreview(false)}>
            {pick(['返回编辑', 'Return to editing'])}
          </Button>
          {initial.cover && <PlacementPreview placement="article" value={initial.cover} />}
          <Typography.Paragraph>
            {pick(['署名', 'Author'])}: {initial.fields.author ?? '—'} · {pick(['标签', 'Tags'])}:{' '}
            {initial.fields.tags.join(', ')}
          </Typography.Paragraph>
          {locales.map((locale) => (
            <section key={locale.code}>
              <Typography.Title level={4}>
                {locale.name} · {initial.fields.title[locale.code] || '—'}
              </Typography.Title>
              <Typography.Paragraph>{initial.fields.summary[locale.code]}</Typography.Paragraph>
              <iframe
                title={locale.name + ' revision'}
                sandbox=""
                srcDoc={initial.fields.content[locale.code] ?? ''}
                style={{ width: '100%', height: 320, border: '1px solid #ddd' }}
              />
              <Typography.Paragraph>
                SEO: {initial.fields.seo.title[locale.code] || '—'} ·{' '}
                {initial.fields.seo.description[locale.code] || '—'}
              </Typography.Paragraph>
            </section>
          ))}
        </>
      ) : (
        <Form
          form={form}
          layout="vertical"
          disabled={locked}
          initialValues={{
            ...initial.fields,
            cover: initial.cover,
            seoTitle: initial.fields.seo.title,
            seoDescription: initial.fields.seo.description,
          }}
          onValuesChange={() => {
            setDirty(true);
            setPreview(false);
          }}
        >
          <Select
            value={language}
            onChange={setLanguage}
            options={locales.map((locale) => ({ value: locale.code, label: locale.name }))}
            style={{ minWidth: 180 }}
          />
          {locales.map((locale) => (
            <div key={locale.code} hidden={language !== locale.code}>
              {(['title', 'summary', 'content'] as const).map((field) => (
                <Form.Item
                  key={field}
                  name={[field, locale.code]}
                  label={pick(
                    field === 'title'
                      ? ['标题', 'Title']
                      : field === 'summary'
                        ? ['摘要', 'Summary']
                        : ['正文', 'Content'],
                  )}
                  rules={
                    locale.isDefault && field !== 'summary'
                      ? [{ required: true, whitespace: true }]
                      : []
                  }
                >
                  {field === 'content' ? (
                    <RichTextEditor disabled={locked} onBusy={setUploading} minHeight={250} />
                  ) : (
                    <Input.TextArea autoSize />
                  )}
                </Form.Item>
              ))}
              <Form.Item name={['seoTitle', locale.code]} label={pick(['搜索标题', 'SEO title'])}>
                <Input maxLength={80} />
              </Form.Item>
              <Form.Item
                name={['seoDescription', locale.code]}
                label={pick(['搜索摘要', 'SEO description'])}
              >
                <Input.TextArea autoSize maxLength={200} />
              </Form.Item>
            </div>
          ))}
          <Form.Item name="author" label={pick(['署名', 'Author'])}>
            <Input maxLength={50} />
          </Form.Item>
          <Form.Item name="tags" label={pick(['标签', 'Tags'])}>
            <Select mode="tags" open={false} tokenSeparators={[',', '，']} />
          </Form.Item>
          <Form.Item name="cover" label={pick(['封面', 'Cover'])}>
            {canEdit && !stale ? (
              <ImageUpload
                placement="article"
                savedId={initial.cover?.id ?? null}
                onBusy={setUploading}
              />
            ) : initial.cover ? (
              <PlacementPreview placement="article" value={initial.cover} />
            ) : (
              <span>—</span>
            )}
          </Form.Item>
        </Form>
      )}
    </Modal>
  );
}
