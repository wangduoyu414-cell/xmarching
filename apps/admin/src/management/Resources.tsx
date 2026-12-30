import { settlementTime } from './settlement-time';
import { editorSchema } from './editor-fields';
import { FilterOutlined, SearchOutlined } from '@ant-design/icons';
import { useResourceLabels, columnRole, UserIdentity } from './resource-overview';
import { useSearchReady } from './option-search';
import { useResourceActivity } from './ResourceLeave';
import { useExchangeRates } from '../exchange-rates';
import { useTableReturn, useReturnRow } from '../useListReturn';
import { navigationOwner, resourceListScope } from '../navigation-memory';
import { useLocation } from 'react-router';
import { TranslationCopy } from './TranslationCopy';
import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { ApiError } from '@xmarching/api-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Descriptions,
  Drawer,
  Form,
  Grid,
  Input,
  Select,
  Space,
  Spin,
  Table,
} from 'antd';
import { useAuth } from '../auth';
import { downloadExport } from '../api';
import { siteQuery } from '../content/content';
import { LanguageSelect } from '../events/EventFields';
import { useI18n, type Bilingual } from '../i18n';
import { initialData, payload, RecordFields, UploadActivity } from './Fields';
import {
  display,
  fieldsFor,
  isRow,
  label,
  money,
  queryFor,
  recordKey,
  request,
  rowsOf,
  supports,
  urlFor,
  type Method,
  type Params,
  type Row,
} from './model';
import type { FieldSchema } from './contract';

export interface Action {
  title: Bilingual;
  route: string;
  method: Method;
  permission: string;
  danger?: boolean;
  allowed?: (row: Row) => boolean;
  prepare?: (row: Row) => Row;
  fields?: string[];
  keys?: (row: Row) => Params;
  result?: boolean;
  idempotent?: boolean;
}
export interface ResourceEditorProps {
  creating: boolean;
  initial: Row;
  close: () => void;
  reload: () => Promise<void>;
}
export interface Resource {
  editor?: ComponentType<ResourceEditorProps>;
  idempotent?: boolean;
  list: string;
  detail?: string;
  columns: string[];
  labels?: Record<string, Bilingual>;
  write?: string;
  publish?: string;
  exports?: string;
  actions?: Action[];
  filters?: string[];
  /** Values filled into a new record, for example the parent course of a lesson. */
  createPreset?: (filters: Params) => Row;
  presentation?: (row: Row) => Row;
  omitEdit?: (row: Row) => string[];
}
export function Money({ amount, currency = 'CNY' }: { amount: number; currency?: string }) {
  const { locale } = useI18n();
  const site = useQuery(siteQuery);
  const unit = site.data?.currencies.find((c) => c.code === currency)?.exponent;
  return <>{money(amount, currency, locale, unit)}</>;
}
export function detailValue(v: unknown, locale: 'zh-CN' | 'en', key = ''): ReactNode {
  if (Array.isArray(v))
    return (
      <ul>
        {v.map((x, i) => (
          <li key={i}>{detailValue(x, locale)}</li>
        ))}
      </ul>
    );
  if (isRow(v)) {
    if (typeof v.amount === 'number' && typeof v.currency === 'string')
      return <Money amount={v.amount} currency={v.currency} />;
    return (
      <dl className="desk-properties">
        {Object.entries(v).map(([k, x]) => (
          <div key={k}>
            <dt>{label(k, locale)}</dt>
            <dd>
              {typeof x === 'number' &&
              typeof v.currency === 'string' &&
              ['paid', 'refund', 'refunds'].includes(k) ? (
                <Money amount={x} currency={v.currency} />
              ) : (
                detailValue(x, locale, k)
              )}
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  if (
    typeof v === 'string' &&
    ['url', 'shareUrl', 'fileUrl'].includes(key) &&
    /^https?:\/\//.test(v)
  )
    return (
      <a href={v} target="_blank" rel="noreferrer">
        {v}
      </a>
    );
  if (typeof v === 'number' && key.endsWith('Base')) return <Money amount={v} />;
  if (typeof v === 'string' && (key === 'paidAt' || key === 'refundedAt')) {
    const time = settlementTime(v);
    if (time) return time + ' (UTC+8)';
  }
  return display(v, locale);
}
export function describe(data: Row, locale: 'zh-CN' | 'en', labels?: Record<string, Bilingual>) {
  return Object.entries(data)
    .filter(
      ([k, v]) => !['translationMeta', 'translationStatus'].includes(k) && v != null && v !== '',
    )
    .map(([k, v]) => ({
      key: k,
      label: labels?.[k]?.[locale === 'zh-CN' ? 0 : 1] ?? label(k, locale),
      children: detailValue(v, locale, k),
    }));
}
function rebaseEdits(previous: unknown, draft: unknown, current: unknown): unknown {
  if (JSON.stringify(previous) === JSON.stringify(draft)) return current;
  if (isRow(previous) && isRow(draft) && isRow(current)) {
    return Object.fromEntries(
      [...new Set([...Object.keys(current), ...Object.keys(draft)])].map((k) => [
        k,
        rebaseEdits(previous[k], draft[k], current[k]),
      ]),
    );
  }
  return draft;
}
export function FormSheet({
  title,
  resource,
  schema,
  initial,
  submit,
  close,
  omit,
  labels,
  children,
  keepResult = false,
  latest,
  beforeSubmit,
  submitLabel,
  cancelLabel,
  danger,
  reviewSummary,
  renderFields,
  hideLanguage,
  initialLanguage = 'zh-CN',
  onEditState,
}: {
  title: string;
  resource?: string;
  schema: FieldSchema;
  initial: Row;
  submit: (v: Row, baseline: Row) => Promise<unknown>;
  close: () => void;
  omit?: string[];
  labels?: Record<string, Bilingual>;
  children?: ReactNode;
  keepResult?: boolean;
  latest?: () => Promise<Row>;
  beforeSubmit?: (draft: Row) => Promise<boolean>;
  submitLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  reviewSummary?: (draft: Row) => ReactNode;
  renderFields?: (draft: Row, update: (draft: Row) => void) => ReactNode;
  hideLanguage?: boolean;
  initialLanguage?: string;
  onEditState?: (state: 'dirty' | 'busy' | 'idle') => void;
}) {
  const { locale, pick } = useI18n(),
    { message } = App.useApp();
  const { modal } = App.useApp();
  const [baseline, setBaseline] = useState(initial);
  const [conflict, setConflict] = useState<Row | null>(null);
  const [uploads, setUploads] = useState(0);
  const busyUpload = useCallback(
    (adding: boolean) => setUploads((n) => Math.max(0, n + (adding ? 1 : -1))),
    [],
  );
  const [draft, setDraft] = useState(initial),
    [language, setLanguage] = useState(initialLanguage),
    [checking, setChecking] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [result, setResult] = useState<unknown>();
  const fields = Object.keys(schema.properties ?? {}).filter(
    (k) => k !== 'version' && !omit?.includes(k),
  );
  const edited =
    result === undefined &&
    draft !== baseline &&
    JSON.stringify(draft) !== JSON.stringify(baseline);
  const editingState = busy || uploads ? 'busy' : edited ? 'dirty' : 'idle';
  useResourceActivity(onEditState ? 'idle' : editingState);
  useEffect(() => {
    onEditState?.(editingState);
    return () => onEditState?.('idle');
  }, [editingState, onEditState]);
  function cancel() {
    if (busy || uploads) return;
    if (!edited) return close();
    modal.confirm({
      title: pick(['放弃未保存的修改？', 'Discard unsaved edits?']),
      okText: pick(['放弃修改', 'Discard']),
      cancelText: pick(['继续编辑', 'Keep editing']),
      onOk: close,
    });
  }
  async function save() {
    if (busy || uploads > 0) return;
    setBusy(true);
    setError('');
    try {
      if (beforeSubmit) {
        setChecking(true);
        if (!(await beforeSubmit(draft))) return;
        setChecking(false);
      }
      const res = await submit(draft, baseline);
      message.success(pick(['操作成功', 'Action completed']));
      if (keepResult && res != null) setResult(res);
      else close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      if (e instanceof ApiError && e.code === 'VERSION_CONFLICT' && latest)
        try {
          setConflict(await latest());
        } catch (err) {
          setError((err as Error).message);
        }
    } finally {
      setChecking(false);
      setBusy(false);
    }
  }
  return (
    <Drawer
      rootClassName="event-sheet"
      open
      width="min(620px, 100vw)"
      title={title}
      onClose={cancel}
      footer={
        <div className={reviewSummary ? 'form-action-review' : undefined}>
          {reviewSummary?.(draft)}
          <Space>
            <Button onClick={cancel} disabled={busy || !!uploads}>
              {cancelLabel ?? pick(['关闭', 'Close'])}
            </Button>
            {result === undefined && (
              <Button
                type="primary"
                danger={danger}
                loading={busy && !checking}
                disabled={checking || !!uploads || !!conflict}
                onClick={save}
              >
                {submitLabel ?? pick(['确认', 'Confirm'])}
              </Button>
            )}
          </Space>
        </div>
      }
    >
      {error && <Alert type="error" showIcon message={error} />}
      {conflict && (
        <section>
          <h3>{pick(['服务端最新版本', 'Latest saved version'])}</h3>
          <Descriptions column={1} items={describe(conflict, locale)} />
          <Button
            disabled={!!uploads}
            onClick={() => {
              setDraft({
                ...(rebaseEdits(baseline, draft, conflict) as Row),
                version: conflict.version,
              });
              setBaseline(conflict);
              setConflict(null);
              setError('');
            }}
          >
            {pick(['保留我的改动，核对最新版', 'Keep my edits and reconcile'])}
          </Button>
        </section>
      )}
      {result !== undefined ? (
        <Descriptions
          column={1}
          items={
            isRow(result)
              ? describe(result, locale)
              : [{ label: title, children: display(result, locale) }]
          }
        />
      ) : (
        <UploadActivity.Provider value={busyUpload}>
          <Form layout="vertical" component="div" disabled={busy}>
            {children}
            {schema.properties?.reviewed && (
              <TranslationCopy
                type={String(draft.entityType)}
                id={String(draft.entityId ?? '')}
                language={String(draft.locale ?? language)}
              />
            )}
            {renderFields
              ? renderFields(draft, setDraft)
              : fields.length > 0 && (
                  <>
                    {!hideLanguage && (
                      <LanguageSelect
                        value={language}
                        onChange={setLanguage}
                        disabled={resource === 'banners' && !!uploads}
                      />
                    )}
                    <RecordFields
                      schema={schema}
                      resource={resource}
                      baseline={baseline}
                      uploading={!!uploads || busy}
                      labels={labels}
                      value={draft}
                      onChange={(next, field) =>
                        setDraft((current) => {
                          const updated = { ...current, [field]: next[field] };
                          if (field === 'targetType' && current.targetType !== next.targetType)
                            delete updated.targetId;
                          if (field === 'ownerType' && current.ownerType !== next.ownerType)
                            delete updated.ownerId;
                          return updated;
                        })
                      }
                      language={language}
                      omit={omit}
                    />
                  </>
                )}
            {fields.length === 0 && !children && (
              <p>{pick(['确认执行此操作？', 'Perform this action?'])}</p>
            )}
          </Form>
        </UploadActivity.Provider>
      )}
    </Drawer>
  );
}

export function Filters({
  path,
  keys,
  values,
  onChange,
}: {
  path: string;
  keys: string[];
  values: Params;
  onChange: (q: Params) => void;
}) {
  const { locale, pick } = useI18n(),
    spec = queryFor(path);
  return (
    <Space wrap className="desk-filters">
      {keys
        .filter((k) => k in spec)
        .map((k) => {
          const schema = spec[k],
            name = k === 'to' ? pick(['结束日期', 'End date']) : label(k, locale);
          const change = (v: Params[string]) => onChange({ ...values, [k]: v });
          if (schema.enum) {
            const control = (
              <Select
                key={k}
                aria-label={name}
                placeholder={name}
                value={
                  values[k] || (path === 'stats/revenue' && k === 'groupBy' ? 'day' : undefined)
                }
                allowClear={path !== 'stats/revenue' || k !== 'groupBy'}
                options={schema.enum.map((e) => ({ label: label(String(e), locale), value: e }))}
                onChange={change}
              />
            );
            return path === 'stats/revenue' ? (
              <label key={k}>
                {name}
                {control}
              </label>
            ) : (
              control
            );
          }
          if (schema.type === 'boolean' && k === 'deleted')
            return (
              <Checkbox
                key={k}
                checked={values[k] === true}
                onChange={(e) => change(e.target.checked || undefined)}
              >
                {name}
              </Checkbox>
            );
          if (schema.type === 'boolean') {
            const negative =
              k === 'isMinor'
                ? pick(['成年', 'Adults'])
                : k === 'isMember'
                  ? pick(['非会员', 'Non-members'])
                  : k === 'enabled'
                    ? pick(['已停用', 'Disabled'])
                    : pick([name + ' · 否', name + ' · No']);
            return (
              <Select
                key={k}
                aria-label={name}
                value={values[k] == null ? 'all' : String(values[k])}
                options={[
                  { label: pick([name + ' · 全部', name + ' · All']), value: 'all' },
                  { label: name, value: 'true' },
                  { label: negative, value: 'false' },
                ]}
                onChange={(v) => change(v === 'all' ? undefined : v === 'true')}
              />
            );
          }
          if (['from', 'to', 'date'].includes(k))
            return (
              <label key={k}>
                {name}
                <Input
                  type="date"
                  value={String(values[k] ?? '')}
                  onChange={(e) => change(e.target.value)}
                />
              </label>
            );
          return (
            <Input
              key={k}
              aria-label={name}
              prefix={k === 'q' ? <SearchOutlined /> : undefined}
              placeholder={
                k === 'q' && path === 'files' ? pick(['搜索文件名', 'Search by filename']) : name
              }
              value={String(values[k] ?? '')}
              allowClear
              onChange={(e) => change(e.target.value)}
            />
          );
        })}
    </Space>
  );
}

function ResourceFilters({
  path,
  keys,
  values,
  onChange,
  defaults,
}: Parameters<typeof Filters>[0] & { defaults?: Params }) {
  const { pick } = useI18n();
  const compact = !Grid.useBreakpoint().md;
  const [draft, setDraft] = useState<Params | null>(null);
  const fields = keys.filter((k) => k in queryFor(path));
  const secondary = fields.filter((k) => k !== 'q');
  const count = (keys: string[]) =>
    keys.filter((k) => values[k] !== undefined && values[k] !== '').length;
  const reset = (keys: string[], current: Params) => ({
    ...current,
    ...Object.fromEntries(
      keys.map((k) => [
        k,
        path === 'translations/overview' && k === 'locale' ? defaults?.locale : undefined,
      ]),
    ),
  });
  if (!fields.length) return null;
  const sheet = compact && secondary.length > 0;
  const inline = sheet ? fields.filter((k) => k === 'q') : fields;
  return (
    <div className="desk-filter-row">
      {inline.length > 0 && (
        <Filters path={path} keys={inline} values={values} onChange={onChange} />
      )}
      {sheet && (
        <Button icon={<FilterOutlined />} onClick={() => setDraft(values)}>
          {pick(['筛选', 'Filters'])}
          {count(secondary) > 0 ? ' · ' + count(secondary) : ''}
        </Button>
      )}
      {!!count(fields) && (
        <Button type="link" onClick={() => onChange(reset(fields, values))}>
          {pick(['重置', 'Reset'])}
        </Button>
      )}
      {draft && (
        <Drawer
          rootClassName="desk-filter-sheet"
          open
          placement="bottom"
          height="min(74dvh, 490px)"
          title={pick(['筛选条件', 'Filter records'])}
          onClose={() => setDraft(null)}
          footer={
            <div>
              <Button onClick={() => setDraft(reset(secondary, draft))}>
                {pick(['重置', 'Reset'])}
              </Button>
              <Button
                type="primary"
                onClick={() => {
                  onChange(draft);
                  setDraft(null);
                }}
              >
                {pick(['应用筛选', 'Apply filters'])}
              </Button>
            </div>
          }
        >
          <Filters path={path} keys={secondary} values={draft} onChange={setDraft} />
        </Drawer>
      )}
    </div>
  );
}

type Sheet = {
  type: 'detail' | 'edit' | 'create' | 'action';
  row: Row;
  action?: Action;
  requestId?: string;
};
function ResourceWorkspace({
  resource,
  keys = {},
  initialFilters,
  scope,
  initialRecordId,
  extra,
  rowChildren,
  rowAction,
  onDetailPending,
  onFiltersChange,
}: {
  resource: Resource;
  keys?: Params;
  initialFilters?: Params;
  scope: string;
  initialRecordId?: string;
  onFiltersChange?: (filters: Params) => void;
  extra?: ReactNode;
  rowChildren?: (row: Row, reportPending: (pending: boolean) => void) => ReactNode;
  rowAction?: (row: Row) => ReactNode;
  onDetailPending?: (pending: boolean) => void;
}) {
  const { locale, pick } = useI18n(),
    { can, me } = useAuth(),
    { message } = App.useApp(),
    cache = useQueryClient();
  const exchangeRates = useExchangeRates();
  const { list, detail, columns } = resource,
    query = queryFor(list);
  const { page, filters, anchor, owner, setPage, setFilters, rememberRow } = useTableReturn<Params>(
    scope,
    initialFilters ?? {},
  );
  // The translation action must also target the restored language on first render.
  useEffect(() => onFiltersChange?.(filters), [filters, onFiltersChange]);
  const [sheet, updateSheet] = useState<Sheet | null>(
    initialRecordId ? { type: 'detail', row: { id: initialRecordId } } : null,
  );
  const [detailBusy, setDetailBusy] = useState(false);
  const reportPending = useCallback(
    (pending: boolean) => {
      setDetailBusy(pending);
      onDetailPending?.(pending);
    },
    [onDetailPending],
  );
  useResourceActivity(!onDetailPending && detailBusy ? 'busy' : 'idle');
  const setSheet = (next: Sheet | null) => {
    if (detailBusy) return;
    updateSheet(next);
    if (next && next.type !== 'create') rememberRow(recordKey(next.row));
  };
  const paged = 'page' in query;
  const params = { ...filters, ...(paged ? { page, pageSize: 20 } : {}) };
  const searchReady = useSearchReady(String(filters.q ?? ''));
  const records = useQuery({
    queryKey: ['desk', list, keys, params, locale, owner],
    enabled: searchReady,
    refetchInterval: list === 'orders' ? 20000 : false,
    queryFn: () => request('get', list, { keys, query: params }),
  });
  const returnRef = useReturnRow(owner + scope, anchor, !!records.data && !records.isFetching);
  const keyOf = (r: Row): Params => ({
    id: recordKey(r),
    code: String(r.code ?? ''),
    itemId: recordKey(r),
    ...keys,
  });
  const wantsDetail =
    !!sheet && ['edit', 'detail'].includes(sheet.type) && !!detail && supports(detail, 'get');
  const one = useQuery({
    queryKey: [
      'desk',
      detail,
      sheet ? keyOf(sheet.row) : {},
      locale,
      me?.id,
      owner,
      can('user:view_contact'),
      list === 'enrollments' && can('registration:process'),
    ],
    gcTime: list === 'users' || list === 'enrollments' ? 0 : undefined,
    enabled: wantsDetail,
    refetchInterval: list === 'orders' && sheet?.type === 'detail' ? 15000 : false,
    queryFn: () => request<Row>('get', detail!, { keys: keyOf(sheet!.row) }),
  });
  const active = wantsDetail ? one.data : sheet?.row;
  const rows = rowsOf(records.data);
  const reload = async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: ['desk'] }),
      cache.invalidateQueries({ queryKey: ['desk-options'] }),
      cache.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };
  const exportData = async () => {
    try {
      await downloadExport(
        '/api/admin/v1/' + urlFor(list, keys) + '/export',
        filters,
        list.split('/').at(-1) + '.xlsx',
      );
    } catch (e) {
      message.error(e instanceof Error ? e.message : String(e));
    }
  };
  const write = !!resource.write && can(resource.write);
  const editOrView = (row: Row, type: 'detail' | 'edit') =>
    setSheet({ type, row, requestId: crypto.randomUUID() });
  const editing = sheet?.type === 'edit' || sheet?.type === 'create',
    method = sheet?.type === 'create' ? 'post' : 'patch',
    editPath = sheet?.type === 'create' ? list : (detail ?? list);
  const editSchema = editing ? editorSchema(resource.list, fieldsFor(editPath, method)) : {};
  const action = sheet?.type === 'action' ? sheet.action : undefined;
  function rowActions(row: Row) {
    const acts = [...(resource.actions ?? [])];
    if (detail && write && row.deletedAt && supports(detail + '/restore', 'post'))
      acts.push({
        title: ['恢复', 'Restore'],
        method: 'post',
        route: detail + '/restore',
        permission: resource.write!,
      });
    if (detail && write && !row.deletedAt && supports(detail, 'delete'))
      acts.push({
        title: ['删除', 'Delete'],
        method: 'delete',
        route: detail,
        permission: resource.write!,
      });
    return (
      <Space wrap className="desk-row-actions" size={[8, 8]}>
        {!row.deletedAt && rowAction?.(row)}
        <Button type="link" size="small" onClick={() => editOrView(row, 'detail')}>
          {pick(['详情', 'Details'])}
        </Button>
        {detail && write && !row.deletedAt && supports(detail, 'patch') && (
          <Button type="link" size="small" onClick={() => editOrView(row, 'edit')}>
            {pick(['编辑', 'Edit'])}
          </Button>
        )}
        {acts
          .filter(
            (a) =>
              can(a.permission) &&
              (!row.deletedAt || a.route.endsWith('/restore')) &&
              (!a.allowed || a.allowed(row)),
          )
          .map((a) => (
            <Button
              key={a.route + pick(a.title)}
              size="small"
              type="link"
              danger={a.danger || a.method === 'delete'}
              onClick={() =>
                setSheet({ type: 'action', row, action: a, requestId: crypto.randomUUID() })
              }
            >
              {pick(a.title)}
            </Button>
          ))}
      </Space>
    );
  }
  const selected = sheet?.row;
  const Editor = resource.editor;
  const { heading, cell } = useResourceLabels(list, owner, rows);
  const visibleColumns = columns.filter((k) => exchangeRates || k !== 'defaultCurrency');
  const total =
    paged && isRow(records.data) ? Number(records.data.total ?? rows.length) : rows.length;
  const filtered = Object.values(filters).some((v) => v !== undefined && v !== '');

  return (
    <div className="desk-resource" data-resource={list} ref={returnRef}>
      <div className="desk-controls">
        <Space wrap className="desk-toolbar">
          {write && supports(list, 'post') && !filters.deleted && (
            <Button
              type="primary"
              onClick={() =>
                setSheet({
                  type: 'create',
                  row:
                    resource.createPreset?.(filters) ??
                    (list === 'locales' && !exchangeRates ? { defaultCurrency: 'CNY' } : {}),
                  requestId: crypto.randomUUID(),
                })
              }
            >
              {pick(['新建', 'Create'])}
            </Button>
          )}
          {resource.exports && can(resource.exports) && (
            <Button onClick={exportData}>{pick(['导出 Excel', 'Export Excel'])}</Button>
          )}
          {extra}
        </Space>
        <ResourceFilters
          defaults={initialFilters}
          path={list}
          keys={resource.filters ?? ['q', 'status', 'enabled', 'deleted']}
          values={filters}
          onChange={(v) => {
            setFilters(v);
            setSheet(null);
          }}
        />
      </div>
      {records.data != null && !records.isError && (
        <div className="desk-total" role="status">
          {pick([`共 ${total} 条`, `${total} records`])}
          {paged && total > 20 && rows.length > 0 && (
            <>
              {' '}
              · {20 * (page - 1) + 1}–{20 * (page - 1) + rows.length}
            </>
          )}
          {paged && page > 1 && !rows.length && (
            <Button type="link" onClick={() => setPage(1)}>
              {pick(['返回第一页', 'Return to first page'])}
            </Button>
          )}
        </div>
      )}
      {records.isError && (
        <Alert
          type="error"
          showIcon
          message={records.error.message}
          action={<Button onClick={() => records.refetch()}>{pick(['重试', 'Retry'])}</Button>}
        />
      )}
      <Table<Row>
        className="resource-table"
        tableLayout="fixed"
        locale={{
          emptyText: records.isError
            ? null
            : filtered
              ? pick([
                  '没有匹配的记录，请调整筛选条件。',
                  'No matching records. Adjust the filters.',
                ])
              : pick(['暂无记录', 'No records yet']),
        }}
        size="middle"
        loading={!searchReady || records.isFetching}
        dataSource={rows}
        rowKey={(r) => recordKey(r) || JSON.stringify(r)}
        pagination={
          paged
            ? {
                current: page,
                pageSize: 20,
                showSizeChanger: false,
                hideOnSinglePage: true,
                responsive: true,
                total,
                onChange: setPage,
              }
            : false
        }
        columns={[
          ...visibleColumns.map((k, i) => {
            const title = heading(k, resource.labels?.[k]);
            return {
              title,
              key: k,
              width:
                i === 0 && visibleColumns.length > 3
                  ? list === 'files'
                    ? '29%'
                    : '22%'
                  : undefined,
              className: columnRole(list, visibleColumns, k),
              render: (_: unknown, row: Row) => (
                <span className="desk-cell">
                  <span className="desk-field-caption">{title}</span>
                  {k.endsWith('Base') && typeof row[k] === 'number' ? (
                    <Money amount={row[k]} />
                  ) : (
                    cell(k, resource.presentation?.(row) ?? row)
                  )}
                </span>
              ),
            };
          }),
          {
            title: pick(['操作', 'Actions']),
            key: 'actions',
            className: 'desk-action-cell',
            width: '20%',
            render: (_: unknown, row: Row) => rowActions(row),
          },
        ]}
      />
      {sheet && wantsDetail && !active && (
        <Drawer open title={pick(['读取记录', 'Loading record'])} onClose={() => setSheet(null)}>
          {one.isError ? <Alert type="error" message={one.error.message} /> : <Spin />}
        </Drawer>
      )}
      {sheet && active && sheet.type === 'detail' && (
        <Drawer
          rootClassName="event-sheet"
          width="min(780px, 100vw)"
          open
          closable={!detailBusy}
          keyboard={!detailBusy}
          maskClosable={!detailBusy}
          onClose={() => setSheet(null)}
          title={display(
            active.name ??
              active.title ??
              active.homeworkTitle ??
              active.orderNo ??
              active.no ??
              active.fileName ??
              active.key ??
              active.id,
            locale,
          )}
        >
          {detail && write && !active.deletedAt && supports(detail, 'patch') && (
            <Button
              disabled={detailBusy}
              className="desk-detail-edit"
              onClick={() => editOrView(active, 'edit')}
            >
              {pick(['编辑', 'Edit'])}
            </Button>
          )}
          {rowChildren?.(active, reportPending)}
          <Descriptions
            bordered
            size="small"
            column={1}
            items={describe(resource.presentation?.(active) ?? active, locale, resource.labels)}
          />
        </Drawer>
      )}
      {sheet && active && editing && write && Editor && (
        <Editor
          key={sheet.requestId}
          creating={sheet.type === 'create'}
          initial={active}
          close={() => setSheet(null)}
          reload={reload}
        />
      )}
      {sheet && active && editing && !Editor && (
        <FormSheet
          key={[list, sheet.type, recordKey(sheet.row)].join(':')}
          title={pick(
            sheet.type === 'create' ? ['新建记录', 'Create record'] : ['编辑记录', 'Edit record'],
          )}
          labels={resource.labels}
          resource={resource.list}
          schema={editSchema}
          omit={resource.omitEdit?.(active)}
          initial={{ ...initialData(editSchema, active), version: active.version }}
          latest={
            sheet.type === 'edit' && detail && supports(detail, 'get')
              ? async () => {
                  const row = await request<Row>('get', detail, { keys: keyOf(active) });
                  return { ...initialData(editSchema, row), version: row.version };
                }
              : undefined
          }
          close={() => setSheet(null)}
          submit={async (v, baseline) => {
            await request(method, editPath, {
              idempotencyKey: resource.idempotent ? sheet.requestId : undefined,
              keys: keyOf(active),
              body: payload(editSchema, v, sheet.type === 'edit' ? baseline : undefined),
            });
            await reload();
          }}
        />
      )}
      {action &&
        selected &&
        active &&
        (() => {
          const all = fieldsFor(action.route, action.method);
          const schema = action.fields
            ? {
                ...all,
                properties: Object.fromEntries(
                  action.fields
                    .filter((k) => all.properties?.[k])
                    .map((k) => [k, all.properties![k]]),
                ),
              }
            : all;
          const preset = action.prepare?.(active) ?? {};
          const cancelling = list === 'orders' && preset.action === 'CANCEL';
          return (
            <FormSheet
              title={pick(action.title)}
              danger={action.danger || action.method === 'delete'}
              hideLanguage={list === 'orders'}
              labels={
                cancelling
                  ? {
                      reason: [
                        '取消原因（必填，2 至 200 字）',
                        'Reason (required, 2–200 characters)',
                      ],
                    }
                  : undefined
              }
              cancelLabel={cancelling ? pick(['保留订单', 'Keep order']) : undefined}
              submitLabel={cancelling ? pick(['确认取消订单', 'Confirm cancellation']) : undefined}
              schema={schema}
              initial={{ ...initialData(schema), ...preset }}
              close={() => setSheet(null)}
              keepResult={action.result}
              submit={async (v) => {
                if (cancelling) {
                  const reason = typeof v.reason === 'string' ? v.reason.trim() : '';
                  const length = Array.from(reason).length;
                  if (length < 2 || length > 200)
                    throw new Error(
                      pick([
                        '请填写 2 至 200 字的取消原因。',
                        'Enter a reason with 2–200 characters.',
                      ]),
                    );
                  v = { ...v, reason };
                }
                const result = await request(action.method, action.route, {
                  keys: { ...keyOf(active), ...action.keys?.(active) },
                  body: all.properties ? { ...payload(schema, v), ...preset } : undefined,
                  idempotencyKey:
                    action.idempotent || resource.idempotent ? sheet?.requestId : undefined,
                });
                await reload();
                if (isRow(result) && result.affected === 0)
                  throw new Error(
                    pick([
                      '记录状态已变化，本次没有修改选票。',
                      'The vote state changed. No vote was updated.',
                    ]),
                  );
                return result;
              }}
            >
              <p>
                {cancelling ? (
                  <strong>
                    {pick(['订单号', 'Order'])} · {String(active.orderNo)}
                  </strong>
                ) : list === 'users' ? (
                  <UserIdentity row={active} confirm />
                ) : (
                  display(
                    active.title ??
                      active.name ??
                      active.orderNo ??
                      active.no ??
                      active.skuCode ??
                      active.email ??
                      recordKey(active),
                    locale,
                  )
                )}
              </p>
              {cancelling && (
                <Alert
                  type="warning"
                  showIcon
                  message={pick([
                    active.paidAt || active.paidAmount || active.paidAmountBase
                      ? '有收款记录，请保留订单并核对。取消后订单将关闭，已锁定的库存会释放。'
                      : '站内尚未确认收款。请先核对收款流水和银行到账记录。取消后订单将关闭，已锁定的库存会释放。',
                    active.paidAt || active.paidAmount || active.paidAmountBase
                      ? 'Payment recorded. Keep the order and review it. Cancellation closes the order and releases reserved stock.'
                      : 'Payment not confirmed here. Check payment and bank records first. Cancellation closes the order and releases reserved stock.',
                  ])}
                />
              )}
              {action.route === 'enrollments/{id}/refund' && (
                <Alert
                  type="warning"
                  showIcon
                  message={pick([
                    `应退 ${money(Number(active.refundAmountBase), 'CNY', locale)}。请先核对线下退款凭据，确认已全额退回后再登记。此操作不会转账。`,
                    `Refund due: ${money(Number(active.refundAmountBase), 'CNY', locale)}. Verify the offline receipt and enter the full amount in CNY fen. This action does not transfer funds.`,
                  ])}
                />
              )}
              {list === 'orders' && (
                <Descriptions
                  size="small"
                  column={1}
                  items={describe(
                    Object.fromEntries(
                      [
                        'status',
                        'totalBase',
                        'paidAmountBase',
                        'paidAmount',
                        'paidAt',
                        'paymentMethod',
                      ]
                        .filter((k) => active[k] != null)
                        .map((k) => [k, active[k]]),
                    ),
                    locale,
                  )}
                />
              )}
            </FormSheet>
          );
        })()}
    </div>
  );
}

export function ResourceTable(
  props: Omit<Parameters<typeof ResourceWorkspace>[0], 'scope'> & { navigationKey?: string },
) {
  const { me } = useAuth();
  const scope = resourceListScope(
    useLocation().pathname,
    props.resource.list,
    props.keys,
    props.initialFilters,
    props.navigationKey,
  );
  const key = JSON.stringify([navigationOwner(me), scope, props.initialRecordId]);
  return <ResourceWorkspace key={key} scope={scope} {...props} />;
}
