import { Alert, App, Button, Checkbox, Form, Input, Modal, Select, Space, Tag } from 'antd';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { useI18n } from '../i18n';
import { request } from '../management/model';
import { useApiErrorHandler } from '../errors';
import { useContentLocales } from './content';
import { useDialogGuard, type ReportDialogStatus } from './useDialogLeave';
import './news-batch.css';

interface Receipt {
  articleId: string;
  batchId: string;
  status: string;
  draftVersion: number;
  field: string;
  locale: string;
  createdAt: string;
}
interface Change {
  articleId: string;
  status: string;
  title: string;
  fromDraft?: boolean;
  before: string;
  after: string;
}
interface Preview {
  batchId: string;
  items: Change[];
}
interface Recipe {
  field: string;
  locale: string;
  find: string;
  replacement: string;
}
type Props = {
  ids: string[];
  titles: Record<string, string>;
  owner: string;
  clear: () => void;
  review: (id: string) => void;
  report: ReportDialogStatus;
};
const route = 'articles/revisions/';
const labels: Record<string, [string, string]> = {
  SAVED: ['改稿已保存', 'Saved'],
  NO_MATCH: ['未找到原文', 'No match'],
  VERSION_CONFLICT: ['稿件已变更，请重新预览', 'Changed. Preview again.'],
  INVALID_STATE_TRANSITION: ['已撤回或未发布', 'No longer published'],
  FORBIDDEN: ['无编辑权限', 'Not permitted'],
  FILE_NOT_READY: ['请单篇检查配图', 'Check images in this article'],
  LOCALE_NOT_SUPPORTED: ['请核对语言设置', 'Check language settings'],
  NOT_FOUND: ['记录已移除', 'Removed'],
  VALIDATION_FAILED: ['请单篇核对内容或长度', 'Check content and length individually'],
  READY: ['可保存', 'Ready'],
};
export function NewsBatch(props: Props) {
  const { pick } = useI18n();
  const [mode, setMode] = useState<'edit' | 'history'>();
  const recent = useQuery({
    queryKey: ['news-receipts', props.owner],
    queryFn: () => request<Receipt[]>('get', route + 'receipts'),
    gcTime: 0,
    retry: false,
  });
  if (!recent.data && !mode)
    return recent.isError ? (
      <Alert
        type="warning"
        message={pick(['无法读取改稿回执', 'Receipts unavailable'])}
        action={<Button onClick={() => void recent.refetch()}>{pick(['重试', 'Retry'])}</Button>}
      />
    ) : null;
  return (
    <>
      {!!props.ids.length && (
        <div
          className="news-selection"
          role="group"
          aria-label={pick(['选中文章', 'Selected articles'])}
        >
          <details className="news-picked">
            <summary className="xm-disclosure">
              <span role="status">
                {pick([`已选 ${props.ids.length} 篇`, `${props.ids.length} selected`])}
              </span>
            </summary>
            <ol tabIndex={0} aria-label={pick(['选中的文章标题', 'Selected article titles'])}>
              {props.ids.map((id) => (
                <li key={id}>{props.titles[id] || pick(['未命名文章', 'Untitled article'])}</li>
              ))}
            </ol>
          </details>
          <Button type="text" onClick={props.clear}>
            {pick(['清除选择', 'Clear'])}
          </Button>
          <Button type="primary" onClick={() => setMode('edit')}>
            {pick(['批量改稿', 'Batch revisions'])}
          </Button>
        </div>
      )}
      {!!recent.data?.length && (
        <Button
          className="news-history"
          type="link"
          onClick={() => {
            void recent.refetch();
            setMode('history');
          }}
        >
          {pick(['改稿回执', 'Receipts'])}
        </Button>
      )}
      {mode && (
        <BatchDialog
          {...props}
          close={() => setMode(undefined)}
          history={mode === 'history' ? recent.data : undefined}
        />
      )}
    </>
  );
}
function difference(
  before: string,
  after: string,
  side: 'before' | 'after',
  change?: Pick<Recipe, 'find' | 'replacement'>,
) {
  const original = side === 'before' ? before : after;
  if (!change?.find) return original;
  const parts = before.split(change.find);
  if (parts.length > 101 || parts.join(change.replacement) !== after) return original;
  const modified = side === 'before' ? change.find : change.replacement;
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 && modified && <mark>{modified}</mark>}
      {part}
    </Fragment>
  ));
}
function BatchDialog({
  ids,
  titles,
  owner,
  clear,
  review,
  close,
  history,
  report,
}: Props & { close: () => void; history?: Receipt[] }) {
  const { pick } = useI18n(),
    { locales, defaultLocale } = useContentLocales(),
    errors = useApiErrorHandler(),
    cache = useQueryClient();
  const { message } = App.useApp();
  const [preview, setPreview] = useState<Preview>();
  const [saved, setSaved] = useState<Receipt[]>();
  const [chosen, choose] = useState<string[]>([]);
  const [confirmedRemoval, confirmRemoval] = useState(false);
  const [change, setChange] = useState<{ find: string; replacement: string }>();
  const needsConfirmation = change && !change.replacement.trim() && !confirmedRemoval;
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [uncertain, markUncertain] = useState(false);
  const leave = useDialogGuard(report, dirty && !saved, busy);
  const done = saved ?? history;
  const receiptTitle = (record: Receipt) => {
    const item = preview?.items.find((entry) => entry.articleId === record.articleId);
    if (item && record.field === 'title' && record.status === 'SAVED' && item.after)
      return pick(['已保存标题 · ', 'Saved title · ']) + item.after;
    if (item?.title) return item.title;
    if (titles[record.articleId])
      return pick(['列表标题 · ', 'Title in list · ']) + titles[record.articleId];
    return pick(['稿件编号 ', 'Article ']) + record.articleId.slice(-8);
  };
  const fields: Record<string, [string, string]> = {
    title: ['标题', 'Title'],
    summary: ['摘要', 'Summary'],
    content: ['正文', 'Body'],
  };
  const matched = preview?.items.filter((item) => item.status === 'READY').length ?? 0;
  const show = (r: Receipt) => {
    close();
    review(r.articleId);
  };
  const status = (code: string) => pick(labels[code] ?? ['请单篇核对', 'Review individually']);
  const previewBatch = async (values: Recipe) => {
    setBusy(true);
    try {
      const plan = await request<Preview>('post', route + 'preview', {
        body: { ...values, replacement: values.replacement ?? '', ids },
      });
      confirmRemoval(false);
      setChange({ find: values.find, replacement: values.replacement ?? '' });
      setPreview(plan);
      choose(plan.items.filter((v) => v.status === 'READY').map((v) => v.articleId));
    } catch (e) {
      errors(e);
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!preview || !chosen.length || needsConfirmation || busy) return;
    setBusy(true);
    try {
      const results = await request<Receipt[]>('post', route + '{batchId}/save', {
        keys: { batchId: preview.batchId },
        body: { ids: chosen },
      });
      setSaved(results);
      markUncertain(false);
      clear();
      void message.success(pick(['处理结束，请核对回执', 'Review the results below']));
    } catch (e) {
      markUncertain(true);
      errors(e);
    } finally {
      await Promise.all(
        [['daily-content', 'article'], ['news-receipts', owner], ['article-editorial-draft']].map(
          (queryKey) => cache.invalidateQueries({ queryKey }),
        ),
      );
      setBusy(false);
    }
  };
  return (
    <Modal
      className="news-modal"
      open
      width={760}
      title={
        done
          ? pick(['改稿回执', 'Receipts'])
          : pick(['批量改稿 · 线上版本不变', 'Batch revisions · Live version unchanged'])
      }
      onCancel={() => leave(close)}
      maskClosable={false}
      footer={
        done ? (
          <Button type="primary" onClick={close}>
            {pick(['完成', 'Done'])}
          </Button>
        ) : (
          <Space wrap>
            <Button disabled={busy} onClick={() => leave(close)}>
              {pick(['取消', 'Cancel'])}
            </Button>
            <Button
              type={preview ? 'default' : 'primary'}
              loading={busy}
              form="news-batch"
              htmlType="submit"
            >
              {pick(['预览差异', 'Preview changes'])}
            </Button>
            <Button
              loading={busy}
              disabled={!preview || !chosen.length || needsConfirmation}
              type={preview ? 'primary' : 'default'}
              onClick={save}
            >
              {pick(['保存所选改稿', 'Save selected'])} · {chosen.length} {pick(['篇', 'articles'])}
            </Button>
          </Space>
        )
      }
    >
      {done ? (
        <div className="news-results">
          <Alert
            showIcon
            type={done.every((r) => r.status === 'SAVED') ? 'success' : 'warning'}
            message={
              history
                ? pick(['最近 100 条处理结果', 'Last 100 results'])
                : pick([
                    '已保存 ' +
                      done.filter((r) => r.status === 'SAVED').length +
                      ' / ' +
                      done.length +
                      ' 篇，官网仍显示原稿。',
                    'Saved ' +
                      done.filter((r) => r.status === 'SAVED').length +
                      ' of ' +
                      done.length +
                      '. Public pages remain unchanged.',
                  ])
            }
          />
          {done.map((r) => (
            <article key={r.batchId + r.articleId}>
              <div>
                <strong>{receiptTitle(r)}</strong>
                <div>
                  {new Date(r.createdAt).toLocaleString()} · {r.locale} ·{' '}
                  {fields[r.field] ? pick(fields[r.field]) : r.field} ·{' '}
                  {pick(['改稿版本 ', 'Revision '])}
                  {r.draftVersion}
                </div>
              </div>
              <Space wrap>
                <Tag color={r.status === 'SAVED' ? 'green' : 'orange'}>{status(r.status)}</Tag>
                {['SAVED', 'VERSION_CONFLICT'].includes(r.status) && (
                  <Button onClick={() => show(r)}>{pick(['查看最新稿', 'Latest revision'])}</Button>
                )}
              </Space>
            </article>
          ))}
        </div>
      ) : (
        <>
          <Alert
            type={uncertain ? 'warning' : 'info'}
            showIcon
            message={
              uncertain
                ? pick([
                    '连接中断，请先核对回执。同批重试只会保存尚未处理的稿件。',
                    'Verify receipts before retrying the same batch.',
                  ])
                : pick([
                    '按所选语言替换原文，留空替换文字可删除匹配内容。改稿须经审核才会公开。',
                    'Replace text in one language. A blank replacement removes matches. Publishing requires review.',
                  ])
            }
          />
          <Form<Recipe>
            disabled={busy}
            layout="vertical"
            id="news-batch"
            initialValues={{ locale: defaultLocale, field: 'title' }}
            onValuesChange={() => {
              setDirty(true);
              confirmRemoval(false);
              setPreview(undefined);
              choose([]);
            }}
            onFinish={previewBatch}
            className="news-recipe"
          >
            <Form.Item name="locale" label={pick(['语言', 'Language'])}>
              <Select options={locales.map((l) => ({ value: l.code, label: l.name }))} />
            </Form.Item>
            <Form.Item name="field" label={pick(['修改范围', 'Field'])}>
              <Select
                options={['title', 'summary', 'content'].map((value, i) => ({
                  value,
                  label: pick([
                    ['标题', '摘要', '正文文字'][i],
                    ['Title', 'Summary', 'Body text'][i],
                  ]),
                }))}
              />
            </Form.Item>
            <Form.Item
              name="find"
              label={pick(['查找原文', 'Find'])}
              rules={[{ required: true, whitespace: true }]}
            >
              <Input maxLength={120} />
            </Form.Item>
            <Form.Item name="replacement" label={pick(['替换为', 'Replace with'])}>
              <Input maxLength={240} />
            </Form.Item>
          </Form>
          {preview && (
            <div className="news-results">
              <p role="status">
                {pick([
                  `所选 ${preview.items.length} 篇，可改 ${matched} 篇，本次保存 ${chosen.length} 篇`,
                  `${preview.items.length} articles, ${matched} eligible, ${chosen.length} selected to save`,
                ])}
              </p>
              {change && !change.replacement.trim() && matched > 0 && (
                <Alert
                  showIcon
                  type="warning"
                  message={pick([
                    '替换为空，将从改稿中删除匹配的文字。',
                    'Blank replacement removes matching text from the revisions.',
                  ])}
                  description={
                    <Checkbox
                      checked={confirmedRemoval}
                      disabled={busy || !chosen.length}
                      onChange={(e) => confirmRemoval(e.target.checked)}
                    >
                      {pick([
                        `确认删除所选 ${chosen.length} 篇改稿中的匹配文字`,
                        `Confirm removal from ${chosen.length} selected revisions`,
                      ])}
                    </Checkbox>
                  }
                />
              )}
              {preview.items.map((r) => (
                <section key={r.articleId}>
                  <Checkbox
                    checked={chosen.includes(r.articleId)}
                    disabled={busy || r.status !== 'READY'}
                    onChange={(e) => {
                      confirmRemoval(false);
                      choose(
                        e.target.checked
                          ? [...chosen, r.articleId]
                          : chosen.filter((v) => v !== r.articleId),
                      );
                    }}
                  >
                    {r.title || titles[r.articleId] || r.articleId}
                  </Checkbox>
                  {r.status !== 'READY' ? (
                    <Tag>{status(r.status)}</Tag>
                  ) : (
                    <div className="news-diff">
                      <div>
                        <b>
                          {r.fromDraft === undefined
                            ? pick(['修改前', 'Before'])
                            : r.fromDraft
                              ? pick(['当前改稿', 'Current revision'])
                              : pick(['线上原文', 'Published text'])}
                        </b>
                        {difference(r.before, r.after, 'before', change)}
                      </div>
                      <div>
                        <b>{pick(['本次修改后', 'After this change'])}</b>
                        {r.after
                          ? difference(r.before, r.after, 'after', change)
                          : pick(['清空', 'Cleared'])}
                      </div>
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
