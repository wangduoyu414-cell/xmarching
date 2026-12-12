import { useImageCrop } from '@xmarching/image-editor';
import { useState } from 'react';
import {
  Alert,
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
import type { Schemas } from '@xmarching/api-types';
import { call, client } from '../api';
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
export function EventProgram({ event, onClose }: { event: Event; onClose: () => void }) {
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
    [caption, setCaption] = useState('');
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
  const edit = (v: Slot | 'new') => {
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
  };
  const save = useMutation({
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
              body,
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
      await reload();
    },
    onError: (e) => {
      if (e instanceof RangeError)
        setNotice(pick(['请核对赛事当地时间。', 'Check the local event time.']));
      else err(e, form);
    },
  });
  const upload = useMutation({
    mutationFn: async () => {
      const f = await uploadFile(file!, kind === 'PHOTO' ? 'CONTENT_IMAGE' : 'DOCUMENT');
      return call(() =>
        client.POST('/api/admin/v1/events/{eventId}/media', {
          params: { path },
          body: {
            type: kind,
            fileId: f.id,
            caption: { [language]: caption },
            sort: media.data?.length ?? 0,
          },
        }),
      );
    },
    onSuccess: async () => {
      setFile(null);
      setFileKey((k) => k + 1);
      setCaption('');
      await reload();
    },
    onError: (e) => err(e),
  });
  const remove = useMutation({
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
  const removeButton = (id: string, section: 'media' | 'slot') =>
    write && (
      <Popconfirm
        title={pick(['从赛事移除此项？', 'Remove this item from the event?'])}
        onConfirm={() => remove.mutate({ id, section })}
      >
        <Button danger size="small" disabled={remove.isPending}>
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
      onClose={onClose}
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <LanguageSelect value={language} onChange={setLang} />
        {notice && <Alert message={notice} type="error" />}
        <Card
          title={pick(['赛事日程', 'Schedule']) + ' · ' + event.timezone}
          extra={
            write && (
              <Button onClick={() => edit('new')}>{pick(['添加场次', 'Add session'])}</Button>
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
                  write && <Button onClick={() => edit(s)}>{pick(['编辑', 'Edit'])}</Button>,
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
            <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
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
              <Button htmlType="submit" type="primary" loading={save.isPending}>
                {pick(['保存场次', 'Save session'])}
              </Button>{' '}
              <Button onClick={() => setSlot(null)}>{pick(['取消', 'Cancel'])}</Button>
            </Form>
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
            <Space direction="vertical">
              <Select
                value={kind}
                onChange={(val) => {
                  setKind(val);
                  setFile(null);
                  setFileKey((k) => k + 1);
                }}
                options={[
                  { value: 'PHOTO', label: pick(['照片', 'Photo']) },
                  { value: 'DOCUMENT', label: pick(['章程 / 附件', 'Rules / attachment']) },
                ]}
              />
              <input
                key={fileKey}
                type="file"
                aria-label={pick(['选择文件', 'Choose file'])}
                accept={kind === 'PHOTO' ? 'image/jpeg,image/png,image/webp' : '.pdf,.docx,.xlsx'}
                onChange={async (e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = '';
                  if (!chosen) return;
                  const next = kind === 'PHOTO' ? await crop.editFile(chosen) : chosen;
                  if (next) setFile(next);
                }}
              />
              {file && <span>{file.name}</span>}
              <Input
                aria-label={pick(['图注或资料名称', 'Caption or document name'])}
                placeholder={pick(['图注或资料名称', 'Caption or document name'])}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
              />
              <Button loading={upload.isPending} disabled={!file} onClick={() => upload.mutate()}>
                {pick(['上传并关联赛事', 'Upload and attach'])}
              </Button>
            </Space>
          )}
        </Card>
      </Space>
    </Drawer>
  );
}
