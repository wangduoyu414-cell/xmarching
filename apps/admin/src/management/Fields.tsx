import { receiptInstant, settlementTime } from './settlement-time';
import { AssetPreview } from './AssetPreview';
import { navigationOwner } from '../navigation-memory';
import { optionKey, useSearchReady } from './option-search';
import { useExchangeRates } from '../exchange-rates';
import { translationTargets } from './translationTargets';
import { createContext, useContext, useId, useState } from 'react';
import { type CropOptions, useImageCrop } from '@xmarching/image-editor';
import {
  Alert,
  App,
  Button,
  Checkbox,
  ConfigProvider,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Upload,
} from 'antd';
import type { FieldSchema } from './contract';
import { useQuery } from '@tanstack/react-query';
import { call, client } from '../api';
import { WEB_ORIGIN } from '../config';
import { useAuth } from '../auth';
export const DisplayUpload = createContext(false);
export const UploadActivity = createContext<((busy: boolean) => void) | undefined>(undefined);
import { uploadFile, useContentLocales } from '../content/content';
import {
  chooseImage,
  ImageUpload,
  PlacementPreview,
  useImageChange,
  type ImageValue,
} from '../content/ImageUpload';
import { fieldPlacement, imageSlotKeys, type ImagePlacement } from '../content/imagePlacement';
import { RichTextEditor } from '../content/LazyRichTextEditor';
import { useI18n, type Bilingual } from '../i18n';
import {
  display,
  fieldSpec,
  isRow,
  label,
  queryFor,
  recordKey,
  request,
  rowsOf,
  type Row,
  type Params,
} from './model';

export const optionSources: Record<string, string> = {
  categoryId: 'product-categories',
  seasonId: 'seasons',
  eventId: 'events',
  teamId: 'teams',
  orgId: 'orgs',
  planId: 'org-plans',
  brandOrgId: 'orgs',
  gearModelId: 'gear-models',
  workId: 'works',
  showId: 'shows',
  musicId: 'music',
  personId: 'people',
  authorPersonIds: 'people',
  committeePersonIds: 'people',
  reviewerUserId: 'card-reviewers',
  mentorPersonId: 'people',
  menteePersonId: 'people',
  arrangedByPersonId: 'people',
  userId: 'scope-assignees',
  hostUserId: 'live-assignees',
  liveSessionId: 'live-sessions',
  assistantIds: 'live-assignees',
  specialties: 'expert-specialties',
  track: 'course-tracks',
  teacherId: 'experts',
  courseId: 'courses',
  packageId: 'learn-packages',
  stageId: 'course-stages',
  homeworkId: 'homework',
  campId: 'camps',
  headTeacherId: 'camp-heads',
  skillNodeIds: 'skill-nodes',
  sectionCode: 'active-specialties',
  country: 'countries',
  defaultCurrency: 'currencies',
  currency: 'currencies',
};
const fileField = (name: string) =>
  /FileId$/.test(name) ||
  name === 'imageFileIds' ||
  name === 'images' ||
  name === 'gallery' ||
  name === 'imagePc' ||
  name === 'imageMobile';
const isMap = (name: string) => ['priceOverrides', 'specValues', 'rates'].includes(name);
const isRich = (name: string) => ['bio', 'description', 'content', 'intro'].includes(name);
export function initialData(schema: FieldSchema, row: Row = {}): Row {
  const result: Row = {};
  for (const [name, raw] of Object.entries(fieldSpec(schema).properties ?? {})) {
    const f = fieldSpec(raw);
    if (name === 'version') continue;
    if (row[name] !== undefined) {
      result[name] = row[name];
      continue;
    }
    if (f.default !== undefined) result[name] = f.default;
    else if (f.type === 'array') result[name] = [];
    else if (f.enum?.length === 1) result[name] = f.enum[0];
    else if (f.type === 'boolean') result[name] = name === 'enabled';
    else if (f.type === 'object' && !f.nullable) result[name] = initialData(f);
  }
  return result;
}
function fileId(v: unknown) {
  return isRow(v) ? v.id : v;
}
export function payload(schema: FieldSchema, draft: Row, old?: Row): Row {
  const out: Row = {};
  for (const [k, f] of Object.entries(fieldSpec(schema).properties ?? {})) {
    if ((k === 'phone' && draft.channel === 'EMAIL') || (k === 'email' && draft.channel === 'SMS'))
      continue;
    if (k === 'version') {
      if (old && old.version != null) out[k] = old.version;
      continue;
    }
    let v = draft[k];
    if (v === undefined || (old && JSON.stringify(old[k]) === JSON.stringify(v))) continue;
    if ((v === null || v === '') && f.nullable) {
      out[k] = null;
      continue;
    }
    if (fileField(k)) {
      if (['imagePc', 'imageMobile'].includes(k) && isRow(v))
        v = Object.fromEntries(
          Object.entries(v)
            .filter(([, id]) => !!fileId(id))
            .map(([l, id]) => [l, fileId(id)]),
        );
      else if (Array.isArray(v)) v = v.map(fileId);
      else v = fileId(v);
    } else if (fieldSpec(f).properties && isRow(v)) v = payload(f, v);
    else if (f.items && fieldSpec(f.items).properties && Array.isArray(v))
      v = v.map((entry) => (isRow(entry) ? payload(f.items!, entry) : entry));
    if (v !== undefined) out[k] = v;
  }
  return out;
}
type ReferenceProps = {
  resource: string;
  value: unknown;
  onChange: (v: unknown) => void;
  multiple?: boolean;
  labelText: string;
  code?: boolean;
  fixedQuery?: Params;
};

export function ReferenceSelect(props: ReferenceProps) {
  const scope = JSON.stringify([props.resource, props.fixedQuery, props.code]);
  return <ReferenceOptions key={scope} {...props} />;
}

function ReferenceOptions({
  resource,
  value,
  onChange,
  multiple = false,
  labelText,
  code = false,
  fixedQuery = {},
}: ReferenceProps) {
  const { locale, pick } = useI18n();
  const { me } = useAuth();
  const [search, setSearch] = useState(''),
    [open, setOpen] = useState(false),
    [page, setPage] = useState(1);
  const publicList = ['countries', 'currencies', 'course-tracks', 'active-specialties'].includes(
    resource,
  );
  const paged = !publicList && 'page' in queryFor(resource);
  const remote = !publicList && 'q' in queryFor(resource);
  const ready = useSearchReady(search);
  const selected = Array.isArray(value) ? value.length > 0 : value != null && value !== '';
  const q = useQuery({
    queryKey: optionKey(resource, locale, search, page, fixedQuery, navigationOwner(me)),
    enabled: ready && (open || selected),
    retry: false,
    staleTime: ['seasons', 'product-categories'].includes(resource) ? 60000 : 0,
    queryFn: async () => {
      if (resource === 'course-tracks' || resource === 'active-specialties') {
        const options = await call(() =>
          client.GET('/api/v1/expert-specialties', { params: { query: { lang: locale } } }),
        );
        return resource === 'course-tracks' ? options.filter((row) => row.track) : options;
      }
      if (resource === 'countries')
        return call(() => client.GET('/api/v1/countries', { params: { query: { lang: locale } } }));
      if (resource === 'currencies')
        return (
          await call(() => client.GET('/api/v1/site', { params: { query: { lang: locale } } }))
        ).currencies;
      return request('get', resource, {
        query: {
          ...(paged ? { page, pageSize: 100 } : {}),
          ...(remote ? { q: search } : {}),
          ...fixedQuery,
        },
      });
    },
  });
  const waiting = !ready || q.fetchStatus !== 'idle';
  const current = !waiting && q.isSuccess;
  const rows = current ? rowsOf(q.data) : [];
  const options = rows.map((r) => ({
    value: String(
      (code ? r.code : null) ??
        (publicList || resource === 'expert-specialties' ? r.code : null) ??
        recordKey(r),
    ),
    label: display(
      r.displayName ??
        r.nickname ??
        r.name ??
        r.title ??
        r.term ??
        r.nativeName ??
        r.key ??
        r.no ??
        r.code,
      locale,
    ),
  }));
  return (
    <Select
      aria-label={labelText}
      style={{ width: '100%' }}
      allowClear
      mode={multiple ? 'multiple' : undefined}
      showSearch
      value={
        (multiple ? (Array.isArray(value) ? value : []) : (value ?? undefined)) as
          string | string[] | undefined
      }
      onChange={(v) => {
        const before = Array.isArray(value) ? value : [value];
        const after = Array.isArray(v) ? v : v == null ? [] : [v];
        if (after.every((item) => before.includes(item) || options.some((o) => o.value === item)))
          onChange(v ?? null);
      }}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setSearch('');
          setPage(1);
        }
      }}
      onSearch={(v) => {
        if (!remote) return;
        setSearch(v);
        setPage(1);
      }}
      optionFilterProp="label"
      filterOption={remote ? false : undefined}
      loading={waiting}
      status={!waiting && q.isError ? 'error' : undefined}
      options={options}
      notFoundContent={
        waiting ? (
          <span role="status">{pick(['正在读取选项…', 'Loading options…'])}</span>
        ) : q.isError ? (
          <Alert
            type="error"
            message={pick(['选项读取失败', 'Could not load options'])}
            description={q.error.message}
            action={
              <Button
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void q.refetch({ cancelRefetch: false })}
              >
                {pick(['重试', 'Retry'])}
              </Button>
            }
          />
        ) : (
          pick(['未找到匹配的选项', 'No matching options'])
        )
      }
      popupRender={(menu) => (
        <>
          {menu}
          {paged && current && isRow(q.data) && (page > 1 || Number(q.data.total) > 100) && (
            <Space onMouseDown={(event) => event.preventDefault()}>
              <Button
                aria-label={pick(['上一页', 'Previous page'])}
                size="small"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                ‹
              </Button>
              {page}
              <Button
                size="small"
                aria-label={pick(['下一页', 'Next page'])}
                disabled={page * 100 >= Number(q.data.total)}
                onClick={() => setPage((p) => p + 1)}
              >
                ›
              </Button>
            </Space>
          )}
        </>
      )}
    />
  );
}

function MatchingFilesInput({
  value,
  onChange,
}: {
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const { can } = useAuth(),
    { pick } = useI18n(),
    { message } = App.useApp();
  const [busy, setBusy] = useState(false),
    onBusy = useContext(UploadActivity),
    ids = Array.isArray(value) ? value.map(String) : [];
  return (
    <Space direction="vertical">
      {ids.map((id, i) => (
        <Space key={id}>
          <span>
            {pick(['附件', 'Attachment'])} {i + 1}
          </span>
          <Button
            size="small"
            disabled={busy}
            onClick={() => onChange(ids.filter((v) => v !== id))}
          >
            {pick(['移除', 'Remove'])}
          </Button>
        </Space>
      ))}
      <Upload
        accept=".pdf,.jpg,.jpeg,.png,.webp"
        showUploadList={false}
        disabled={busy || !can('file:write')}
        beforeUpload={async (file) => {
          setBusy(true);
          onBusy?.(true);
          try {
            const ready = await uploadFile(file, 'MATCHING_ATTACHMENT');
            onChange([...ids, ready.id]);
          } catch (e) {
            message.error((e as Error).message);
          } finally {
            setBusy(false);
            onBusy?.(false);
          }
          return false;
        }}
      >
        <Button loading={busy} disabled={!can('file:write')}>
          {pick(['上传私密附件', 'Upload private attachment'])}
        </Button>
      </Upload>
    </Space>
  );
}
function ModelFileInput({
  value,
  onChange,
  invoice = false,
}: {
  value: unknown;
  onChange: (value: unknown) => void;
  invoice?: boolean;
}) {
  const { can } = useAuth(),
    { pick } = useI18n(),
    { message } = App.useApp();
  const [busy, setBusy] = useState(false),
    onBusy = useContext(UploadActivity);
  return (
    <Space direction="vertical">
      {value ? <span>{pick(['已选择文件', 'File selected'])}</span> : null}
      <Upload
        accept={invoice ? '.pdf,application/pdf' : '.glb,model/gltf-binary'}
        showUploadList={false}
        disabled={!can('file:write') || busy}
        beforeUpload={async (file) => {
          setBusy(true);
          onBusy?.(true);
          try {
            const ready = await uploadFile(
              new File([file], file.name, {
                type: invoice ? 'application/pdf' : 'model/gltf-binary',
              }),
              invoice ? 'ORG_INVOICE' : 'GEAR_MODEL_3D',
            );
            onChange(ready.id);
          } catch (error) {
            message.error((error as Error).message);
          } finally {
            setBusy(false);
            onBusy?.(false);
          }
          return false;
        }}
      >
        <Button loading={busy} disabled={!can('file:write')}>
          {invoice
            ? pick(['上传私密 PDF 发票', 'Upload private PDF invoice'])
            : pick(['上传 GLB 模型', 'Upload GLB model'])}
        </Button>
      </Upload>
      {value ? (
        <Button disabled={busy} onClick={() => onChange(null)}>
          {pick(['清除', 'Clear'])}
        </Button>
      ) : null}
    </Space>
  );
}

export function FileInput({
  name,
  scope,
  value,
  onChange,
  placement,
  savedValue,
  language,
  onRemove,
}: {
  name: string;
  scope?: 'site.social';
  value: unknown;
  onChange: (v: unknown) => void;
  placement?: ImagePlacement;
  savedValue?: unknown;
  language?: string;
  onRemove?: () => void;
}) {
  const onBusy = useContext(UploadActivity);
  const { can, me } = useAuth(),
    { pick, locale } = useI18n(),
    [search, setSearch] = useState(''),
    [open, setOpen] = useState(false),
    [page, setPage] = useState(1);
  const purpose =
    name === 'imagePc' || name === 'imageMobile'
      ? 'BANNER_IMAGE'
      : /qrfileid/i.test(name)
        ? 'QR_CODE'
        : 'CONTENT_IMAGE';
  // A daily editor can upload these two public images without browsing the file library.
  const displayUpload = useContext(DisplayUpload) && can('catalog:content') && can('file:content');
  const socialUpload =
    scope === 'site.social' &&
    (name === 'iconFileId' || name === 'qrFileId') &&
    can('setting:content') &&
    can('file:content');
  const options: CropOptions = name === 'photoFileId' ? { ratio: '1:1' } : {};
  const saved = fileId(savedValue);
  const savedId = typeof saved === 'string' ? saved : null;
  const crop = useImageCrop(locale, 'admin');
  const { message } = App.useApp();
  const [choosing, setChoosing] = useState(false);
  const latest = useImageChange(onChange);
  const chooseAsset = async (asset: ImageValue) => {
    if (!can('file:write')) {
      onChange(asset);
      return;
    }
    setChoosing(true);
    onBusy?.(true);
    try {
      const selected = await chooseImage(crop.edit, asset, purpose, placement, options);
      if (selected) latest.current?.(selected);
    } catch (error) {
      if (latest.current) message.error((error as Error).message);
    } finally {
      setChoosing(false);
      onBusy?.(false);
    }
  };
  const ready = useSearchReady(search);
  const files = useQuery({
    queryKey: ['desk-asset-options', purpose, search, page, navigationOwner(me)],
    enabled: ready && open && (can('file:read') || displayUpload),
    retry: false,
    queryFn: () => request('get', 'files', { query: { purpose, q: search, page, pageSize: 50 } }),
  });
  const waiting = !ready || files.isFetching;
  const selectable = open && !waiting && files.isSuccess;
  const assets = selectable ? rowsOf(files.data) : [];
  const entry: ImageValue | null =
    isRow(value) && typeof value.id === 'string'
      ? { id: value.id, url: typeof value.url === 'string' ? value.url : null }
      : typeof value === 'string' && value
        ? { id: value, url: null }
        : null;
  return (
    <>
      {crop.dialog}
      {name === 'photoFileId' && entry?.url && (
        <div className="desk-portrait">
          <img src={entry.url} alt="" />
          <img
            className="desk-portrait-ink"
            src={WEB_ORIGIN + '/brand/portrait-brush.svg'}
            alt=""
          />
        </div>
      )}
      {can('file:write') || socialUpload || displayUpload ? (
        <ImageUpload
          value={entry}
          onChange={onChange}
          placement={placement}
          savedId={savedId}
          language={language}
          onRemove={onRemove}
          onBusy={onBusy}
          purpose={purpose}
          options={options}
        />
      ) : placement && can('file:read') ? (
        <PlacementPreview
          value={entry}
          placement={placement}
          savedId={savedId}
          language={language}
        />
      ) : null}
      {(can('file:read') || displayUpload) && (
        <Select
          aria-label={pick(['选择已有素材', 'Choose existing asset'])}
          placeholder={
            can('file:read')
              ? pick(['从素材库选择', 'Select from library'])
              : pick(['复用我上传的图片', 'Reuse my uploads'])
          }
          value={undefined}
          showSearch
          filterOption={false}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) {
              setSearch('');
              setPage(1);
            }
          }}
          onSearch={(q) => {
            setSearch(q);
            setPage(1);
          }}
          loading={waiting || choosing}
          status={files.isError ? 'error' : undefined}
          notFoundContent={
            waiting ? (
              <span role="status">{pick(['正在读取素材…', 'Loading files…'])}</span>
            ) : files.isError ? (
              <Alert
                type="error"
                message={pick(['素材读取失败', 'Could not load files'])}
                description={files.error.message}
                action={
                  <Button
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => void files.refetch({ cancelRefetch: false })}
                  >
                    {pick(['重试', 'Retry'])}
                  </Button>
                }
              />
            ) : (
              pick(['未找到可用素材', 'No matching files'])
            )
          }
          disabled={choosing || undefined}
          classNames={{ popup: { root: 'asset-options' } }}
          options={assets.map((r) => ({
            value: String(r.id),
            label: <AssetPreview row={r} />,
          }))}
          onChange={(id) => {
            const r = assets.find((f) => f.id === id);
            if (r)
              void chooseAsset({ id: String(r.id), url: typeof r.url === 'string' ? r.url : null });
          }}
          popupRender={(menu) => (
            <>
              {menu}
              {selectable && isRow(files.data) && (page > 1 || Number(files.data.total) > 50) && (
                <Space onMouseDown={(event) => event.preventDefault()}>
                  <Button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                    ‹
                  </Button>
                  {page}
                  <Button
                    disabled={page * 50 >= Number(files.data.total)}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    ›
                  </Button>
                </Space>
              )}
            </>
          )}
        />
      )}
    </>
  );
}
function Entries({
  value,
  onChange,
  numeric,
}: {
  value: unknown;
  onChange: (v: Row) => void;
  numeric: boolean;
}) {
  const { pick } = useI18n(),
    [newKey, setKey] = useState('');
  const map = isRow(value) ? value : {};
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      {Object.entries(map).map(([key, v]) => (
        <Space key={key}>
          <span>{key}</span>
          {numeric ? (
            <InputNumber
              aria-label={key}
              value={v == null ? null : Number(v)}
              onChange={(n) => onChange({ ...map, [key]: n })}
            />
          ) : (
            <Input
              aria-label={key}
              value={String(v ?? '')}
              onChange={(e) => onChange({ ...map, [key]: e.target.value })}
            />
          )}
          <Button
            onClick={() =>
              onChange(Object.fromEntries(Object.entries(map).filter(([k]) => k !== key)))
            }
          >
            {pick(['移除', 'Remove'])}
          </Button>
        </Space>
      ))}
      <Space>
        <Input
          aria-label={pick(['代码', 'Code'])}
          value={newKey}
          onChange={(e) => setKey(e.target.value)}
        />
        <Button
          disabled={!newKey.trim() || Object.hasOwn(map, newKey.trim())}
          onClick={() => {
            onChange({ ...map, [newKey.trim()]: numeric ? 0 : '' });
            setKey('');
          }}
        >
          {pick(['添加', 'Add'])}
        </Button>
      </Space>
    </Space>
  );
}

export function RecordFields({
  schema,
  resource,
  baseline,
  uploading,
  value,
  onChange,
  language,
  omit = [],
  labels,
}: {
  schema: FieldSchema;
  resource?: string;
  baseline?: Row;
  uploading?: boolean;
  value: Row;
  onChange: (v: Row, field: string) => void;
  language: string;
  omit?: string[];
  labels?: Record<string, Bilingual>;
}) {
  const s = fieldSpec(schema);
  return (
    <>
      {Object.entries(s.properties ?? {})
        .filter(([k]) => k !== 'version' && !omit.includes(k))
        .map(([k, f]) => (
          <Field
            key={k}
            name={k}
            resource={resource}
            uploading={uploading}
            savedValue={baseline?.[k]}
            labelText={labels?.[k]}
            schema={f}
            value={value[k]}
            language={language}
            required={s.required?.includes(k)}
            onChange={(v) => onChange({ ...value, [k]: v }, k)}
            context={value}
          />
        ))}
    </>
  );
}
export function Field({
  name,
  resource,
  uploading,
  savedValue,
  schema,
  value,
  onChange,
  language,
  required,
  context = {},
  labelText,
}: {
  name: string;
  resource?: string;
  uploading?: boolean;
  savedValue?: unknown;
  schema: FieldSchema;
  value: unknown;
  onChange: (v: unknown) => void;
  language: string;
  required?: boolean;
  context?: Row;
  labelText?: Bilingual;
}) {
  const { locale, pick } = useI18n(),
    f = fieldSpec(schema),
    l = labelText
      ? pick(labelText)
      : name === 'required' && f.type === 'boolean'
        ? pick(['必填', 'Required'])
        : name === 'options' && Array.isArray(value)
          ? pick(['选项', 'Options'])
          : name === 'unit'
            ? pick(['单位', 'Unit'])
            : name === 'targetId' && context.entityType
              ? pick(['保留的主档案', 'Canonical record to keep'])
              : name === 'access' && f.enum?.includes('PAID')
                ? pick(['开通方式', 'Access type'])
                : name === 'kind' && f.enum?.includes('AVATAR_3D')
                  ? pick(['课时类型', 'Lesson type'])
                  : label(name, locale),
    id = useId();
  const { can, me } = useAuth();
  const onRichUpload = useContext(UploadActivity);
  const { locales } = useContentLocales();
  const exchangeRates = useExchangeRates();
  if (name === 'teacherId' && resource === 'courses' && !can('expert:read')) return null;
  if (!exchangeRates && ['priceOverrides', 'defaultCurrency', 'fxSnapshotDays'].includes(name))
    return null;
  let control;
  const options = (items: readonly (string | number)[]) =>
    items.map((v) => ({
      value: v,
      label:
        name === 'access' && v === 'PAID'
          ? pick(['付费开通', 'Paid access'])
          : name === 'unlockRule' && v === 'OPEN'
            ? pick(['直接开放', 'Open'])
            : label(String(v), locale),
    }));
  const text = typeof value === 'string' ? value : '';
  if (
    (name === 'phone' && context.channel === 'EMAIL') ||
    (name === 'email' && context.channel === 'SMS')
  )
    return null;
  if (resource === 'order.config') {
    if (name === 'fixedShippingFeeBase' && context.shippingMode !== 'FIXED_SHIPPING') return null;
    if (
      ['bankName', 'bankAccountName', 'bankAccountNumber'].includes(name) &&
      !context.bankTransferEnabled
    )
      return null;
    if (['wechatPayEnabled', 'alipayEnabled'].includes(name) && context.mode !== 'ONLINE_PAYMENT')
      return null;
    if (
      name === 'paymentInstructions' &&
      (context.bankTransferEnabled || context.mode !== 'OFFLINE_CONFIRM')
    )
      return null;
  }
  if (name === 'glossaryTermId' && !can('setting:read')) return null;
  if (f.enum)
    control = (
      <Select
        id={id}
        aria-label={l}
        allowClear={!required && name !== 'shippingMode'}
        value={value ?? undefined}
        options={options(
          name === 'method'
            ? f.enum.filter((v) => !['WECHAT_PAY', 'ALIPAY', 'PAYPAL'].includes(String(v)))
            : f.enum,
        )}
        onChange={(v) => onChange(v ?? null)}
      />
    );
  else if (f.format === 'im-space-reference')
    control = (
      <ReferenceSelect resource="im-spaces" labelText={l} value={value} onChange={onChange} />
    );
  else if (name === 'audienceScope') {
    const scope = isRow(value) ? value : { scopeType: 'PLATFORM', scopeId: 'PLATFORM' };
    const resources: Record<string, string> = { SCHOOL: 'schools', TEAM: 'teams', CAMP: 'camps' };
    control = (
      <Space direction="vertical" style={{ width: '100%' }}>
        <Select
          aria-label={l}
          value={String(scope.scopeType)}
          options={['PLATFORM', 'SCHOOL', 'TEAM', 'CAMP'].map((v) => ({
            value: v,
            label: label(v, locale),
          }))}
          onChange={(v) => onChange({ scopeType: v, scopeId: v === 'PLATFORM' ? 'PLATFORM' : '' })}
        />
        {scope.scopeType !== 'PLATFORM' && (
          <ReferenceSelect
            resource={resources[String(scope.scopeType)]}
            labelText={pick(['选择范围', 'Select audience'])}
            value={scope.scopeId}
            onChange={(scopeId) => onChange({ ...scope, scopeId })}
          />
        )}
      </Space>
    );
  } else if (name === 'glossaryTermId')
    control = (
      <ReferenceSelect
        resource="glossary-terms"
        labelText={l}
        value={value}
        onChange={(v) => onChange(v ?? '')}
      />
    );
  else if ((name === 'sourceIds' || name === 'targetId') && context.entityType) {
    const resource = (
      { TEAM: 'teams', PERSON: 'people', SHOW: 'shows', ORG: 'orgs', MUSIC: 'music' } as Record<
        string,
        string
      >
    )[String(context.entityType)];
    control = resource ? (
      <ReferenceSelect
        key={resource}
        resource={resource}
        labelText={l}
        value={value}
        onChange={onChange}
        multiple={name === 'sourceIds'}
      />
    ) : (
      <Input disabled placeholder={pick(['随装备模块开放', 'Available with gear records'])} />
    );
  } else if (name === 'owner' && context.program)
    control = can('admin:manage') ? (
      <ReferenceSelect resource="admins" labelText={l} value={value} onChange={onChange} />
    ) : (
      <Select
        aria-label={l}
        allowClear
        value={typeof value === 'string' ? value : undefined}
        onChange={(v) => onChange(v ?? '')}
        options={[
          ...(me ? [{ value: me.id, label: me.displayName }] : []),
          ...(value && value !== me?.id
            ? [{ value: String(value), label: pick(['当前负责人', 'Current owner']) }]
            : []),
        ]}
      />
    );
  else if (name === 'linkTarget' && context.linkType === 'NONE') return null;
  else if (
    name === 'linkTarget' &&
    ['ARTICLE', 'EVENT', 'PRODUCT', 'WORK', 'PAGE'].includes(String(context.linkType))
  )
    control = (
      <ReferenceSelect
        labelText={l}
        resource={
          {
            ARTICLE: 'articles',
            EVENT: 'events',
            PRODUCT: 'products',
            WORK: 'works',
            PAGE: 'pages',
          }[String(context.linkType)]!
        }
        value={value}
        onChange={onChange}
      />
    );
  else if (
    (name === 'ownerId' || name === 'targetId') &&
    (context.ownerType || context.targetType)
  ) {
    const kind = String(context[name === 'ownerId' ? 'ownerType' : 'targetType'] ?? '');
    const res: Record<string, string> = {
      EVENT: 'events',
      EXPERT: 'experts',
      BASE: 'bases',
      ARTICLE: 'articles',
      PRODUCT: 'products',
      PERSON: 'people',
      TEAM: 'teams',
      ORG: 'orgs',
      COURSE: 'courses',
      LESSON: 'lessons',
      WORK: 'works',
      SHOW: 'shows',
      MUSIC: 'music',
      CAMP: 'camps',
      GEAR_MODEL: 'gear-models',
      SCHOOL: 'schools',
      LIVE_SESSION: 'live-sessions',
    };
    control =
      name === 'targetId' && context.template ? (
        <ReferenceSelect
          key={kind}
          resource="share-targets"
          fixedQuery={{ targetType: kind }}
          labelText={l}
          value={value}
          onChange={onChange}
        />
      ) : res[kind] ? (
        <ReferenceSelect resource={res[kind]} labelText={l} value={value} onChange={onChange} />
      ) : (
        <Input
          id={id}
          value={typeof value === 'string' ? value : ''}
          placeholder={
            kind
              ? pick([`输入 ${kind} 资源 ID`, `Enter ${kind} resource ID`])
              : pick(['先选择类型，或输入资源 ID', 'Select type first or enter resource ID'])
          }
          onChange={(e) => onChange?.(e.target.value)}
        />
      );
  } else if (name === 'ownerSource' || name === 'targetSource')
    control = (
      <ReferenceSelect
        resource="marketing-sources"
        labelText={l}
        value={value}
        code
        onChange={onChange}
      />
    );
  else if (name === 'entityId' && translationTargets[String(context.entityType)]) {
    const target = translationTargets[String(context.entityType)];
    control = (
      <ReferenceSelect
        resource={target.list}
        labelText={l}
        value={value}
        code={target.key === 'code'}
        onChange={onChange}
      />
    );
  } else if (name === 'subjectId' && ['PERSON', 'ORG'].includes(String(context.subjectType)))
    control = (
      <ReferenceSelect
        resource={context.subjectType === 'PERSON' ? 'people' : 'orgs'}
        labelText={l}
        value={value}
        onChange={onChange}
      />
    );
  else if (name === 'categories' && f.items?.type === 'string')
    control = (
      <ReferenceSelect
        resource="org-categories"
        labelText={l}
        value={value}
        onChange={onChange}
        multiple
        code
      />
    );
  else if (name === 'regionCode')
    control = (
      <ReferenceSelect resource="regions" labelText={l} value={value} onChange={onChange} code />
    );
  else if (name === 'resourceIds' && ['COURSE', 'STAGE'].includes(String(context.resourceType)))
    control = (
      <ReferenceSelect
        resource={context.resourceType === 'COURSE' ? 'courses' : 'course-stages'}
        labelText={l}
        value={value}
        onChange={onChange}
        multiple
      />
    );
  else if (name === 'buyerId' && ['SCHOOL', 'TEAM'].includes(String(context.buyerType)))
    control = (
      <ReferenceSelect
        resource={context.buyerType === 'SCHOOL' ? 'schools' : 'teams'}
        labelText={l}
        value={value}
        onChange={onChange}
      />
    );
  else if (optionSources[name])
    control = (
      <ReferenceSelect
        resource={optionSources[name]}
        fixedQuery={
          name === 'stageId' && context.courseId ? { targetId: String(context.courseId) } : {}
        }
        labelText={l}
        value={value}
        onChange={onChange}
        multiple={f.type === 'array'}
      />
    );
  else if (['imagePc', 'imageMobile'].includes(name)) {
    const map = isRow(value) ? value : {};
    control = (
      <FileInput
        key={language}
        name={name}
        placement={fieldPlacement(resource, name)}
        savedValue={isRow(savedValue) ? savedValue[language] : null}
        language={language}
        value={map[language]}
        onChange={(v) => onChange({ ...map, [language]: v })}
      />
    );
  } else if (f.format === 'matching-file' || f.items?.format === 'matching-file')
    control = <MatchingFilesInput value={value} onChange={onChange} />;
  else if (f.format === 'org-invoice')
    control = <ModelFileInput value={value} onChange={onChange} invoice />;
  else if (name === 'model3dFileId') control = <ModelFileInput value={value} onChange={onChange} />;
  else if (name.endsWith('FileId'))
    control = (
      <FileInput
        name={name}
        value={value}
        placement={fieldPlacement(resource, name)}
        savedValue={savedValue}
        onChange={onChange}
      />
    );
  else if (f.type === 'boolean')
    control = (
      <Checkbox id={id} checked={value === true} onChange={(e) => onChange(e.target.checked)}>
        {pick(['启用', 'Enabled'])}
      </Checkbox>
    );
  else if (name === 'fixedShippingFeeBase' || name === 'bankPaidYuan')
    control = (
      <InputNumber
        id={id}
        style={{ width: '100%' }}
        prefix="¥"
        min={0.01}
        max={21474836.47}
        precision={2}
        value={typeof value === 'number' ? value / 100 : null}
        onChange={(v) => onChange(v === null ? undefined : Math.round(v * 100))}
      />
    );
  else if (f.type === 'integer' || f.type === 'number')
    control = (
      <InputNumber
        id={id}
        style={{ width: '100%' }}
        value={typeof value === 'number' ? value : null}
        precision={f.type === 'integer' ? 0 : undefined}
        min={f.minimum}
        max={f.maximum}
        onChange={onChange}
      />
    );
  else if (f.format === 'date-time' && name === 'paidAt')
    control = (
      <Input
        id={id}
        type="datetime-local"
        value={settlementTime(text).replace(' ', 'T')}
        onChange={(e) => onChange(receiptInstant(e.target.value))}
      />
    );
  else if (f.format === 'date-time') {
    const date = text ? new Date(text) : null,
      formatted =
        date && !Number.isNaN(+date)
          ? new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
          : '';
    control = (
      <Input
        id={id}
        type="datetime-local"
        value={formatted}
        onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)}
      />
    );
  } else if (f.type === 'array' && (fieldSpec(f.items ?? {}).properties || fileField(name))) {
    const array = Array.isArray(value) ? value : [],
      item = fieldSpec(f.items ?? {}),
      imageKeys = fileField(name) ? imageSlotKeys(array.map(fileId)) : null,
      inlineRemove = !!fieldPlacement(resource, name) && can('file:write');
    control = (
      <Space direction="vertical" style={{ width: '100%' }}>
        {array.map((entry, i) => (
          <div className="desk-subrecord" key={imageKeys?.[i] ?? i}>
            {fileField(name) ? (
              <FileInput
                name={name}
                value={entry}
                placement={fieldPlacement(resource, name, i)}
                savedValue={Array.isArray(savedValue) ? savedValue[i] : null}
                onRemove={
                  inlineRemove ? () => onChange(array.filter((_, j) => j !== i)) : undefined
                }
                onChange={(v) =>
                  onChange(
                    v ? array.map((a, j) => (j === i ? v : a)) : array.filter((_, j) => j !== i),
                  )
                }
              />
            ) : (
              <RecordFields
                schema={item}
                value={isRow(entry) ? entry : {}}
                language={language}
                onChange={(v) => onChange(array.map((a, j) => (j === i ? v : a)))}
              />
            )}
            {!inlineRemove && (
              <Button size="small" onClick={() => onChange(array.filter((_, j) => j !== i))}>
                {pick(['移除', 'Remove'])}
              </Button>
            )}
          </div>
        ))}
        <Button onClick={() => onChange([...array, fileField(name) ? null : initialData(item)])}>
          {pick(['添加', 'Add'])}
        </Button>
      </Space>
    );
  } else if (name === 'targetLocales' || f.type === 'array') {
    const codes = locales.map((l) => l.code);
    const known = ['targetLocales', 'languages', 'fallbackChain', 'enabledLocales'].includes(name)
      ? codes
      : name === 'scenes'
        ? (queryFor('customer-services').scene?.enum ?? [])
        : (f.items?.enum ?? []);
    control = (
      <Select
        id={id}
        mode={known.length ? 'multiple' : 'tags'}
        value={Array.isArray(value) ? value : []}
        options={options(known)}
        onChange={onChange}
        tokenSeparators={['tips', 'mistakes'].includes(name) ? ['\n'] : [',', '，']}
        placeholder={
          ['tips', 'mistakes'].includes(name)
            ? pick(['逐条输入，按回车确认', 'Enter an item, then press Enter'])
            : undefined
        }
      />
    );
  } else if (name === 'allowedSmsCallingCodes')
    control = (
      <Select
        id={id}
        mode="tags"
        value={value === '*' ? ['*'] : Array.isArray(value) ? value : []}
        onChange={(codes) =>
          onChange(codes.at(-1) === '*' ? '*' : codes.filter((v: string) => v !== '*'))
        }
      />
    );
  else if (name === 'channels' && isRow(value))
    control = (
      <Space direction="vertical">
        {Object.entries(value).map(([key, v]) => (
          <label key={key}>
            {key}
            <Select
              aria-label={key}
              mode="multiple"
              value={Array.isArray(v) ? v : []}
              options={options(['EMAIL', 'INBOX', 'SMS'])}
              onChange={(channels) => onChange({ ...value, [key]: channels })}
            />
          </label>
        ))}
      </Space>
    );
  else if (name === 'smsLocaleByCallingCode')
    control = <Entries value={value} onChange={onChange} numeric={false} />;
  else if (f.properties)
    control = (
      <div className="desk-subrecord">
        <RecordFields
          schema={f}
          value={isRow(value) ? value : {}}
          onChange={onChange}
          language={language}
        />
      </div>
    );
  else if (isMap(name))
    control = <Entries value={value} onChange={onChange} numeric={name === 'priceOverrides'} />;
  else if (f.type === 'object' && f.additionalProperties) {
    const map = isRow(value) ? value : {},
      current = typeof map[language] === 'string' ? (map[language] as string) : '';
    const update = (v: string) => onChange({ ...map, [language]: v });
    control = isRich(name) ? (
      <RichTextEditor key={language} value={current} onChange={update} onBusy={onRichUpload} />
    ) : (
      <Input.TextArea
        id={id}
        autoSize={{ minRows: 1, maxRows: 7 }}
        value={current}
        onChange={(e) => update(e.target.value)}
      />
    );
  } else if (name === 'locale' || name === 'sourceLocale')
    control = (
      <Select
        id={id}
        showSearch
        value={text || undefined}
        options={locales.map((l) => ({ value: l.code, label: l.name }))}
        onChange={onChange}
      />
    );
  else if (['body', 'remark', 'reason', 'adminRemark', 'note'].includes(name))
    control = (
      <Input.TextArea id={id} rows={4} value={text} onChange={(e) => onChange(e.target.value)} />
    );
  else
    control = (
      <Input
        id={id}
        value={text}
        maxLength={f.maxLength}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  return (
    <Form.Item
      label={
        name === 'paidAt' && f.format === 'date-time' ? l + pick(['（北京时间）', ' (UTC+8)']) : l
      }
      htmlFor={id}
      required={required}
      extra={
        name === 'kind' && (value === 'AVATAR_3D' || value === 'DRILL_3D')
          ? pick([
              '3D 仅示意节拍、步伐和站位。乐器、旗舞和指挥的技术动作请用真人视频课时。',
              '3D shows beats, steps and positions. Use instructor videos for instrument, guard and conducting technique.',
            ])
          : undefined
      }
    >
      {fieldPlacement(resource, name) ? (
        <ConfigProvider componentDisabled={uploading}>{control}</ConfigProvider>
      ) : (
        control
      )}
    </Form.Item>
  );
}
