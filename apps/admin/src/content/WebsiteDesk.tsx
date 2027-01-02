import { useExchangeRates, visibleCurrencyCopy } from '../exchange-rates';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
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
import { designOptions } from '@xmarching/community-ui/website-design';
import { DesignPreview } from './DesignPreview';
import { useContentLocales } from './content';
import { useDailyLeave } from './useDailyLeave';
import { StoryEditor, EventEditor, SectionPreview } from './WebsiteSections';
import {
  fieldLabel,
  groupCounts,
  sections,
  matchesContent,
  pictureLayout,
  websiteDraft,
  changedField,
  websitePayload,
  websiteScope,
  websiteDefaults,
  storyLimitBytes,
  storyBytes,
  publicationMatches,
  type WebsiteDeskProps,
  type Field,
  type Value,
} from './website-fields';
import './WebsiteDesk.css';

const WebsiteAgent =
  import.meta.env.VITE_AGENT_WORKSPACE === 'true'
    ? lazy(() => import('./WebsiteAgent').then(({ WebsiteAgent }) => ({ default: WebsiteAgent })))
    : null;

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
      <summary className="xm-disclosure">{pick(['查看图片引用', 'Image references'])}</summary>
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
  if (!value || value.reset) value = field.fallback;
  if (field.group === 'design')
    return <DesignPreview slot={field.slot} value={value?.text ?? field.original} />;
  if (value && (value.nodes || field.slot === 'home.partnerEvent'))
    return <SectionPreview field={field} compact={compact} value={value} />;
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

export function WebsiteDesk({ startAgent, focus, initialGroup, initialQuery }: WebsiteDeskProps) {
  const { pick, locale: ui } = useI18n();
  const { message } = App.useApp();
  const cache = useQueryClient();
  const { locales, defaultLocale, loading } = useContentLocales();
  const preset = focus || initialGroup !== undefined || initialQuery !== undefined;
  const [filter, update, owner] = useListReturn(
    'daily:website',
    {
      ...initialFilter,
      group: focus ? '' : (initialGroup ?? initialFilter.group),
      kind: focus === 'drafts' ? 'draft' : 'all',
      q: focus ? '' : (initialQuery ?? ''),
    },
    !preset,
  );
  const [selected, select] = useState<Selection>();
  const [agent, showAgent] = useState<string | undefined>(startAgent ? 'initial' : undefined);
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (agent || !startAgent || params.get('part') !== 'agent') return;
    const next = new URLSearchParams(params);
    next.delete('part');
    setParams(next, { replace: true });
  }, [agent, startAgent, params, setParams]);
  const { can } = useAuth();
  // Keep both reads and writes on the language the editor actually opened.
  const locale =
    selected?.locale ?? (locales.some((l) => l.code === filter.lang) ? filter.lang : defaultLocale);
  const ready = locales.some((l) => l.isDefault) && locales.some((l) => l.code === locale);
  const queryKey = ['website-content', owner, locale];
  const readRows = () =>
    call(() =>
      client.GET('/api/admin/v1/website-content/{locale}', { params: { path: { locale } } }),
    );
  const readDefaults = () =>
    call(() => client.GET('/api/v1/site', { params: { query: { lang: locale } } }));
  const readChoices = () =>
    call(() =>
      client.GET('/api/admin/v1/website-content/{locale}/partner-events', {
        params: { path: { locale } },
      }),
    );
  const list = useQuery({
    queryKey,
    enabled: ready,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: readRows,
  });
  const site = useQuery({
    queryKey: ['website-site', owner, locale],
    enabled:
      ready &&
      focus !== 'story' &&
      focus !== 'partners' &&
      !!list.data?.some((f) => f.slot === 'meta.title'),
    gcTime: 0,
    queryFn: readDefaults,
  });
  const events = useQuery({
    queryKey: ['website-partner-events', owner, locale],
    enabled: ready && focus !== 'story',
    gcTime: 0,
    queryFn: readChoices,
  });
  const decorate = (rows: Field[]) => websiteDefaults(rows, site.data, events.data);
  const exchangeRates = useExchangeRates();
  const fields = websiteScope(decorate(list.data ?? []), focus).filter((field) =>
    visibleCurrencyCopy(field.slot, exchangeRates),
  );
  const groups = groupCounts(fields);
  const section = (key: string) =>
    ui === 'zh-CN' ? (sections[key] ?? key) : key === 'design' ? 'Website design' : key;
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
  const batchKey = JSON.stringify([owner, locale, focus]);
  const canAgent = ready && (can('setting:content') || can('setting:write'));
  const offerAgent = canAgent && !list.isError;
  const freshFields = async () => {
    const rows = await readRows();
    const defaults = site.isEnabled ? await readDefaults() : undefined;
    const choices = events.isEnabled ? await readChoices() : undefined;
    if (cache.getQueryState(queryKey)) {
      cache.setQueryData(queryKey, rows);
      if (defaults) cache.setQueryData(['website-site', owner, locale], defaults);
      if (choices) cache.setQueryData(['website-partner-events', owner, locale], choices);
    }
    return websiteDefaults(rows, defaults, choices);
  };
  const reload = async () => {
    const { data } = await list.refetch({ throwOnError: true });
    const next = decorate(data ?? []).find((f) => f.slot === selected?.field.slot);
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
      title={
        focus === 'story'
          ? pick(['联盟故事', 'Alliance story'])
          : focus === 'partners'
            ? pick(['合作与交流', 'Collaborations'])
            : pick(['官网图文', 'Website content'])
      }
      extra={
        <a href={webUrl(locale, paths[filter.group] ?? '')} target="_blank" rel="noreferrer">
          {pick(['查看官网 ↗', 'View website ↗'])}
        </a>
      }
    >
      <p className="wc-note">
        {focus === 'drafts'
          ? pick([
              '按内容语言核对待发布位置。语言切换后，数量和列表随之更新。',
              'Review pending positions by language. Switch the language to refresh the list and count.',
            ])
          : focus === 'story'
            ? pick([
                '首页和关于页分别发布。选择「节点与顺序」新增节点、调整顺序，或单独修改主标题和英文副标。',
                'Publish each page separately. Open a timeline to add or reorder nodes, or edit a heading or caption.',
              ])
            : focus === 'partners'
              ? pick([
                  '选择关联赛事可更换合作区的赛事卡片。合作伙伴的标志与链接在合作伙伴列表维护。',
                  'Select a linked event for the homepage. Manage partner logos and links in the partner list.',
                ])
              : pick([
                  '按页面和语言查找文案或图片。保存草稿后，发布人员可逐项核对并发布。首页主图、轮播和赛事资料在各自的编辑页维护。',
                  'Find text or images by page and language. Publishers review and publish saved drafts individually. Use the dedicated editors for hero images, carousels and events.',
                ])}
      </p>
      {site.isError && (
        <Alert
          type="warning"
          message={pick([
            '站点默认值加载失败，当前预览仅含位置设置与原稿。',
            'Site defaults unavailable. Showing overrides and originals only.',
          ])}
          action={<Button onClick={() => void site.refetch()}>{pick(['重试', 'Retry'])}</Button>}
        />
      )}
      {events.isError && (
        <Alert
          type="warning"
          message={pick(['关联赛事列表加载失败', 'Could not load linked events'])}
          action={<Button onClick={() => void events.refetch()}>{pick(['重试', 'Retry'])}</Button>}
        />
      )}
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
        {fields.some((f) => f.group === 'design') && filter.group !== 'design' && (
          <Button type="link" onClick={() => set({ group: 'design', q: '', kind: 'all' })}>
            {pick(['网站设计', 'Website design'])}
          </Button>
        )}
        {WebsiteAgent && offerAgent && (
          <Button
            disabled={
              !!selected || list.isFetching || site.isFetching || events.isFetching || !shown.length
            }
            onClick={() => showAgent(batchKey)}
          >
            {pick(['Agent 批量改稿', 'Agent draft review'])}
          </Button>
        )}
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
          {focus === 'story' || focus === 'partners'
            ? pick(['待发布', 'Drafts'])
            : pick(['全部待发布', 'All drafts'])}{' '}
          · {drafts}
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
              disabled={
                !ready ||
                (site.isPending &&
                  site.isFetching &&
                  (f.group === 'meta' || f.slot.endsWith('.logo'))) ||
                (events.isFetching && f.slot === 'home.partnerEvent')
              }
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
                      : f.fallback
                        ? pick(['默认', 'Default'])
                        : pick(['原稿', 'Original'])}
                </Tag>
              </div>
              <strong title={fieldLabel(f)}>{fieldLabel(f)}</strong>
              <Preview field={f} value={f.draft ?? f.live} compact />
              <small>
                {f.legacy && pick(['旧版节点 · ', 'Legacy node · '])}
                {f.slot}
              </small>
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
      {WebsiteAgent &&
        (agent === batchKey || agent === 'initial') &&
        canAgent &&
        !!list.data &&
        !(site.isPending && site.isFetching) &&
        !(events.isPending && events.isFetching) && (
          <Suspense fallback={<p role="status">{pick(['正在打开…', 'Opening…'])}</p>}>
            <WebsiteAgent
              key={batchKey}
              fields={shown}
              full={can('setting:write')}
              owner={owner}
              locale={locale}
              refresh={freshFields}
              close={() => showAgent(undefined)}
              Preview={Preview}
            />
          </Suspense>
        )}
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
          updated={(next, published) => {
            const decorated = decorate(
              (list.data ?? []).map((f) => (f.slot === next.slot ? next : f)),
            ).find((f) => f.slot === next.slot);
            select({ field: decorated ?? next, locale: selected.locale });
            cache.setQueryData<Field[]>(queryKey, (current) =>
              current?.map((f) => (f.slot === next.slot ? next : f)),
            );
            void list.refetch().then(({ data, isError }) => {
              if (!published) return;
              const saved = data?.find((row) => row.slot === next.slot);
              const label =
                selected.locale + ' · ' + fieldLabel(next) + ' · v' + (selected.field.version + 1);
              if (isError || !saved)
                message.warning(
                  label +
                    pick([
                      ' 已发布，暂无法回读，请稍后刷新。',
                      ' published. Reload later to verify.',
                    ]),
                );
              else if (!publicationMatches(selected.field, saved))
                message.warning(
                  label +
                    pick([
                      ' 回读内容与发布时不一致，请重新载入核对。',
                      ' differs from the latest record. Reload to verify.',
                    ]),
                );
              else if (selected.field.overridden)
                message.success(
                  label +
                    pick([
                      ' 旧版已发布，当前页面仍使用整组故事节点。',
                      ' legacy text published. The timeline takes priority.',
                    ]),
                );
              else
                message.success(
                  label +
                    pick([
                      ' 已回读发布版本，请打开官网查看。',
                      ' publication verified. Open the website to check it.',
                    ]),
                );
            });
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
  updated: (next: Field, published: boolean) => void;
  reload: () => Promise<void>;
}) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message, modal } = App.useApp();
  const path = { locale, slot: field.slot };
  const editable = can('setting:write') || can('setting:content');
  const publish = can('setting:write') || can('website:publish');
  const [draft, change] = useState(() => websiteDraft(field));
  const { text, image, alt, nodes, eventId } = draft;
  const partner = field.slot === 'home.partnerEvent';
  const options = designOptions(field.slot);
  const oversized = !!nodes && storyBytes(nodes) > storyLimitBytes;
  const fallbackLabel = field.fallback ? pick(['默认内容', 'Default']) : pick(['原稿', 'Original']);
  const [uploading, setUploading] = useState(false),
    [busy, setBusy] = useState(false),
    [fault, setFault] = useState(''),
    [stale, setStale] = useState(false);
  const dirty = changedField(field, draft);
  const missingEvent =
    !!field.draft?.eventId && !field.events?.some((e) => e.id === field.draft?.eventId);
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
    if (action === 'save' && oversized) return;
    if (locked || (action === 'publish' ? !publish || dirty || !field.draft : !editable)) return;
    if (action === 'save' && field.aspect && !image?.id) {
      setFault(pick(['请上传图片，或选择恢复原稿。', 'Choose an image or restore the original.']));
      return;
    }
    if (
      action === 'save' &&
      nodes?.some((n) => !/^(?:\d{4})?$/.test(n.year) || !n.title.trim() || !n.text.trim())
    ) {
      setFault(
        pick([
          '请填写每个节点的标题和正文。年份为四位数字或留空。',
          'Enter a title and body for each node. Use four digits for years or leave blank.',
        ]),
      );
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
      if (action !== 'publish')
        message.success(
          action === 'discard'
            ? pick(['草稿已放弃', 'Draft discarded'])
            : pick(['已保存草稿，官网内容未变', 'Draft saved. The website is unchanged.']),
        );
      updated(next, action === 'publish');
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
    ? nodes
      ? { nodes }
      : eventId
        ? { eventId }
        : field.aspect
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
              disabled={!dirty || locked || oversized}
              onClick={() => void save('save')}
            >
              {pick(['保存草稿', 'Save draft'])}
            </Button>
          )}
          {publish && (
            <Button
              type="primary"
              disabled={
                !field.draft ||
                dirty ||
                locked ||
                missingEvent ||
                !!(field.draft.fileId && !field.draft.url)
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
              confirm(
                'reset',
                pick([
                  '将草稿恢复为' + fallbackLabel + '？',
                  'Restore draft to ' + fallbackLabel + '?',
                ]),
              )
            }
          >
            {pick(['恢复' + fallbackLabel + '为草稿', 'Use ' + fallbackLabel + ' as draft'])}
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
                  copyable={{
                    text: nodes
                      ? JSON.stringify(nodes)
                      : eventId || (field.aspect ? [image?.id, alt].join('\n') : text),
                  }}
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
      {oversized && (
        <Alert
          type="error"
          message={pick([
            '故事节点合计超过 96 KiB，请缩短部分文案后再保存。',
            'Story nodes exceed 96 KiB. Shorten the text before saving.',
          ])}
        />
      )}
      {missingEvent && !dirty && (
        <Alert
          type="warning"
          message={pick([
            '无法确认草稿中的赛事仍可公开查看，暂不能发布。请更换赛事或关闭窗口后重试。',
            'The draft event could not be verified. Select another event or reopen this editor before publishing.',
          ])}
        />
      )}
      {nodes && (
        <Alert
          type="info"
          message={pick([
            '按列表顺序展示，整组发布只影响本页当前语言。恢复默认内容将使用旧版五个节点及其已发布文案。',
            'Publish this ordered list for this page and language. Reset to reuse the five original positions and their published edits.',
          ])}
        />
      )}
      {field.legacy && (
        <Alert
          type="warning"
          message={
            field.overridden
              ? pick([
                  '整组故事节点已发布，此旧版文案暂不显示。请编辑「节点与顺序」。',
                  'A published timeline hides this legacy text. Edit the timeline instead.',
                ])
              : pick([
                  '旧版节点将随整组故事发布而隐藏。',
                  'This legacy position is hidden once a timeline is published.',
                ])
          }
        />
      )}
      {partner && (
        <Alert
          type="info"
          message={pick([
            '指定公开赛事后可跨赛季展示，包括津宝 2026。津宝使用专属协办说明，其他赛事使用赛事摘要。未指定或赛事失效时仅在当季或近期赛事中查找津宝 2026。',
            'Select any public event, including Jinbao 2026, to show it across seasons. Jinbao uses its own credit. Other events use their summary. The default or an unavailable selection only looks for Jinbao in the current season or upcoming events.',
          ])}
        />
      )}
      {field.slot === 'home.jinbaoRole' && (
        <Alert
          type="info"
          message={pick([
            '仅在合作与交流展示津宝 2026 时生效。',
            'Shown only for Jinbao 2026 in Collaborations.',
          ])}
        />
      )}
      {(field.slot.endsWith('.logo') ||
        ['meta.title', 'meta.description', 'image.meta.favicon'].includes(field.slot)) && (
        <Alert
          type="info"
          message={pick([
            '当前位置自定义内容优先。未自定义时沿用站点设置，站点设置为空则使用官网原稿。',
            'An override takes priority here, followed by site settings and the original.',
          ])}
        />
      )}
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
                  : fallbackLabel}
            </h3>
            <Preview field={field} value={current} owner={owner} />
          </div>
        )}
      </div>
      {field.live && (dirty || field.draft) && (
        <details className="wc-revision">
          <summary className="xm-disclosure">
            {pick(['查看' + fallbackLabel, 'View ' + fallbackLabel])}
          </summary>
          <Preview field={field} />
        </details>
      )}
      {editable && (
        <fieldset className="wc-input" disabled={locked}>
          <legend>{pick(['编辑内容', 'Edit content'])}</legend>
          {options ? (
            <label>
              {field.label}
              <Select
                className="wc-design-select"
                disabled={locked}
                aria-label={field.label}
                value={text}
                options={options.map((o) => ({ value: o.value, label: pick(o.label) }))}
                onChange={(text) => change({ ...draft, text })}
              />
            </label>
          ) : nodes ? (
            <StoryEditor
              nodes={nodes}
              disabled={locked}
              change={(nodes) => change({ ...draft, nodes })}
            />
          ) : partner ? (
            <EventEditor
              field={field}
              locale={locale}
              disabled={locked}
              eventId={eventId}
              change={(eventId) => change({ ...draft, eventId })}
            />
          ) : field.aspect ? (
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
          <summary className="xm-disclosure">
            v{r.version} · {new Date(r.publishedAt).toLocaleString()}{' '}
            {r.value.reset ? fallbackLabel : ''}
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
