import { useImageCrop } from '@xmarching/image-editor';
import { useRef, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Drawer,
  Form,
  Input,
  InputNumber,
  List,
  Popconfirm,
  Select,
  Space,
} from 'antd';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, type Schemas } from '@xmarching/api-types';
import { call, client } from '../api';
import { useDialogGuard, type ReportDialogStatus } from '../content/useDialogLeave';
import { useAuth } from '../auth';
import { pickText, uploadFile } from '../content/content';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { ReferenceSelect } from '../management/Fields';
import { ScheduleReceipts } from './ScheduleReceipts';
import { eventTime, utcTime, TextField, LanguageSelect, FieldGrid } from './EventFields';
type Event = Schemas['AdminEventDto'];
type Slot = Schemas['AdminScheduleDto'];
function ScheduleTeam({
  value,
  onChange,
}: {
  value?: string | null;
  onChange?: (id: string | null) => void;
}) {
  const { pick } = useI18n();
  return (
    <ReferenceSelect
      resource="teams"
      labelText={pick(['选择乐团', 'Choose a team'])}
      value={value ?? undefined}
      onChange={(v) => onChange?.(typeof v === 'string' ? v : null)}
    />
  );
}
export function EventProgram({
  event,
  onClose,
  reportStatus,
}: {
  event: Event;
  onClose: () => void;
  reportStatus: ReportDialogStatus;
}) {
  const { modal, message } = App.useApp();
  const [changed, setChanged] = useState(false);
  const [stale, setStale] = useState(false);
  const [cropping, setCropping] = useState(false);
  const editor = useRef<HTMLDivElement>(null);
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    write = can('event:write'),
    err = useApiErrorHandler(),
    cache = useQueryClient();
  const crop = useImageCrop(locale, 'admin');
  const [slot, setSlot] = useState<Slot | 'new' | null>(null),
    [language, setLang] = useState('zh-CN'),
    [notice, setNotice] = useState(''),
    [file, setFile] = useState<File | null>(null),
    [fileKey, setFileKey] = useState(0);
  const [kind, setKind] = useState<'PHOTO' | 'DOCUMENT'>('PHOTO'),
    [captions, setCaptions] = useState<Record<string, string>>({});
  const [form] = Form.useForm<Schemas['ScheduleInputDto']>(),
    path = { eventId: event.id };
  const slots = useQuery({
    queryKey: ['event-program', event.id, 'slots'],
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/events/{eventId}/schedule-items', { params: { path } })),
  });
  const media = useQuery({
    queryKey: ['event-program', event.id, 'media'],
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/events/{eventId}/media', { params: { path } })),
  });
  const reload = () => cache.invalidateQueries({ queryKey: ['event-program', event.id] });
  const online = () => {
    if (navigator.onLine !== false) return true;
    message.warning(
      pick([
        '当前离线，输入已保留。联网后请手动重试。',
        'Offline. Your edits are still here. Retry when connected.',
      ]),
    );
    return false;
  };
  const openSlot = (v: Slot | 'new') => {
    setNotice('');
    setStale(false);
    setChanged(false);
    form.resetFields();
    form.setFieldsValue(
      v === 'new'
        ? { title: {}, description: {}, sort: slots.data?.length ?? 0 }
        : {
            ...v,
            startAt: eventTime(v.startAt, event.timezone),
            endAt: eventTime(v.endAt, event.timezone),
          },
    );
    setSlot(v);
    requestAnimationFrame(() => editor.current?.scrollIntoView({ block: 'nearest' }));
  };
  const save = useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: async (values: Schemas['ScheduleInputDto']) => {
      const old = slot && slot !== 'new' ? slot : null;
      const body = {
        ...values,
        startAt: utcTime(values.startAt, event.timezone, old?.startAt)!,
        endAt: utcTime(values.endAt ?? '', event.timezone, old?.endAt),
      };
      return old
        ? call(() =>
            client.PATCH('/api/admin/v1/events/{eventId}/schedule-items/{id}', {
              params: { path: { ...path, id: old.id } },
              body: { ...body, expectedUpdatedAt: old.updatedAt },
            }),
          )
        : call(() =>
            client.POST('/api/admin/v1/events/{eventId}/schedule-items', {
              params: { path },
              body,
            }),
          );
    },
    onSuccess: async () => {
      setSlot(null);
      setChanged(false);
      setNotice('');
      await reload();
    },
    onError: (e) => {
      if (e instanceof ApiError && (e.code === 'VERSION_CONFLICT' || e.code === 'NOT_FOUND')) {
        setStale(true);
        setNotice(
          pick([
            '场次已变更或移除。请复制要保留的输入，再从日程列表打开最新内容。',
            'This session changed or was removed. Copy your edits before reopening it from the schedule.',
          ]),
        );
        void slots.refetch();
        return;
      }
      if (e instanceof RangeError)
        setNotice(pick(['请核对赛事当地时间。', 'Check the local event time.']));
      else err(e, form);
    },
  });
  const upload = useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: async () => {
      const f = await uploadFile(file!, kind === 'PHOTO' ? 'CONTENT_IMAGE' : 'DOCUMENT');
      return call(() =>
        client.POST('/api/admin/v1/events/{eventId}/media', {
          params: { path },
          body: {
            type: kind,
            fileId: f.id,
            caption: Object.fromEntries(Object.entries(captions).filter(([, v]) => v.trim())),
            sort: media.data?.length ?? 0,
          },
        }),
      );
    },
    onSuccess: async () => {
      setFile(null);
      setFileKey((k) => k + 1);
      setCaptions({});
      await reload();
    },
    onError: (e) => err(e),
  });
  const remove = useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: async ({ id, section }: { id: string; section: 'media' | 'slot' }) => {
      const params = { path: { ...path, id } };
      if (section === 'media')
        await call(() => client.DELETE('/api/admin/v1/events/{eventId}/media/{id}', { params }));
      else
        await call(() =>
          client.DELETE('/api/admin/v1/events/{eventId}/schedule-items/{id}', { params }),
        );
    },
    onSuccess: reload,
    onError: (e) => err(e),
  });
  const busy = cropping || save.isPending || upload.isPending || remove.isPending;
  const dirty = changed || !!file || Object.values(captions).some((v) => v.trim());
  const leave = useDialogGuard(reportStatus, dirty, busy);
  const switchSlot = (next: Slot | 'new' | null) => {
    if (busy) return;
    const apply = () => {
      if (next) return openSlot(next);
      setNotice('');
      setStale(false);
      setChanged(false);
      setSlot(null);
    };
    if (!changed) return apply();
    modal.confirm({
      title: pick(['放弃本场次未保存的修改？', 'Discard unsaved changes to this session?']),
      okText: pick(['放弃修改', 'Discard']),
      cancelText: pick(['继续编辑', 'Keep editing']),
      onOk: apply,
    });
  };
  const clearFile = () => {
    setFile(null);
    setFileKey((k) => k + 1);
  };
  const selectFile = async (chosen: File) => {
    if (busy) return;
    if (kind === 'DOCUMENT') {
      if (!/\.pdf$/i.test(chosen.name) || (chosen.type && chosen.type !== 'application/pdf')) {
        message.warning(
          pick(['章程和附件请使用 PDF 文件。', 'Select a PDF for rules and attachments.']),
        );
        return;
      }
      setFile(chosen);
      return;
    }
    setCropping(true);
    try {
      const next = await crop.editFile(chosen);
      if (next) setFile(next);
    } catch (error) {
      err(error);
    } finally {
      setCropping(false);
    }
  };
  const removeButton = (id: string, section: 'media' | 'slot') =>
    write && (
      <Popconfirm
        title={pick(['从赛事移除此项？', 'Remove this item from the event?'])}
        onConfirm={() => {
          if (!busy && online()) remove.mutate({ id, section });
        }}
      >
        <Button
          danger
          size="small"
          disabled={busy || (section === 'slot' && !!slot && slot !== 'new' && id === slot.id)}
        >
          {pick(['移除', 'Remove'])}
        </Button>
      </Popconfirm>
    );
  return (
    <Drawer
      rootClassName="event-sheet"
      width="min(780px,100vw)"
      open
      title={pickText(event.name, locale)}
      onClose={() => leave(onClose)}
      keyboard={!busy}
      closable={!busy}
      maskClosable={!busy}
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <LanguageSelect disabled={busy} value={language} onChange={setLang} />
        <Card
          title={pick(['赛事日程', 'Schedule']) + ' · ' + event.timezone}
          extra={
            write && (
              <Button disabled={busy || !slots.isSuccess} onClick={() => switchSlot('new')}>
                {pick(['添加场次', 'Add session'])}
              </Button>
            )
          }
        >
          {slots.isError && <Alert type="error" message={slots.error.message} />}
          <List
            loading={slots.isLoading}
            dataSource={slots.data}
            renderItem={(s) => (
              <List.Item
                actions={[
                  write && (
                    <Button disabled={busy} onClick={() => switchSlot(s)}>
                      {pick(['编辑', 'Edit'])}
                    </Button>
                  ),
                  removeButton(s.id, 'slot'),
                ]}
              >
                <List.Item.Meta
                  title={pickText(s.title, language)}
                  description={eventTime(s.startAt, event.timezone).replace('T', ' ')}
                />
              </List.Item>
            )}
          />
          {slot && (
            <div ref={editor} style={{ scrollMarginBlock: 16 }}>
              <Form
                form={form}
                layout="vertical"
                disabled={busy}
                onValuesChange={() => setChanged(true)}
                onFinish={(v) => {
                  if (!busy && !stale && online()) save.mutate(v);
                }}
              >
                {event.status === 'PUBLISHED' && (
                  <Alert
                    type="info"
                    showIcon
                    message={pick([
                      '保存后立即更新官网。未关联乐团的场次面向本赛事全部有效报名，关联乐团时只需相关报名账号确认。站内信需另行发送。',
                      'Saving updates the public schedule. Shared sessions affect all active registrations. Team sessions require acknowledgement only from affected registrations. Send inbox notices separately.',
                    ])}
                  />
                )}
                {can('team:read') && (
                  <Form.Item
                    name="teamId"
                    label={pick([
                      '关联乐团（留空为公共场次）',
                      'Team (leave empty for a shared session)',
                    ])}
                  >
                    <ScheduleTeam />
                  </Form.Item>
                )}
                <TextField
                  path={['title']}
                  required
                  language={language}
                  label={pick(['场次名称', 'Session title'])}
                />
                <TextField
                  path={['description']}
                  language={language}
                  kind="long"
                  label={pick(['说明', 'Description'])}
                />
                <FieldGrid>
                  <Form.Item
                    name="startAt"
                    label={pick(['开始', 'Start'])}
                    rules={[{ required: true }]}
                  >
                    <Input type="datetime-local" step={1} />
                  </Form.Item>
                  <Form.Item name="endAt" label={pick(['结束', 'End'])}>
                    <Input type="datetime-local" step={1} />
                  </Form.Item>
                  <Form.Item name="sort" label={pick(['排序', 'Sort order'])}>
                    <InputNumber precision={0} />
                  </Form.Item>
                </FieldGrid>
                {notice && (
                  <Alert
                    showIcon
                    role="alert"
                    message={notice}
                    type="error"
                    style={{ marginBottom: 12 }}
                  />
                )}
                <Button
                  htmlType="submit"
                  type="primary"
                  loading={save.isPending}
                  disabled={busy || stale}
                >
                  {pick(['保存场次', 'Save session'])}
                </Button>{' '}
                <Button onClick={() => switchSlot(null)}>{pick(['取消', 'Cancel'])}</Button>
              </Form>
            </div>
          )}
        </Card>
        {can('event:read') && can('registration:read') && <ScheduleReceipts event={event} />}
        <Card title={pick(['相册与资料', 'Photos and documents'])}>
          {crop.dialog}
          {media.isError && <Alert type="error" message={media.error.message} />}
          <List
            loading={media.isLoading}
            dataSource={media.data}
            renderItem={(m) => (
              <List.Item actions={[removeButton(m.id, 'media')]}>
                <a href={m.fileId.url ?? undefined} target="_blank" rel="noreferrer">
                  {pickText(m.caption, language) || m.fileId.id}
                </a>
              </List.Item>
            )}
          />
          {write && (
            <Space direction="vertical" style={{ width: '100%' }}>
              <Select
                aria-label={pick(['资料类型', 'Material type'])}
                style={{ minWidth: 'min(100%, 12rem)' }}
                disabled={busy || !!file}
                value={kind}
                onChange={(val) => {
                  setKind(val);
                  clearFile();
                }}
                options={[
                  { value: 'PHOTO', label: pick(['照片', 'Photo']) },
                  {
                    value: 'DOCUMENT',
                    label: pick(['章程 / 附件（PDF）', 'Rules / attachment (PDF)']),
                  },
                ]}
              />
              <input
                key={fileKey}
                type="file"
                aria-label={pick(['选择文件', 'Choose file'])}
                accept={
                  kind === 'PHOTO' ? 'image/jpeg,image/png,image/webp' : '.pdf,application/pdf'
                }
                style={{ display: 'block', maxWidth: '100%' }}
                disabled={busy || !!file}
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = '';
                  if (chosen) void selectFile(chosen);
                }}
              />
              {file && (
                <Space wrap>
                  <span style={{ overflowWrap: 'anywhere' }}>{file.name}</span>
                  <Button disabled={busy} size="small" onClick={clearFile}>
                    {pick(['重新选文件', 'Choose another file'])}
                  </Button>
                </Space>
              )}
              <Input
                aria-label={pick(['图注或资料名称', 'Caption or document name'])}
                placeholder={pick(['图注或资料名称', 'Caption or document name'])}
                disabled={busy}
                value={captions[language] ?? ''}
                onChange={(e) => setCaptions({ ...captions, [language]: e.target.value })}
              />
              <Button
                loading={upload.isPending}
                disabled={busy || !file || !media.isSuccess}
                onClick={() => {
                  if (!busy && online()) upload.mutate();
                }}
              >
                {pick(['上传并关联赛事', 'Upload and attach'])}
              </Button>
            </Space>
          )}
        </Card>
      </Space>
    </Drawer>
  );
}
