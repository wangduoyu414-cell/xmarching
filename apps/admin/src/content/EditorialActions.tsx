import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Empty,
  Input,
  Modal,
  Select,
  Skeleton,
  Space,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useApiErrorHandler } from '../errors';
import { request } from '../management/model';
import { formatDateTime } from '../utils';
import { useContentLocales, type LText, type PageVersion } from './content';
import { PlacementPreview, type ImageValue } from './ImageUpload';

interface Props {
  kind: 'article' | 'page';
  id: string;
  version: number;
  draftVersion?: number;
  disabled?: boolean;
  readOnly?: boolean;
  onChanged: () => unknown;
}
interface Fields {
  title: LText;
  content: LText;
  summary?: LText;
  author?: string | null;
  coverFileId?: string | null;
  tags?: string[];
  seo?: { title: LText; description: LText };
}
interface Version {
  id: string;
  version: number;
  draftVersion: number;
  action: string;
  revision: boolean;
  fields: Fields;
  createdBy: string | null;
  createdAt: string;
}
interface State {
  expectedVersion: number;
  draftVersion: number;
  stale: boolean;
  firstPublication: boolean;
  requiresConsent: boolean;
  fields: Fields;
  location: LText;
  languages: {
    locale: string;
    token: string;
    status: 'LIVE' | 'MISSING' | 'PENDING' | 'APPROVED' | 'REJECTED';
    changed: boolean;
    published: boolean;
    note: string | null;
    reviewedAt: string | null;
    reviewedBy: string | null;
  }[];
}
export function EditorialActions(props: Props) {
  const { pick } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button disabled={props.disabled} onClick={() => setOpen(true)}>
        {pick(['分语言审核与版本历史', 'Language review & history'])}
      </Button>
      {open && <EditorialDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}
function EditorialDialog({
  kind,
  id,
  version,
  draftVersion,
  disabled,
  readOnly,
  onChanged,
  close,
}: Props & { close: () => void }) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { modal, message } = App.useApp();
  const cache = useQueryClient(),
    errors = useApiErrorHandler();
  const { locales, defaultLocale } = useContentLocales();
  const article = kind === 'article';
  const base = article ? 'articles/{id}' : 'pages/{key}';
  const keys = { id, key: id };
  const [tab, setTab] = useState('language'),
    [selected, setSelected] = useState<string>();
  const [chosen, setChosen] = useState<string>(),
    [note, setNote] = useState(''),
    [busy, setBusy] = useState(false);
  const [reconsent, setReconsent] = useState(false);
  const query = useQuery({
    queryKey: ['editorial', kind, id],
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: () => request<State>('get', base + '/editorial', { keys }),
  });
  const history = useQuery({
    queryKey: ['editorial-history', kind, id],
    gcTime: 0,
    enabled: tab === 'versions',
    queryFn: async () =>
      article
        ? request<Version[]>('get', base + '/versions', { keys })
        : (await request<PageVersion[]>('get', base + '/versions', { keys })).map(
            (row): Version => ({
              id: row.id,
              version: row.versionNo,
              draftVersion: 0,
              fields: row,
              action: row.changeNote ?? '',
              revision: false,
              createdAt: row.publishedAt,
              createdBy: row.publishedBy,
            }),
          ),
  });
  const state = query.data;
  const language = selected ?? defaultLocale;
  const current = state?.languages.find((l) => l.locale === language);
  const past = tab === 'versions';
  const snapshot = history.data?.find((v) => v.id === chosen) ?? history.data?.[0];
  const fields = past ? snapshot?.fields : state?.fields;
  const cover = useQuery({
    queryKey: ['editorial-cover', id, state?.expectedVersion, state?.draftVersion],
    enabled: article && !past && language === defaultLocale && !!fields?.coverFileId,
    gcTime: 0,
    queryFn: async () =>
      state?.firstPublication
        ? (await request<{ coverFileId: ImageValue | null }>('get', base, { keys })).coverFileId
        : (await request<{ cover: ImageValue | null }>('get', base + '/editorial-draft', { keys }))
            .cover,
  });
  const pendingCover =
    article &&
    !past &&
    language === defaultLocale &&
    !!fields?.coverFileId &&
    cover.data?.id !== fields.coverFileId;
  const canPublish = article
    ? !readOnly && can('article:publish')
    : can('page:publish') || (id === 'ABOUT_INTRO' && can('page:ABOUT_INTRO:publish'));
  const canWrite = article
    ? !readOnly && (can('article:write') || can('article:content'))
    : can('page:write') || (id === 'ABOUT_INTRO' && can('page:ABOUT_INTRO:write'));
  const stale =
    state?.stale ||
    version !== state?.expectedVersion ||
    (draftVersion !== undefined && draftVersion !== state?.draftVersion);
  const locked = !!disabled || !!stale || busy || !state || !locales.some((l) => l.isDefault);
  const labels = {
    LIVE: pick(['已上线', 'Live']),
    MISSING: pick(['缺少标题或正文', 'Incomplete']),
    PENDING: pick(['待审', 'Pending']),
    APPROVED: pick(['已通过', 'Approved']),
    REJECTED: pick(['已退回', 'Returned']),
  };
  const change = async (action: 'approve' | 'reject' | 'publish' | 'restore') => {
    if (locked || !state || !current) return;
    const pair = { expectedVersion: state.expectedVersion, draftVersion: state.draftVersion };
    const locale = { ...pair, locale: language, token: current.token };
    setBusy(true);
    try {
      if (action === 'approve' || action === 'reject') {
        const after = await request<State>('post', base + '/editorial/review', {
          keys,
          body: { ...locale, approved: action === 'approve', note: note.trim() || undefined },
        });
        cache.setQueryData(['editorial', kind, id], after);
        setNote('');
        message.success(pick(['审核意见已保存', 'Review saved']));
        return;
      }
      if (action === 'publish') {
        await request('post', base + '/editorial/publish', {
          keys,
          body: article
            ? locale
            : { ...locale, changeNote: note.trim() || undefined, requireReconsent: reconsent },
        });
        message.success(pick(['已发布所选语言', 'Selected language published']));
      } else {
        if (!snapshot) return;
        await request('post', base + '/versions/{versionId}/restore', {
          keys: { ...keys, versionId: snapshot.id },
          body: pair,
        });
        message.success(
          pick(['历史内容已恢复到草稿，官网未变', 'Restored to draft. Live content is unchanged.']),
        );
      }
      await onChanged();
      close();
    } catch (error) {
      errors(error);
    } finally {
      setBusy(false);
    }
  };
  const firstBlocked = state?.firstPublication && language !== defaultLocale;
  const langName = locales.find((l) => l.code === language)?.name ?? language;
  const confirm = (action: 'publish' | 'restore') =>
    modal.confirm({
      title:
        action === 'publish'
          ? pick(['仅发布所选语言？', 'Publish this language only?']) + ' · ' + langName
          : pick(['恢复此版本的全部语言到草稿？', 'Restore all languages to draft?']),
      content:
        action === 'restore'
          ? pick([
              '替换当前草稿的图文，保留网址和业务配置。审核发布后官网才会变化。',
              'Replaces draft content and preserves URLs and business settings. Review and publish separately.',
            ])
          : pick(['其他语言的上线内容保持不变。', 'Other languages keep their live content.']),
      onOk: () => change(action),
    });
  return (
    <Modal
      open
      width={820}
      footer={null}
      onCancel={() => !busy && close()}
      title={pick(['稿件审核与历史', 'Editorial review and history'])}
    >
      {query.isError && <Alert type="error" message={query.error.message} />}
      {query.isPending && <Skeleton active />}
      {state && (
        <>
          <Tabs
            activeKey={tab}
            onChange={setTab}
            items={[
              {
                key: 'language',
                label: pick(['分语言审核与发布', 'Review & publish by language']),
              },
              { key: 'versions', label: pick(['版本历史', 'Version history']) },
            ]}
          />
          <Space direction="vertical" style={{ width: '100%' }} size="middle">
            {stale && (
              <Alert
                type="warning"
                message={pick([
                  '版本已变化或正在定时发布。请关闭并重新读取，核对后再操作。',
                  'Version changed or scheduled. Close and reload before continuing.',
                ])}
              />
            )}
            {past &&
              (history.isError ? (
                <Alert type="error" message={history.error.message} />
              ) : history.isPending ? (
                <Skeleton active />
              ) : snapshot ? (
                <Select
                  style={{ width: '100%' }}
                  value={snapshot.id}
                  onChange={setChosen}
                  options={history.data.map((item) => ({
                    value: item.id,
                    label: [
                      'V' + item.version + (article ? ' / ' + item.draftVersion : ''),
                      item.revision ? pick(['改稿', 'Revision']) : '',
                      item.action,
                      formatDateTime(item.createdAt),
                      item.createdBy,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  }))}
                />
              ) : (
                <Empty description={pick(['暂无历史记录', 'No version history'])} />
              ))}
            <Space wrap>
              <Select
                aria-label={pick(['审核语言', 'Review language'])}
                disabled={busy}
                style={{ minWidth: 210 }}
                value={language}
                onChange={(code) => {
                  setSelected(code);
                  setNote('');
                  setReconsent(false);
                }}
                options={locales.map((l) => {
                  const status = state.languages.find((i) => i.locale === l.code)?.status;
                  return {
                    value: l.code,
                    label: l.name + (!past && status ? ' · ' + labels[status] : ''),
                  };
                })}
              />
              {!past && (
                <Typography.Text type="secondary">
                  {pick(['保存版本', 'Saved version'])} {state.expectedVersion}
                  {article ? ' / ' + state.draftVersion : ''}
                </Typography.Text>
              )}
              {!past && current?.published && current.changed && (
                <Tag>{pick(['旧版仍在线', 'Previous version live'])}</Tag>
              )}
            </Space>
            {fields && (
              <>
                <Typography.Title level={4} style={{ margin: 0 }}>
                  {fields.title[language] || '—'}
                </Typography.Title>
                {fields.summary?.[language] && (
                  <Typography.Text>{fields.summary[language]}</Typography.Text>
                )}
                <iframe
                  title={langName}
                  sandbox=""
                  srcDoc={fields.content[language] || ''}
                  style={{ width: '100%', height: 240, border: '1px solid #ddd' }}
                />
                {article && (
                  <Typography.Text type="secondary">
                    SEO · {fields.seo?.title[language] || '—'} ·{' '}
                    {fields.seo?.description[language] || '—'}
                    {!past && state.location[language] && ' · ' + state.location[language]}
                  </Typography.Text>
                )}
                {article && (past || language === defaultLocale) && (
                  <Alert
                    type="info"
                    message={pick([
                      '随默认语言发布的共用信息',
                      'Shared fields published with the default language',
                    ])}
                    description={
                      [fields.author, fields.tags?.join(', '), fields.coverFileId]
                        .filter(Boolean)
                        .join(' · ') || '—'
                    }
                  />
                )}
                {article &&
                  !past &&
                  language === defaultLocale &&
                  fields.coverFileId &&
                  (pendingCover ? (
                    <Alert
                      type="warning"
                      message={pick([
                        '尚未核对封面，请重新加载',
                        'Cover unverified. Reload to review.',
                      ])}
                      action={
                        <Button onClick={() => void cover.refetch()}>
                          {pick(['重试', 'Retry'])}
                        </Button>
                      }
                    />
                  ) : (
                    <PlacementPreview placement="article" value={cover.data} />
                  ))}
              </>
            )}
            {past
              ? snapshot &&
                canWrite && (
                  <Button disabled={locked} onClick={() => confirm('restore')}>
                    {pick(['恢复全部语言到草稿', 'Restore all languages to draft'])}
                  </Button>
                )
              : current && (
                  <>
                    {current.reviewedAt && (
                      <Typography.Text>
                        {labels[current.status]} · {formatDateTime(current.reviewedAt)} ·{' '}
                        {current.reviewedBy} {current.note}
                      </Typography.Text>
                    )}
                    {current.status === 'MISSING' && (
                      <Alert
                        type="warning"
                        message={
                          langName +
                          ' · ' +
                          (!fields?.title[language]?.trim()
                            ? pick(['请填写标题', 'Title required'])
                            : pick(['请填写正文', 'Content required']))
                        }
                      />
                    )}
                    {firstBlocked && (
                      <Alert
                        type="info"
                        message={pick([
                          '首次上线请先发布默认语言。',
                          'Publish the default language first.',
                        ])}
                      />
                    )}
                    {canPublish && current.changed && current.status !== 'MISSING' && (
                      <>
                        <Input.TextArea
                          maxLength={200}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder={pick([
                            '审核意见或单页发布说明（选填）',
                            'Review note or page change note (optional)',
                          ])}
                        />
                        {state.requiresConsent && can('page:publish') && (
                          <Checkbox
                            checked={reconsent}
                            onChange={(e) => setReconsent(e.target.checked)}
                          >
                            {pick(['要求重新同意', 'Require renewed consent'])}
                          </Checkbox>
                        )}
                        <Space wrap>
                          <Button disabled={locked} onClick={() => void change('reject')}>
                            {pick(['退回修改', 'Return for changes'])}
                          </Button>
                          <Button
                            disabled={locked || pendingCover}
                            onClick={() => void change('approve')}
                          >
                            {pick(['审核通过', 'Approve'])}
                          </Button>
                          <Button
                            type="primary"
                            disabled={
                              locked ||
                              pendingCover ||
                              firstBlocked ||
                              current.status !== 'APPROVED'
                            }
                            onClick={() => confirm('publish')}
                          >
                            {pick(['仅发布此语言', 'Publish this language only'])}
                          </Button>
                        </Space>
                      </>
                    )}
                  </>
                )}
          </Space>
        </>
      )}
    </Modal>
  );
}
