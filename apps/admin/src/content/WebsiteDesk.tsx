import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Drawer,
  Empty,
  Input,
  Pagination,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd';
import { ApiError, type Schemas } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { webUrl, WEB_ORIGIN } from '../config';
import { useListReturn, useReturnRow } from '../useListReturn';
import { ImageUpload } from './ImageUpload';
import { useContentLocales } from './content';
import { useDailyLeave } from './useDailyLeave';
import {
  fieldLabel,
  groupCounts,
  sections,
  matchesContent,
  pictureLayout,
  websiteDraft,
  changedField,
  websitePayload,
  type Field,
  type Value,
} from './website-fields';
import './WebsiteDesk.css';

type Payload = Schemas['WebsiteWriteDto'];
type Selection = { field: Field; locale: string };
const pageSize = 12;
const paths: Record<string, string> = {
  about: '/about',
  education: '/education',
  learning: '/learning',
  event: '/season',
  experts: '/experts',
  community: '/community',
  review: '/review',
  shop: '/shop',
  search: '/search',
};
const initialFilter = {
  group: 'home',
  kind: 'all',
  page: 1,
  q: '',
  lang: '',
  anchor: undefined as string | undefined,
};

function ImageReferences({ owner, fileId }: { owner: string; fileId: string }) {
  const { pick } = useI18n();
  const [open, setOpen] = useState(false);
  const refs = useQuery({
    queryKey: ['website-references', owner, fileId],
    enabled: open,
    gcTime: 0,
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/website-content/files/{fileId}/references', {
          params: { path: { fileId } },
        }),
      ),
  });
  return (
    <details className="wc-revision" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{pick(['查看图片引用', 'Image references'])}</summary>
      <Typography.Text copyable>{fileId}</Typography.Text>
      {refs.isFetching ? (
        <p>{pick(['正在查询…', 'Loading…'])}</p>
      ) : refs.isError ? (
        <Alert type="error" message={refs.error.message} />
      ) : (
        refs.data?.map((row) => (
          <p key={row.locale + row.slot}>
            {row.locale} · {row.label}
            <br />
            <small>{row.slot}</small>
            <br />
            {row.live && <Tag color="green">{pick(['已发布', 'Published'])}</Tag>}
            {row.draft && <Tag color="gold">{pick(['待发布', 'Draft'])}</Tag>}
            {!!row.historyVersions.length &&
              pick(['发布记录', 'History']) + ' v' + row.historyVersions.join(', v')}
          </p>
        ))
      )}
      {refs.data?.length === 0 && <p>{pick(['无可见引用', 'No visible references'])}</p>}
    </details>
  );
}

function Preview({
  field,
  value,
  compact = false,
  owner,
}: {
  field: Field;
  value?: Value;
  compact?: boolean;
  owner?: string;
}) {
  const { pick } = useI18n();
  const [failed, setFailed] = useState<string>();
  if (compact && !field.aspect && !value && fieldLabel(field).endsWith(field.original)) return null;
  if (!field.aspect) return <div className="wc-copy">{value?.text ?? field.original}</div>;
  const image = value && !value.reset ? value.url : WEB_ORIGIN + field.original;
  const { aspect, fit } = pictureLayout(field);
  const [width, height] = aspect!.split('/').map(Number);
  const limit = compact ? 150 : 300;
  return (
    <div className="wc-picture">
      {image && image !== failed ? (
        <div
          className="wc-photo"
          style={{ aspectRatio: aspect, maxWidth: (limit * width) / height }}
        >
          <img
            loading={compact ? 'lazy' : 'eager'}
            src={image}
            alt={value?.alt || field.label}
            style={{ objectFit: fit }}
            onError={() => setFailed(image)}
          />
        </div>
      ) : (
        <Tag color="warning">{pick(['图片不可用', 'Image unavailable'])}</Tag>
      )}
      {(!compact || value?.alt) && (
        <span className="wc-alt">
          {pick(['图片说明', 'Image description'])} ·{' '}
          {value?.alt || pick(['沿用官网默认说明', 'Website default'])}
        </span>
      )}
      {owner && value?.fileId && <ImageReferences owner={owner} fileId={value.fileId} />}
    </div>
  );
}

export function WebsiteDesk() {
  const { pick, locale: ui } = useI18n();
  const cache = useQueryClient();
  const { locales, defaultLocale, loading } = useContentLocales();
  const [filter, update, owner] = useListReturn('daily:website', initialFilter);
  const [selected, select] = useState<Selection>();
  // Keep both reads and writes on the language the editor actually opened.
  const locale =
    selected?.locale ?? (locales.some((l) => l.code === filter.lang) ? filter.lang : defaultLocale);
  const ready = locales.some((l) => l.isDefault) && locales.some((l) => l.code === locale);
  const queryKey = ['website-content', owner, locale];
  const list = useQuery({
    queryKey,
    enabled: ready,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/website-content/{locale}', { params: { path: { locale } } }),
      ),
  });
  const fields = list.data ?? [];
  const groups = groupCounts(fields);
  const section = (key: string) => (ui === 'zh-CN' ? (sections[key] ?? key) : key);
  const matches = fields.filter((f) => matchesContent(f, filter.q, filter.kind));
  const shown = filter.group ? matches.filter((f) => f.group === filter.group) : matches;
  const page = Math.min(Math.max(1, Math.ceil(shown.length / pageSize)), filter.page);
  const returnRef = useReturnRow(
    owner + ':website:' + locale,
    filter.anchor,
    !!list.data && !list.isFetching,
  );
  const set = (part: Partial<typeof filter>) =>
    update((current) => ({ ...current, page: 1, anchor: undefined, ...part }));
  const drafts = fields.filter((f) => f.draft).length;
  const reload = async () => {
    const { data } = await list.refetch({ throwOnError: true });
    const next = data?.find((f) => f.slot === selected?.field.slot);
    if (!next)
      throw new Error(
        pick([
          '此位置已不可用，请关闭后重新选择。',
          'Position unavailable. Close and choose again.',
        ]),
      );
    select({ field: next, locale });
  };
  return (
    <Card
      className="wc-desk"
      loading={loading || (ready && list.isPending)}
      title={pick(['官网图文', 'Website content'])}
      extra={
        <a href={webUrl(locale, paths[filter.group] ?? '')} target="_blank" rel="noreferrer">
          {pick(['查看官网 ↗', 'View website ↗'])}
        </a>
      }
    >
      <p className="wc-note">
        {pick([
          '按页面和语言查找文案或图片。保存草稿后，发布人员可逐项核对并发布。首页主图、轮播和赛事资料在各自的编辑页维护。',
          'Find text or images by page and language. Publishers review and publish saved drafts individually. Use the dedicated editors for hero images, carousels and events.',
        ])}
      </p>
      {(!ready || list.isError) && (
        <Alert
          type="error"
          message={list.error?.message ?? pick(['语言清单不可用', 'Languages unavailable'])}
          action={
            <Button
              onClick={() =>
                void (ready
                  ? list.refetch()
                  : cache.invalidateQueries({ queryKey: ['content-locales'] }))
              }
            >
              {pick(['重试', 'Retry'])}
            </Button>
          }
        />
      )}
      <div className="wc-controls">
        <Select
          aria-label={pick(['页面', 'Area'])}
          disabled={!ready || !!selected}
          showSearch
          value={filter.group}
          filterOption={(text, option) =>
            [option?.label, option?.value]
              .join(' ')
              .toLowerCase()
              .includes(text.trim().toLowerCase())
          }
          onChange={(group) => set({ group })}
          options={[
            { value: '', label: pick(['所有页面', 'All areas']) + ' · ' + fields.length },
            ...groups.map(([g, n]) => ({ value: g, label: section(g) + ' · ' + n })),
          ]}
        />
        <Select
          aria-label={pick(['内容语言', 'Content language'])}
          disabled={!ready || !!selected}
          value={locale}
          onChange={(lang) => set({ lang })}
          options={locales.map((l) => ({ value: l.code, label: l.name }))}
        />
        <Select
          aria-label={pick(['筛选图文', 'Filter content'])}
          value={filter.kind}
          onChange={(kind) => set({ kind })}
          options={[
            { value: 'all', label: pick(['全部图文', 'All content']) },
            { value: 'image', label: pick(['仅图片', 'Images']) },
            { value: 'text', label: pick(['仅文案', 'Text']) },
            { value: 'original', label: pick(['仅原稿', 'Originals only']) },
            { value: 'draft', label: pick(['待发布', 'In review']) },
            { value: 'live', label: pick(['已自定义', 'Published changes']) },
          ]}
        />
        <Input
          allowClear
          value={filter.q}
          maxLength={200}
          aria-label={pick(['搜索官网图文', 'Search website content'])}
          placeholder={pick([
            '查找原稿、现有内容、位置或文件编号',
            'Find original, current text, position or file ID',
          ])}
          onChange={(e) => set({ q: e.target.value })}
        />
      </div>
      <div className="wc-overview">
        <span role="status">
          {shown.length} {pick(['个位置', 'positions'])}
        </span>
        {filter.group && filter.q.trim() && matches.length > shown.length && (
          <Button type="link" onClick={() => set({ group: '' })}>
            {pick(['查看所有页面', 'Search all areas'])} · {matches.length}
          </Button>
        )}
        {(filter.q || filter.kind !== 'all') && (
          <Button type="link" onClick={() => set({ kind: 'all', q: '' })}>
            {pick(['清除筛选', 'Clear filters'])}
          </Button>
        )}
        <Button type="link" onClick={() => set({ kind: 'draft', group: '', q: '' })}>
          {pick(['全部待发布', 'All drafts'])} · {drafts}
        </Button>
      </div>
      {list.data && shown.length === 0 ? (
        <Empty description={pick(['没有匹配的图文', 'No matching content'])} />
      ) : (
        <div className="wc-grid" ref={returnRef}>
          {shown.slice((page - 1) * pageSize, page * pageSize).map((f) => (
            <button
              type="button"
              className="wc-slot"
              key={f.slot}
              data-row-key={f.slot}
              disabled={!ready}
              onClick={() => {
                set({ page, anchor: f.slot });
                select({ field: f, locale });
              }}
            >
              <div className="wc-slot-label">
                <span>{section(f.group)}</span>
                <Tag color={f.draft ? 'gold' : f.live ? 'green' : 'default'}>
                  {f.draft
                    ? pick(['待发布', 'Draft'])
                    : f.live
                      ? pick(['已自定义', 'Published'])
                      : pick(['原稿', 'Original'])}
                </Tag>
              </div>
              <strong title={fieldLabel(f)}>{fieldLabel(f)}</strong>
              <Preview field={f} value={f.draft ?? f.live} compact />
              <small>{f.slot}</small>
            </button>
          ))}
        </div>
      )}
      <Pagination
        current={page}
        pageSize={pageSize}
        total={shown.length}
        hideOnSinglePage
        showLessItems
        showSizeChanger={false}
        onChange={(page) => set({ page })}
      />
      {selected && (
        <WebsiteEditor
          key={JSON.stringify([
            owner,
            selected.locale,
            selected.field.slot,
            selected.field.version,
          ])}
          {...selected}
          owner={owner}
          available={ready}
          close={() => select(undefined)}
          reload={reload}
          updated={(next) => {
            select({ field: next, locale: selected.locale });
            cache.setQueryData<Field[]>(queryKey, (current) =>
              current?.map((f) => (f.slot === next.slot ? next : f)),
            );
            void list.refetch();
          }}
        />
      )}
    </Card>
  );
}

function WebsiteEditor({
  field,
  locale,
  owner,
  available,
  close,
  updated,
  reload,
}: Selection & {
  owner: string;
  available: boolean;
  close: () => void;
  updated: (next: Field) => void;
  reload: () => Promise<void>;
}) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message, modal } = App.useApp();
  const path = { locale, slot: field.slot };
  const editable = can('setting:write') || can('setting:content');
  const publish = can('setting:write') || can('website:publish');
  const [draft, change] = useState(() => websiteDraft(field));
  const { text, image, alt } = draft;
  const [uploading, setUploading] = useState(false),
    [busy, setBusy] = useState(false),
    [fault, setFault] = useState(''),
    [stale, setStale] = useState(false);
  const dirty = changedField(field, draft);
  const blocked = busy || uploading;
  const locked = blocked || stale || !available;
  useDailyLeave(dirty, blocked);
  const history = useQuery({
    queryKey: ['website-history', owner, path, field.version],
    enabled: available,
    gcTime: 0,
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/website-content/{locale}/{slot}/history', { params: { path } }),
      ),
  });
  const askClose = () => {
    if (blocked) return;
    if (!dirty) close();
    else
      modal.confirm({
        title: pick(['放弃未保存的更改？', 'Discard unsaved changes?']),
        cancelText: pick(['继续编辑', 'Keep editing']),
        onOk: close,
      });
  };
  const refresh = async () => {
    setBusy(true);
    try {
      await reload();
    } catch (error) {
      setFault(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const save = async (action: Payload['action'], revisionId?: string) => {
    if (locked || (action === 'publish' ? !publish || dirty || !field.draft : !editable)) return;
    if (action === 'save' && field.aspect && !image?.id) {
      setFault(pick(['请上传图片，或选择恢复原稿。', 'Choose an image or restore the original.']));
      return;
    }
    const body: Payload =
      action === 'save' ? websitePayload(field, draft) : { action, version: field.version };
    if (action === 'restore') body.revisionId = revisionId;
    setBusy(true);
    setFault('');
    try {
      const next = await call(() =>
        client.PUT('/api/admin/v1/website-content/{locale}/{slot}', { params: { path }, body }),
      );
      message.success(
        action === 'publish'
          ? pick(['本位置已发布', 'Position published'])
          : action === 'discard'
            ? pick(['草稿已放弃', 'Draft discarded'])
            : pick(['已保存草稿，官网内容未变', 'Draft saved. The website is unchanged.']),
      );
      updated(next);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') setStale(true);
      else {
        const details =
          error instanceof ApiError && Array.isArray(error.details)
            ? error.details[0]?.message
            : null;
        setFault(String(details ?? (error instanceof Error ? error.message : error)));
      }
    } finally {
      setBusy(false);
    }
  };
  const confirm = (action: Payload['action'], title: string, revision?: string) =>
    modal.confirm({
      title,
      content: (
        <div className="wc-confirm">
          <p>
            {locale} · {fieldLabel(field)} · v{field.version}
          </p>
          {dirty && (
            <Alert
              type="warning"
              message={pick(['此操作将放弃未保存的修改。', 'This discards your unsaved edits.'])}
            />
          )}
          <Preview
            field={field}
            value={
              action === 'publish'
                ? field.draft
                : action === 'reset'
                  ? undefined
                  : action === 'restore'
                    ? history.data?.find((x) => x.id === revision)?.value
                    : field.live
            }
          />
        </div>
      ),
      onOk: () => save(action, revision),
    });
  const layout = pictureLayout(field);
  const current = dirty
    ? field.aspect
      ? { url: image?.url ?? undefined, alt }
      : { text }
    : field.draft;
  return (
    <Drawer
      rootClassName="wc-editor"
      open
      width="min(720px, 100vw)"
      title={fieldLabel(field)}
      onClose={askClose}
      maskClosable={!blocked}
      keyboard={!blocked}
      footer={
        <Space wrap>
          <Button disabled={blocked} onClick={askClose}>
            {pick(['关闭', 'Close'])}
          </Button>
          {editable && (
            <Button
              type="primary"
              loading={busy}
              disabled={!dirty || locked}
              onClick={() => void save('save')}
            >
              {pick(['保存草稿', 'Save draft'])}
            </Button>
          )}
          {publish && (
            <Button
              type="primary"
              disabled={
                !field.draft || dirty || locked || !!(field.draft.fileId && !field.draft.url)
              }
              onClick={() =>
                confirm(
                  'publish',
                  pick(['发布这个位置的当前语言？', 'Publish this position for this language?']),
                )
              }
            >
              {pick(['核对并发布', 'Review & publish'])}
            </Button>
          )}
          {editable && field.draft && (
            <Button
              disabled={locked}
              onClick={() => confirm('discard', pick(['放弃草稿？', 'Discard draft?']))}
            >
              {pick(['放弃草稿', 'Discard draft'])}
            </Button>
          )}
        </Space>
      }
    >
      <div className="wc-overview">
        <span>
          {locale} · {field.slot} · v{field.version}
        </span>
        {editable && !!(field.live || field.draft) && !field.draft?.reset && (
          <Button
            disabled={locked}
            onClick={() =>
              confirm('reset', pick(['用原稿替换当前草稿？', 'Replace draft with original?']))
            }
          >
            {pick(['恢复原稿为草稿', 'Use original as draft'])}
          </Button>
        )}
      </div>
      {!available && (
        <Alert
          type="error"
          message={pick([
            '此语言已不可用。请先复制需要保留的内容，再关闭窗口。',
            'Language unavailable. Copy edits before closing.',
          ])}
        />
      )}
      {stale && (
        <Alert
          type="warning"
          showIcon
          message={pick([
            '其他人已保存新版本。请先复制需要保留的内容，再重新载入。',
            'Someone saved a newer version. Copy your edits before reloading.',
          ])}
          description={
            <Space wrap>
              {dirty && (
                <Typography.Text
                  copyable={{ text: field.aspect ? [image?.id, alt].join('\n') : text }}
                >
                  {field.aspect
                    ? pick(['复制图片编号和说明', 'Copy image ID and description'])
                    : pick(['复制未保存文案', 'Copy unsaved text'])}
                </Typography.Text>
              )}
              <Button
                disabled={blocked || !available}
                onClick={() => {
                  if (!dirty) void refresh();
                  else
                    modal.confirm({
                      title: pick([
                        '放弃未保存的修改，读取最新版本？',
                        'Discard unsaved edits and load the latest version?',
                      ]),
                      onOk: refresh,
                    });
                }}
              >
                {pick(['重新载入', 'Reload'])}
              </Button>
            </Space>
          }
        />
      )}
      {fault && <Alert type="error" message={fault} />}
      {field.slot === 'image.home.defaultScene' && (
        <Alert
          type="info"
          message={pick([
            '仅在未设置首页主图或主图失效时显示。请保留原构图和人物点位。换构图请到「首页主图」重新标定。',
            'Fallback only. Keep the original framing and performer positions. Use the hero editor to calibrate a new composition.',
          ])}
        />
      )}
      {(field.slot.startsWith('captions.') || field.slot.startsWith('home.tileEn.')) && (
        <Alert
          type="info"
          message={pick([
            '英文副标在英文页面隐藏，标题相同时也会隐藏。',
            'Captions are hidden on English pages and when identical to the title.',
          ])}
        />
      )}
      <div className="wc-comparison">
        <div>
          <h3>{pick(['官网当前内容', 'Published'])}</h3>
          <Preview field={field} value={field.live} owner={owner} />
        </div>
        {(dirty || field.draft || field.live) && (
          <div>
            <h3>
              {dirty
                ? pick(['未保存预览', 'Unsaved preview'])
                : field.draft
                  ? pick(['待发布', 'Draft'])
                  : pick(['原稿', 'Original'])}
            </h3>
            <Preview field={field} value={current} owner={owner} />
          </div>
        )}
      </div>
      {field.live && (dirty || field.draft) && (
        <details className="wc-revision">
          <summary>{pick(['查看原稿', 'View original'])}</summary>
          <Preview field={field} />
        </details>
      )}
      {editable && (
        <fieldset className="wc-input" disabled={locked}>
          <legend>{pick(['编辑内容', 'Edit content'])}</legend>
          {field.aspect ? (
            <>
              <ImageUpload
                value={image}
                onChange={(image) => change({ ...draft, image })}
                onBusy={setUploading}
                purpose="CONTENT_IMAGE"
                options={{ ratio: layout.ratio }}
                hint={
                  layout.aspect +
                  ' · ' +
                  (layout.fit === 'cover'
                    ? pick(['居中裁切，请核对边缘', 'Center crop. Check the edges.'])
                    : pick(['完整显示', 'Full image']))
                }
              />
              <label>
                {pick(['图片说明', 'Image description'])}
                <Input
                  value={alt}
                  onChange={(e) => change({ ...draft, alt: e.target.value })}
                  maxLength={160}
                  showCount
                />
              </label>
            </>
          ) : (
            <>
              <Input.TextArea
                value={text}
                aria-label={field.label}
                autoSize={{ minRows: 3, maxRows: 10 }}
                showCount
                maxLength={Math.min(3000, Math.max(120, field.original.length * 4))}
                onChange={(e) => change({ ...draft, text: e.target.value })}
              />
              {field.original.includes('{') && (
                <p>
                  {pick([
                    '请完整保留大括号内的变量。',
                    'Keep every placeholder, including braces.',
                  ])}
                </p>
              )}
            </>
          )}
        </fieldset>
      )}
      <h3>{pick(['发布记录', 'Publication history'])}</h3>
      {history.isError && <Alert type="error" message={history.error.message} />}
      {history.data?.length === 0 && (
        <p>{pick(['尚未发布自定义版本。', 'No custom version published yet.'])}</p>
      )}
      {history.data?.map((r) => (
        <details key={r.id} className="wc-revision">
          <summary>
            v{r.version} · {new Date(r.publishedAt).toLocaleString()}{' '}
            {r.value.reset ? pick(['原稿', 'Original']) : ''}
          </summary>
          <Preview field={field} value={r.value} owner={owner} />
          {editable && (
            <Button
              disabled={locked}
              onClick={() =>
                confirm(
                  'restore',
                  pick(['将此版本载入草稿？', 'Use this revision as the draft?']),
                  r.id,
                )
              }
            >
              {pick(['恢复到草稿', 'Restore to draft'])}
            </Button>
          )}
        </details>
      ))}
    </Drawer>
  );
}
