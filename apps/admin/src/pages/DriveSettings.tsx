import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Schemas } from '@xmarching/api-types';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Collapse,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Switch,
  Typography,
} from 'antd';
import { useState } from 'react';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';

type Settings = Schemas['DriveSettingsDto'];
type Config = Schemas['DriveAdminDto'];
type Draft = Omit<Settings, 'levels' | 'packs'> & {
  quotas: Record<string, number | null>;
  packs: Array<Omit<Settings['packs'][number], 'amount'> & { price: number }>;
};
const queryKey = ['drive-settings'];
export function DriveSettings() {
  const { pick } = useI18n();
  const { can } = useAuth();
  if (!can('setting:read')) return null;
  return (
    <Collapse
      style={{ marginBottom: 16 }}
      items={[
        {
          key: 'drive',
          label: (
            <strong>
              {pick(['作品云盘 · 容量与扩容包', 'Project drive · storage and plans'])}
            </strong>
          ),
          children: <DriveEditor />,
        },
      ]}
    />
  );
}
function DriveEditor() {
  const { pick } = useI18n();
  const query = useQuery({
    queryKey,
    queryFn: () => call(() => client.GET('/api/admin/v1/drive/settings')),
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  if (query.isError || !query.data)
    return query.isError ? (
      <Alert
        type="error"
        message={query.error.message}
        action={<Button onClick={() => void query.refetch()}>{pick(['重新加载', 'Retry'])}</Button>}
      />
    ) : (
      <Card loading />
    );
  if (query.data.trial)
    return (
      <Alert
        type="info"
        showIcon
        message={pick(['验收站个人试用 · 每人 16 MiB', 'Private trial · 16 MiB per invited user'])}
        description={pick([
          '仅指定账号可以管理自己的工程文件。试用期间锁定容量和销售设置。',
          'Only invited accounts may manage their own files. Capacity and sales settings are locked during this trial.',
        ])}
      />
    );
  return <DriveForm key={query.data.settings.version} value={query.data} />;
}
function DriveForm({ value }: { value: Config }) {
  const { pick } = useI18n();
  const { can } = useAuth();
  const [form] = Form.useForm<Draft>();
  const cache = useQueryClient();
  const { modal, message } = App.useApp();
  const handleError = useApiErrorHandler();
  const [saving, setSaving] = useState(false);
  const active = Form.useWatch('enabled', form);
  const s = value.settings;
  const required = [{ required: true, message: pick(['请填写', 'Required']) }];
  const initial = {
    ...s,
    quotas: Object.fromEntries(s.levels.map((l) => [l.levelId, l.sizeMiB])),
    packs: s.packs.map((p) => ({ ...p, price: p.amount / 100 })),
  };
  function submit(d: Draft) {
    const levels = value.levels.flatMap((l) => {
      const sizeMiB = d.quotas?.[l.levelId];
      return sizeMiB ? [{ levelId: l.levelId, sizeMiB }] : [];
    });
    const packs = (d.packs ?? []).map((p) => ({
      name: p.name.trim(),
      sizeMiB: p.sizeMiB,
      days: p.days,
      amount: Math.round(p.price * 100),
    }));
    const salesEnabled = d.enabled && d.salesEnabled;
    if (d.memberMiB < d.baseMiB || levels.some((l) => l.sizeMiB < d.baseMiB))
      return void message.error(
        pick(['会员空间不能低于基础空间', 'Member capacity must cover the base allocation']),
      );
    if (salesEnabled && !packs.length)
      return void message.error(pick(['请先添加容量包', 'Add a plan before opening sales']));
    if (
      packs.some((p) => !p.name) ||
      new Set(packs.map((p) => p.name.toLowerCase())).size !== packs.length
    )
      return void message.error(
        pick(['请填写不同的容量包名称', 'Plan names must be unique and non-empty']),
      );
    const body: Settings = {
      version: s.version,
      enabled: d.enabled,
      salesEnabled,
      baseMiB: d.baseMiB,
      memberMiB: d.memberMiB,
      maxFileMiB: d.maxFileMiB,
      formats: d.formats,
      packs,
      levels,
    };
    modal.confirm({
      title: pick(['保存云盘设置', 'Save project drive settings']),
      content: (
        <div>
          <p>
            {d.enabled ? pick(['允许上传', 'Uploads on']) : pick(['暂停上传', 'Uploads paused'])} ·{' '}
            {salesEnabled ? pick(['允许销售', 'Sales on']) : pick(['暂停销售', 'Sales paused'])}
          </p>
          <p>
            {pick([
              '容量调整立即影响现有用户。超额保留原文件，已下单的价格和权益不变。',
              'Capacity changes take effect immediately. Existing files and order terms are preserved.',
            ])}
          </p>
        </div>
      ),
      onOk: async () => {
        setSaving(true);
        try {
          const updated = await call(() => client.PUT('/api/admin/v1/drive/settings', { body }));
          cache.setQueryData(queryKey, updated);
          void message.success(pick(['云盘设置已保存', 'Drive settings saved']));
        } catch (e) {
          handleError(e);
        } finally {
          setSaving(false);
        }
      },
    });
  }
  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={initial}
      disabled={!can('setting:write') || saving}
      onFinish={submit}
    >
      <Typography.Paragraph type="secondary">
        {pick(['已存储', 'Stored'])} {value.fileCount} {pick(['个文件', 'files'])} ·{' '}
        {(value.usedBytes / 1048576).toLocaleString(undefined, { maximumFractionDigits: 2 })} MiB ·
        1024 MiB = 1 GiB
      </Typography.Paragraph>
      <Row gutter={16}>
        <Col xs={12} md={6}>
          <Form.Item
            name="enabled"
            label={pick(['允许上传', 'Enable uploads'])}
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
        </Col>
        <Col xs={12} md={6}>
          <Form.Item
            name="salesEnabled"
            label={pick(['开放扩容购买', 'Enable sales'])}
            valuePropName="checked"
          >
            <Switch disabled={!active || !can('setting:write') || saving} />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item name="formats" label={pick(['文件格式', 'File formats'])} rules={required}>
            <Select
              mode="multiple"
              options={value.supportedFormats.map((f) => ({ label: f, value: f }))}
            />
          </Form.Item>
        </Col>
      </Row>
      <Row gutter={16}>
        {(
          [
            ['baseMiB', pick(['基础空间', 'Base storage'])],
            ['memberMiB', pick(['会员默认空间', 'Member default'])],
            ['maxFileMiB', pick(['单文件上限', 'Per file'])],
          ] as const
        ).map(([key, label]) => (
          <Col key={key} xs={24} md={8}>
            <Form.Item name={key} label={label + ' (MiB)'} rules={required}>
              <InputNumber
                style={{ width: '100%' }}
                min={1}
                max={key === 'maxFileMiB' ? 512 : 1048576}
                precision={0}
              />
            </Form.Item>
          </Col>
        ))}
      </Row>
      <Typography.Title level={5}>{pick(['联盟会员等级', 'Alliance membership'])}</Typography.Title>
      <Typography.Paragraph type="secondary">
        {pick([
          '按生效等级取代基础空间。留空沿用会员默认空间。',
          'An active tier replaces base storage. Blank tiers use the member default.',
        ])}
      </Typography.Paragraph>
      <Row gutter={16}>
        {value.levels.map((l) => (
          <Col xs={24} md={8} key={l.levelId}>
            <Form.Item label={l.name + ' (MiB)'} name={['quotas', l.levelId]}>
              <InputNumber
                style={{ width: '100%' }}
                min={1}
                max={1048576}
                precision={0}
                placeholder={pick(['沿用默认', 'Use default'])}
              />
            </Form.Item>
          </Col>
        ))}
      </Row>
      <Typography.Title level={5}>{pick(['扩容包', 'Extra storage'])}</Typography.Title>
      <Typography.Paragraph type="secondary">
        {pick([
          '每笔独立计时，可叠加，不自动续费。仅在收款通道和购买资格均可用时展示。',
          'Plans stack and expire independently. No automatic renewal. Requires an eligible buyer and payment channel.',
        ])}
      </Typography.Paragraph>
      <Form.List name="packs">
        {(items, { add, remove }) => (
          <>
            {items.map((item) => (
              <Card key={item.key} size="small" style={{ marginBottom: 12 }}>
                <Row gutter={12} align="middle">
                  <Col xs={24} md={7}>
                    <Form.Item
                      label={pick(['名称', 'Name'])}
                      name={[item.name, 'name']}
                      rules={required}
                    >
                      <Input maxLength={60} />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={5}>
                    <Form.Item
                      label={pick(['容量 (MiB)', 'Storage (MiB)'])}
                      name={[item.name, 'sizeMiB']}
                      rules={required}
                    >
                      <InputNumber style={{ width: '100%' }} min={1} max={1048576} precision={0} />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={4}>
                    <Form.Item
                      label={pick(['有效天数', 'Days'])}
                      name={[item.name, 'days']}
                      rules={required}
                    >
                      <InputNumber style={{ width: '100%' }} min={1} max={3660} precision={0} />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={5}>
                    <Form.Item
                      label={pick(['售价（元）', 'Price (CNY)'])}
                      name={[item.name, 'price']}
                      rules={required}
                    >
                      <InputNumber
                        style={{ width: '100%' }}
                        min={0.01}
                        max={100000}
                        precision={2}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={3}>
                    <Button type="link" danger onClick={() => remove(item.name)}>
                      {pick(['移除', 'Remove'])}
                    </Button>
                  </Col>
                </Row>
              </Card>
            ))}
            {items.length < 8 && (
              <Button onClick={() => add()}>{pick(['添加容量包', 'Add plan'])}</Button>
            )}
          </>
        )}
      </Form.List>
      {can('setting:write') && (
        <Space wrap style={{ marginTop: 20, display: 'flex' }}>
          <Button type="primary" htmlType="submit" loading={saving}>
            {pick(['保存云盘设置', 'Save drive settings'])}
          </Button>
          <Button onClick={() => void cache.invalidateQueries({ queryKey })}>
            {pick(['重新读取', 'Reload'])}
          </Button>
        </Space>
      )}
    </Form>
  );
}
