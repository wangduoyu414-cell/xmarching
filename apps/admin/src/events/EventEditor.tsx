import { useDialogGuard, type ReportDialogStatus } from '../content/useDialogLeave';
import { TranslationReadiness } from '../content/TranslationReadiness';
import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Drawer,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
} from 'antd';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError, type Schemas } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { webUrl } from '../config';
import { pickText, useContentLocales } from '../content/content';
import { EditorVersionNotice } from '../content/EditorVersionNotice';
import { ImageUpload, PlacementPreview, type ImageValue } from '../content/ImageUpload';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { eventTime, FieldGrid, LanguageSelect, TextField, utcTime } from './EventFields';
import { eventPatch, usesEventRevision } from './eventDraft';
type Event = Schemas['AdminEventDto'];
type InputData = Schemas['EventInputDto'];
type Fields = InputData & { cover?: ImageValue | null };
function defaults(row: Event | null): Fields {
  return {
    slug: row?.slug ?? '',
    seasonId: row?.seasonId ?? '',
    name: row?.name ?? {},
    summary: row?.summary ?? {},
    description: row?.description ?? {},
    cover: row?.coverFileId,
    startAt: eventTime(row?.startAt, row?.timezone ?? 'Asia/Shanghai'),
    endAt: eventTime(row?.endAt, row?.timezone ?? 'Asia/Shanghai'),
    timezone: row?.timezone ?? 'Asia/Shanghai',
    country: row?.country ?? 'CN',
    city: row?.city ?? {},
    venue: row?.venue ?? { name: {}, address: {}, lat: null, lng: null },
    divisions: row?.divisions ?? [],
    priceBase: row?.priceBase ?? null,
    priceOverrides: row?.priceOverrides ?? {},
    feeUnit: row?.feeUnit ?? 'PER_TEAM',
    feeNote: row?.feeNote ?? {},
    registrationMode: (row?.registrationMode ?? 'CONTACT') as InputData['registrationMode'],
    allianceRole: (row?.allianceRole ?? 'HOST') as InputData['allianceRole'],
    organizer: row?.organizer ?? {},
    officialUrl: row?.officialUrl ?? null,
    datePrecision: (row?.datePrecision ?? 'DAY') as InputData['datePrecision'],
    quota: row?.quota ?? null,
    memberDiscountRate: row?.memberDiscountRate ?? null,
    registrationOpensAt: eventTime(row?.registrationOpensAt, row?.timezone ?? 'Asia/Shanghai'),
    registrationClosesAt: eventTime(row?.registrationClosesAt, row?.timezone ?? 'Asia/Shanghai'),
    allowInvitationLetter: row?.allowInvitationLetter ?? false,
    notes: row?.notes ?? {},
    featured: row?.featured ?? false,
    seo: row?.seo ?? { title: {}, description: {} },
    sort: row?.sort ?? 0,
  };
}
export function EventEditor({
  row,
  reportStatus,
  onClose,
  onSaved,
  onReload,
  onRevise,
}: {
  row: Event | null;
  reportStatus: ReportDialogStatus;
  onClose: () => void;
  onSaved: (row: Event) => void;
  onReload: (row: Event) => void;
  onRevise: (id: string) => void;
}) {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    error = useApiErrorHandler(),
    write = can('event:write') && !row?.deletedAt;
  const { defaultLocale } = useContentLocales();
  const publicEvent = usesEventRevision(row?.status);
  const [form] = Form.useForm<Fields>(),
    [language, setLang] = useState(defaultLocale),
    [uploading, setUploading] = useState(false),
    [reloading, setReloading] = useState(false),
    [conflict, setConflict] = useState(false),
    [seasonPage, setSeasonPage] = useState(1),
    [problem, setProblem] = useState('');
  const seasons = useQuery({
    queryKey: ['seasons', 'select', seasonPage],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/seasons', {
          params: { query: { page: seasonPage, pageSize: 100 } },
        }),
      ),
    enabled: can('season:read'),
  });
  const mode = Form.useWatch('registrationMode', form);
  const currentDraft = Form.useWatch([], form) as Record<string, unknown> | undefined;
  const original = defaults(row);
  const scheduleChanged =
    !!row &&
    ['startAt', 'endAt', 'timezone'].some(
      (key) =>
        currentDraft &&
        Object.hasOwn(currentDraft, key) &&
        currentDraft[key] !== original[key as keyof Fields],
    );
  const save = useMutation({
    mutationFn: async () => {
      const { cover, ...v } = form.getFieldsValue(true);
      const body: InputData = {
        ...v,
        officialUrl: v.officialUrl?.trim() || null,
        coverFileId: cover?.id ?? null,
        startAt: utcTime(v.startAt, v.timezone, row?.startAt)!,
        endAt: utcTime(v.endAt, v.timezone, row?.endAt)!,
        registrationOpensAt: utcTime(
          v.registrationOpensAt ?? '',
          v.timezone,
          row?.registrationOpensAt,
        ),
        registrationClosesAt: utcTime(
          v.registrationClosesAt ?? '',
          v.timezone,
          row?.registrationClosesAt,
        ),
      };
      return row
        ? call(() =>
            client.PATCH('/api/admin/v1/events/{id}', {
              params: { path: { id: row.id } },
              body: eventPatch(row, body),
            }),
          )
        : call(() => client.POST('/api/admin/v1/events', { body }));
    },
    onSuccess: onSaved,
    onError: (e) => {
      if (e instanceof RangeError)
        setProblem(
          pick(['请核对当地时间和 IANA 时区。', 'Check local dates and the IANA time zone.']),
        );
      else {
        if (e instanceof ApiError && e.code === 'VERSION_CONFLICT') setConflict(true);
        error(e, form);
      }
    },
  });
  const label = (zh: string, en: string) => pick([zh, en]);
  const busy = save.isPending || uploading || reloading;
  const leave = useDialogGuard(reportStatus, form.isFieldsTouched(), busy);
  const localized = (
    key: string,
    zh: string,
    en: string,
    kind: 'text' | 'rich' | 'long' = 'text',
  ) => (
    <TextField
      path={[key]}
      language={language}
      label={label(zh, en)}
      kind={kind}
      readOnly={!write || busy}
      onBusy={setUploading}
      required={key === 'name'}
    />
  );
  const time = (key: string, zh: string, en: string, required: boolean) => (
    <Form.Item name={key} label={label(zh, en)} rules={[{ required }]}>
      <Input type="datetime-local" step={1} />
    </Form.Item>
  );
  const money = {
    getValueProps: (n: number | null) => ({ value: n == null ? null : n / 100 }),
    normalize: (n: number | null) => (n == null ? null : Math.round(n * 100)),
  };
  return (
    <Drawer
      rootClassName="event-sheet"
      open
      width="min(880px,100vw)"
      title={row ? pickText(row.name, locale) : label('新建赛事', 'New event')}
      onClose={() => leave(onClose)}
      extra={
        write && (
          <Button
            type="primary"
            loading={save.isPending}
            disabled={busy || conflict || (publicEvent && !form.isFieldsTouched())}
            onClick={() => form.submit()}
          >
            {publicEvent ? label('保存业务设置', 'Save settings') : label('保存草稿', 'Save draft')}
          </Button>
        )
      }
    >
      {problem && <Alert type="error" message={problem} />}
      {row && conflict && !busy && (
        <EditorVersionNotice
          reload={async () => {
            setReloading(true);
            try {
              onReload(
                await call(() =>
                  client.GET('/api/admin/v1/events/{id}', { params: { path: { id: row.id } } }),
                ),
              );
            } catch (e) {
              error(e);
            } finally {
              setReloading(false);
            }
          }}
        />
      )}
      {row && publicEvent && !row.deletedAt && (
        <Alert
          showIcon
          type={row.hasDraft && write ? 'warning' : 'info'}
          style={{ marginBottom: 12 }}
          message={label(
            '赛事名称、摘要、封面和介绍由图文改稿单独审核发布。',
            'Name, summary, cover and description are reviewed and published separately.',
          )}
          description={
            write &&
            label(
              row.hasDraft
                ? '保存业务设置会立即生效，并使待审图文过期。请先处理改稿。'
                : '保存后赛程、费用和报名设置等业务变更立即生效。',
              row.hasDraft
                ? 'Saving settings takes effect immediately and makes the pending revision stale. Review it first.'
                : 'Schedule, fees and registration changes take effect immediately on save.',
            )
          }
          action={
            write || can('event:content') || row.hasDraft ? (
              <Button onClick={() => leave(() => onRevise(row.id))}>
                {row.hasDraft
                  ? label('查看改稿', 'View revision')
                  : label('图文改稿', 'Revise content')}
              </Button>
            ) : (
              <Button
                href={webUrl(language, '/events/' + encodeURIComponent(row.slug))}
                target="_blank"
                rel="noreferrer"
              >
                {label('查看官网原文', 'View live event')}
              </Button>
            )
          }
        />
      )}
      <Space style={{ marginBottom: 12 }}>
        {label('内容语言', 'Content language')}{' '}
        <LanguageSelect disabled={busy} value={language} onChange={setLang} />
      </Space>
      {scheduleChanged && (
        <Alert
          style={{ marginBottom: 12 }}
          type="warning"
          showIcon
          message={pick([
            '日期或时区有改动，请核对各语言图文中的日期说明。',
            'Dates or timezone changed. Check date references in every language description.',
          ])}
        />
      )}
      <TranslationReadiness
        kind="EVENT"
        record={row ?? {}}
        language={language}
        draft={currentDraft}
        dirty={form.isFieldsTouched()}
        onSelectLanguage={busy ? undefined : setLang}
      />
      <Form
        form={form}
        layout="vertical"
        initialValues={defaults(row)}
        disabled={!write || busy}
        onFinish={() => {
          if (write && !busy && !conflict && (!publicEvent || form.isFieldsTouched()))
            save.mutate();
        }}
      >
        <FieldGrid>
          <Form.Item name="seasonId" label={label('赛季', 'Season')} rules={[{ required: true }]}>
            <Select
              options={seasons.data?.items.map((s) => ({
                value: s.id,
                label: pickText(s.name, locale),
              }))}
              loading={seasons.isLoading}
              popupRender={(menu) => (
                <>
                  {menu}
                  {(seasons.data?.total ?? 0) > 100 && (
                    <Space>
                      <Button
                        disabled={seasonPage === 1}
                        onClick={() => setSeasonPage(seasonPage - 1)}
                      >
                        ‹
                      </Button>
                      <Button
                        disabled={seasonPage * 100 >= (seasons.data?.total ?? 0)}
                        onClick={() => setSeasonPage(seasonPage + 1)}
                      >
                        ›
                      </Button>
                    </Space>
                  )}
                </>
              )}
            />
          </Form.Item>
          <Form.Item
            name="slug"
            label={label('网址标识', 'URL slug')}
            rules={[{ required: true, pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, min: 3, max: 80 }]}
          >
            <Input />
          </Form.Item>
        </FieldGrid>
        {(!publicEvent || row?.deletedAt) && (
          <>
            {localized('name', '赛事名称', 'Event name')}
            {localized('summary', '摘要', 'Summary', 'long')}
            <Form.Item name="cover" label={label('封面', 'Cover')}>
              {write && (can('file:write') || can('file:content')) ? (
                <ImageUpload
                  placement="event"
                  savedId={row?.coverFileId?.id ?? null}
                  onBusy={setUploading}
                />
              ) : (
                <div>
                  {row?.coverFileId && (
                    <PlacementPreview placement="event" value={row.coverFileId} />
                  )}
                </div>
              )}
            </Form.Item>
            {localized('description', '赛事介绍与章程', 'Description and rules', 'rich')}
          </>
        )}
        <FieldGrid>
          <Form.Item
            name="timezone"
            label={label('赛事时区（IANA）', 'Event time zone (IANA)')}
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="country"
            label={label('国家或地区（两位代码）', 'Country or region (two-letter code)')}
            rules={[{ required: true, pattern: /^[A-Z]{2}$/ }]}
          >
            <Input maxLength={2} />
          </Form.Item>
          {time('startAt', '当地开始时间', 'Local start', true)}
          {time('endAt', '当地结束时间', 'Local end', true)}
        </FieldGrid>
        {localized('city', '城市', 'City')}
        <FieldGrid>
          <TextField path={['venue', 'name']} language={language} label={label('场馆', 'Venue')} />
          <TextField
            path={['venue', 'address']}
            language={language}
            label={label('地址', 'Address')}
          />
        </FieldGrid>
        <FieldGrid>
          <Form.Item
            name="allianceRole"
            label={label('联盟在本赛事中的角色', 'Alliance role')}
            extra={label(
              '“收录”用于全球赛历里的外部赛事（如 DCI、DCA），需要填写主办方与官网。',
              'Use “Listed” for external events in the global calendar; add the organizer and website.',
            )}
          >
            <Select
              options={[
                { value: 'HOST', label: label('主办', 'Host') },
                { value: 'ORGANIZER', label: label('承办', 'Organizer') },
                { value: 'CO_ORGANIZER', label: label('协办', 'Co-organizer') },
                { value: 'PARTICIPANT', label: label('参与', 'Participant') },
                { value: 'LISTED', label: label('收录（外部赛事）', 'Listed (external)') },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="datePrecision"
            label={label('日期精度', 'Date precision')}
            extra={label(
              '规划阶段只知道月份或尚未定档时，前台显示“7 月”或“时间待定”。',
              'While planning, the site shows only the month or “To be announced”.',
            )}
          >
            <Select
              options={[
                { value: 'DAY', label: label('确定到日', 'Exact dates') },
                { value: 'MONTH', label: label('只确定月份', 'Month only') },
                { value: 'TBD', label: label('时间待定', 'To be announced') },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="officialUrl"
            label={label('赛事官网', 'Official website')}
            rules={[{ type: 'url' }]}
          >
            <Input placeholder="https://" />
          </Form.Item>
        </FieldGrid>
        {localized('organizer', '主办方', 'Organizer')}
        <FieldGrid>
          <Form.Item name="registrationMode" label={label('报名方式', 'Entry method')}>
            <Select
              options={[
                { value: 'CONTACT', label: label('联系组委会', 'Contact organizer') },
                { value: 'ONLINE', label: label('在线报名', 'Online entry') },
                { value: 'EXTERNAL', label: label('到赛事官网报名', 'On the official website') },
              ]}
            />
          </Form.Item>
          <Form.Item name="feeUnit" label={label('计价单位', 'Fee unit')}>
            <Select
              options={[
                { value: 'PER_TEAM', label: label('每队', 'Per team') },
                { value: 'PER_PERSON', label: label('每人', 'Per person') },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="priceBase"
            label={label('基本费用（人民币元）', 'Base fee (CNY)')}
            {...money}
          >
            <InputNumber min={0} precision={2} />
          </Form.Item>
          {mode === 'ONLINE' && (
            <>
              <Form.Item name="quota" label={label('队伍名额', 'Team capacity')}>
                <InputNumber min={0} precision={0} />
              </Form.Item>
              <Form.Item
                name="memberDiscountRate"
                label={label('会员费率（0–1）', 'Member rate (0–1)')}
              >
                <InputNumber min={0} max={1} precision={3} />
              </Form.Item>
            </>
          )}
          {time('registrationOpensAt', '报名开放（当地时间）', 'Registration opens (local)', false)}
          {time(
            'registrationClosesAt',
            '报名截止（当地时间）',
            'Registration closes (local)',
            false,
          )}
        </FieldGrid>
        {localized('feeNote', '收费说明', 'Fee details', 'long')}
        <Form.List name="divisions">
          {(fields, { add, remove }) => (
            <Space direction="vertical" style={{ width: '100%' }}>
              {fields.map((f) => (
                <Card
                  size="small"
                  key={f.key}
                  title={label('组别', 'Division')}
                  extra={
                    write && (
                      <Button onClick={() => remove(f.name)}>{label('移除', 'Remove')}</Button>
                    )
                  }
                >
                  <FieldGrid>
                    <Form.Item
                      name={[f.name, 'code']}
                      label={label('代码', 'Code')}
                      rules={[{ required: true, pattern: /^[A-Za-z0-9_-]{1,30}$/ }]}
                    >
                      <Input />
                    </Form.Item>
                    <Form.Item
                      name={[f.name, 'priceBase']}
                      label={label('组别费用（人民币元）', 'Division fee (CNY)')}
                      {...money}
                    >
                      <InputNumber min={0} precision={2} />
                    </Form.Item>
                  </FieldGrid>
                  <TextField
                    path={[f.name, 'name']}
                    language={language}
                    label={label('组别名称', 'Division name')}
                    required
                  />
                </Card>
              ))}
              {write && (
                <Button onClick={() => add({ name: {}, priceOverrides: {} })}>
                  {label('添加组别', 'Add division')}
                </Button>
              )}
            </Space>
          )}
        </Form.List>
        {localized('notes', '注意事项', 'Entry notes', 'long')}
        <Form.Item name="featured" valuePropName="checked">
          <Checkbox>{label('推荐赛事', 'Featured event')}</Checkbox>
        </Form.Item>
        <Form.Item name="allowInvitationLetter" valuePropName="checked">
          <Checkbox>{label('接受邀请函申请', 'Accept invitation letter requests')}</Checkbox>
        </Form.Item>
      </Form>
    </Drawer>
  );
}
