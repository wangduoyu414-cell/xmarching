import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Form,
  type FormInstance,
  Input,
  Select,
  Space,
} from 'antd';
import { Link } from 'react-router';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { webUrl } from '../config';
import { useApiErrorHandler } from '../errors';
import { request, type Row } from '../management/model';
import { useContentLocales } from './content';
import { useDailyLeave } from './useDailyLeave';

export function ContactEditor() {
  const { pick } = useI18n(),
    { message } = App.useApp(),
    errors = useApiErrorHandler(),
    cache = useQueryClient();
  const { locales, defaultLocale } = useContentLocales();
  const [busy, setBusy] = useState(false),
    [dirty, mark] = useState(false),
    [lang, select] = useState('');
  // Each version owns a new Ant Form store, including languages currently unmounted.
  const form = useRef<FormInstance>(null);
  const q = useQuery({
    queryKey: ['desk', 'settings', 'site.contact'],
    queryFn: () => request<Row>('get', 'settings/{key}', { keys: { key: 'site.contact' } }),
    refetchOnWindowFocus: !dirty,
    refetchOnReconnect: !dirty,
  });
  // Freeze the version that the form actually opened. A background refetch must not
  // silently promote an old draft to the newest version.
  const [base, freeze] = useState<Row>();
  const initial = base ?? q.data;
  const language = locales.some((l) => l.code === lang) ? lang : defaultLocale;
  const locked = busy || !locales.some((l) => l.code === language);
  const leave = useDailyLeave(dirty, busy);
  async function save() {
    if (!initial || !form.current || locked || !dirty) return;
    setBusy(true);
    try {
      const saved = await request<Row>('put', 'settings/{key}', {
        keys: { key: 'site.contact' },
        body: { version: initial.version, value: form.current.getFieldsValue(true) },
      });
      cache.setQueryData(['desk', 'settings', 'site.contact'], saved);
      mark(false);
      freeze(undefined);
      await q.refetch();
      message.success(pick(['已更新官网联系方式', 'Public contact updated']));
    } catch (error) {
      errors(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card
      title={pick(['公开联系方式', 'Public contact details'])}
      extra={
        <a href={webUrl(language, '')} target="_blank" rel="noreferrer">
          {pick(['查看官网', 'View website'])} ↗
        </a>
      }
      loading={q.isPending}
    >
      <p>
        {pick([
          '电话、邮箱和地址会更新官网页脚。企业微信客服和各场景的联系方式在「场景客服」单独核对。',
          'These details appear in the footer. Review service contacts and QR codes separately.',
        ])}
      </p>
      {q.isError && <Alert type="error" message={q.error.message} />}
      {initial && (
        <Form
          ref={form}
          layout="vertical"
          disabled={locked}
          key={String(initial.version)}
          initialValues={initial.value as Row}
          onFinish={save}
          onValuesChange={() => {
            freeze(initial);
            mark(true);
          }}
        >
          <Form.Item
            name="email"
            label={pick(['公开邮箱', 'Email'])}
            rules={[{ required: true, type: 'email', max: 254 }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="phone"
            label={pick(['电话', 'Phone'])}
            normalize={(v: string) => (v.trim() ? v : '')}
            extra={pick(['可留空，官网将隐藏电话。', 'Leave blank to hide this number.'])}
          >
            <Input maxLength={100} />
          </Form.Item>
          <Select
            aria-label={pick(['地址语言', 'Address language'])}
            options={locales.map((l) => ({ value: l.code, label: l.name }))}
            value={language}
            style={{ minWidth: 160, marginBottom: 12 }}
            onChange={select}
          />
          <Form.Item key={language} name={['address', language]} label={pick(['地址', 'Address'])}>
            <Input />
          </Form.Item>
          <Space wrap>
            <Button type="primary" loading={busy} disabled={locked || !dirty} htmlType="submit">
              {pick(['确认更新官网联系方式', 'Update website contact'])}
            </Button>
            <Button
              disabled={!dirty || busy}
              onClick={() =>
                leave(() => {
                  form.current?.resetFields();
                  mark(false);
                  freeze(undefined);
                  void q.refetch();
                })
              }
            >
              {pick(['放弃修改', 'Discard changes'])}
            </Button>
          </Space>
        </Form>
      )}
    </Card>
  );
}

const scenes = {
  GENERAL: '通用与页脚',
  EVENT: '赛事',
  TRAINING: '培训与研学',
  SHOP: '文创',
  MEMBERSHIP: '会员',
  COURSE: '课程',
  ORG: '机构',
};
export function ServicePreview() {
  const { pick } = useI18n(),
    { can } = useAuth(),
    [scene, select] = useState<keyof typeof scenes>('GENERAL');
  const { defaultLocale } = useContentLocales();
  const q = useQuery({
    queryKey: ['daily-service', scene, defaultLocale],
    queryFn: () =>
      call(() =>
        client.GET('/api/v1/customer-services', {
          params: { query: { scene, lang: defaultLocale } },
        }),
      ),
  });
  const first = q.data?.find((v) => v.wechatQr);
  return (
    <Card title={pick(['场景客服与企业微信', 'Service contacts and WeCom'])}>
      <p>
        {pick([
          '这里核对官网当前展示的客服。通用列表中的第一个有效二维码用于页脚。客服账号、扫码目标与平台社媒分开维护。',
          'The footer uses the first public QR in General. Service and social accounts are managed separately.',
        ])}
      </p>
      <Space wrap>
        <Select
          aria-label={pick(['咨询场景', 'Service context'])}
          style={{ width: 175 }}
          value={scene}
          onChange={select}
          options={Object.entries(scenes).map(([value, label]) => ({
            value,
            label: pick([label, value]),
          }))}
        />
        {can('cs:read') ? (
          <Link to="/settings/customer-services">
            {pick(['打开客服管理', 'Manage service contacts'])} →
          </Link>
        ) : (
          <span>
            {pick([
              '更换或调整顺序请交给客服管理岗。',
              'Ask a service manager to update or reorder accounts.',
            ])}
          </span>
        )}
      </Space>
      {q.isError ? (
        <Alert type="error" message={q.error.message} />
      ) : q.isPending ? (
        <p>{pick(['读取中…', 'Loading…'])}</p>
      ) : !q.data?.length ? (
        <Empty />
      ) : (
        q.data.map((item) => (
          <div className="daily-service" key={item.id}>
            {item.wechatQr && (
              <a href={item.wechatQr.url} target="_blank" rel="noreferrer">
                <img width={96} src={item.wechatQr.url} alt={item.wechatQr.alt || item.name} />
              </a>
            )}
            <div>
              <strong>{item.name}</strong>{' '}
              {scene === 'GENERAL' &&
                first?.id === item.id &&
                pick([' · 页脚正在使用', ' · Used in footer'])}
              <p>{[item.email, item.phone, item.wechatId].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
        ))
      )}
    </Card>
  );
}
