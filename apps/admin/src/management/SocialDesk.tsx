import { useDailyLeave } from '../content/useDailyLeave';
import { useRef, useState } from 'react';
import { ArrowDownOutlined, ArrowUpOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Drawer,
  Empty,
  Form,
  Input,
  Popconfirm,
  Select,
  Space,
  Spin,
  Switch,
  Tag,
} from 'antd';
import { ApiError, type Schemas } from '@xmarching/api-types';
import {
  markPath,
  platformLabel,
  platforms,
  placements,
  type Placement,
  type Platform,
} from '@xmarching/api-types/social';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { WEB_ORIGIN } from '../config';
import { useI18n, type Bilingual } from '../i18n';
import { FileInput, UploadActivity } from './Fields';
import type { ImageValue } from '../content/ImageUpload';
import './social-desk.css';

type Item = Schemas['SocialSettingItemDto'];
type Draft = Omit<Item, 'iconFileId' | 'qrFileId'> & {
  id: string;
  icon?: ImageValue;
  qr?: ImageValue;
  placements: Placement[];
};
const names: Record<Placement, Bilingual> = {
  QUICK: ['快捷入口（桌面侧栏 / 手机页头）', 'Quick access (rail / mobile header)'],
  FOOTER: ['全站页脚', 'Site footer'],
  ABOUT: ['关于联盟', 'About the alliance'],
  DETAIL: ['文章和赛事详情', 'Articles and event details'],
};
const settingKey = { key: 'site.social' };
const read = () =>
  call(() => client.GET('/api/admin/v1/settings/{key}', { params: { path: settingKey } }));
function editEntry(e: Item, urls: Record<string, string> = {}): Draft {
  const { qrFileId, iconFileId, ...rest } = e;
  return {
    ...rest,
    id: e.id ?? e.platform,
    placements: e.placements ?? [...placements],
    icon: iconFileId ? { id: iconFileId, url: urls[iconFileId] ?? null } : undefined,
    qr: qrFileId ? { id: qrFileId, url: urls[qrFileId] ?? null } : undefined,
  };
}
function serialize(entry: Draft): Item {
  return {
    id: entry.id,
    platform: entry.platform,
    enabled: entry.enabled,
    placements: entry.placements,
    ...(entry.label?.trim() ? { label: entry.label.trim() } : {}),
    ...(entry.accountName?.trim() ? { accountName: entry.accountName.trim() } : {}),
    ...(entry.url?.trim() ? { url: entry.url.trim() } : {}),
    ...(entry.icon ? { iconFileId: entry.icon.id } : {}),
    ...(entry.qr ? { qrFileId: entry.qr.id } : {}),
  };
}
function Logo({ entry }: { entry: Draft }) {
  return (
    <img
      className="desk-social-mark"
      alt=""
      src={entry.icon?.url ?? WEB_ORIGIN + markPath(entry.platform)}
    />
  );
}
export function SocialDesk() {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp(),
    cache = useQueryClient();
  const q = useQuery({ queryKey: ['desk', 'settings', 'site.social'], queryFn: read });
  const [draft, setDraft] = useState<Draft[] | null>(null),
    [version, setVersion] = useState(0),
    [active, activate] = useState<string>(),
    [saving, setSaving] = useState(false),
    [uploads, setUploads] = useState(0),
    [error, setError] = useState(''),
    [conflict, setConflict] = useState(false);
  const savingRef = useRef(false);
  const entries = (Array.isArray(q.data?.value) ? q.data.value : []) as Item[];
  const [baseline, setBaseline] = useState('');
  const begin = (items: Item[], v: number, urls: Record<string, string> = {}) => {
    const rows = items.map((e) => editEntry(e, urls));
    setBaseline(JSON.stringify(rows.map(serialize)));
    setDraft(rows);
    setVersion(v);
    activate(rows[0]?.id);
    setConflict(false);
    setError('');
  };
  const row = draft?.find((e) => e.id === active),
    locked = saving || uploads > 0;
  const leave = useDailyLeave(!!draft && JSON.stringify(draft.map(serialize)) !== baseline, locked);
  const cancel = () => leave(() => setDraft(null));
  const update = (change: Partial<Draft>) =>
    setDraft((current) => current?.map((e) => (e.id === active ? { ...e, ...change } : e)) ?? null);
  const move = (id: string, by: number) =>
    setDraft((current) => {
      if (!current) return null;
      const next = [...current],
        i = next.findIndex((e) => e.id === id);
      if (i + by < 0 || i + by >= next.length) return current;
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  const add = () => {
    const id = crypto.randomUUID();
    const used = new Set(draft?.map((a) => a.platform));
    const platform = (Object.keys(platforms) as Platform[]).find((p) => !used.has(p)) ?? 'CUSTOM';
    setDraft((d) => [...(d ?? []), { id, platform, enabled: false, placements: [...placements] }]);
    activate(id);
    setError('');
  };
  const save = async () => {
    if (!draft || locked || conflict || savingRef.current) return;
    setError('');
    for (const a of draft) {
      let msg = '';
      if (a.enabled && !a.accountName?.trim() && !a.url?.trim() && !a.qr)
        msg = pick([
          '展示中的账号至少需要账号名、主页链接或二维码。',
          'A visible account needs a name, profile URL or QR code.',
        ]);
      else if (a.enabled && a.platform === 'CUSTOM' && !a.label?.trim())
        msg = pick(['请填写自定义平台名称。', 'Name the custom platform.']);
      else if (a.enabled && !a.placements.length)
        msg = pick(['请选择至少一个展示位置。', 'Select a display location.']);
      else if (a.url?.trim())
        try {
          const u = new URL(a.url.trim());
          if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password)
            throw new Error();
        } catch {
          msg = pick([
            '请输入不含登录信息的完整 HTTP 或 HTTPS 主页链接。',
            'Enter an absolute HTTP or HTTPS profile URL without credentials.',
          ]);
        }
      if (msg) {
        activate(a.id);
        setError(msg);
        return;
      }
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await call(() =>
        client.PUT('/api/admin/v1/settings/{key}', {
          params: { path: settingKey },
          body: { value: draft.map(serialize), version, socialFormat: 2 },
        }),
      );
      cache.setQueryData(['desk', 'settings', 'site.social'], result);
      setDraft(null);
      message.success(pick(['官网社媒设置已保存', 'Social accounts saved']));
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.code === 'VERSION_CONFLICT') setConflict(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const summary = (a: Draft) => (
    <>
      <Logo entry={a} />
      <div>
        <strong>{platformLabel(a.platform, locale, a.label)}</strong>
        <small>
          {a.accountName || a.url || pick(['未填写账号名', 'No account name'])} ·{' '}
          {[a.url && pick(['可跳转', 'Link']), a.qr && pick(['可扫码', 'QR'])]
            .filter(Boolean)
            .join(' / ') || pick(['仅账号名', 'Name only'])}
        </small>
      </div>
      <Tag color={a.enabled ? 'green' : undefined}>
        {a.enabled ? pick(['展示', 'Visible']) : pick(['隐藏', 'Hidden'])}
      </Tag>
    </>
  );
  return (
    <Card
      title={pick(['官方社媒账号', 'Official social accounts'])}
      extra={
        (can('setting:write') || can('setting:content')) &&
        q.data && (
          <Button
            icon={<EditOutlined />}
            onClick={() => begin(entries, q.data!.version, q.data!.imageUrls)}
          >
            {pick(['管理账号', 'Manage accounts'])}
          </Button>
        )
      }
    >
      <p className="desk-social-help">
        {pick([
          '按列表顺序展示已启用的账号。快捷栏优先显示前四个，其他账号从“全部账号”进入。',
          'Enabled accounts appear in list order. Quick access shows the first four; the rest are under All accounts.',
        ])}
      </p>
      {q.isLoading ? (
        <Spin />
      ) : q.isError ? (
        <Alert showIcon type="error" message={q.error.message} />
      ) : entries.length ? (
        <ul className="desk-social-list">
          {entries.map((e) => {
            const a = editEntry(e, q.data?.imageUrls);
            return (
              <li key={a.id}>
                <div className="desk-social-summary">{summary(a)}</div>
                <small>{a.placements.map((k) => pick(names[k])).join(' · ')}</small>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty description={pick(['尚未配置社媒账号', 'No social accounts configured'])} />
      )}
      <Drawer
        open={!!draft}
        width="min(720px, 100vw)"
        rootClassName="event-sheet"
        title={pick(['管理官方社媒账号', 'Manage official social accounts'])}
        onClose={cancel}
        footer={
          <Space>
            <Button disabled={locked} onClick={cancel}>
              {pick(['取消', 'Cancel'])}
            </Button>
            <Button
              type="primary"
              disabled={uploads > 0 || conflict}
              loading={saving}
              onClick={() => void save()}
            >
              {pick(['保存并更新官网', 'Save to website'])}
            </Button>
          </Space>
        }
      >
        {draft && (
          <>
            <div className="desk-social-tools">
              <span>{pick(['账号顺序与展示位置', 'Account order and visibility'])}</span>
              <Button icon={<PlusOutlined />} disabled={locked || draft.length >= 48} onClick={add}>
                {pick(['添加账号', 'Add account'])}
              </Button>
            </div>
            <ol className="desk-social-order">
              {draft.map((a, i) => (
                <li key={a.id}>
                  <Button
                    className="desk-social-select"
                    type={active === a.id ? 'primary' : 'default'}
                    disabled={locked}
                    onClick={() => activate(a.id)}
                  >
                    {i + 1}. {platformLabel(a.platform, locale, a.label)}
                    {a.accountName ? ' · ' + a.accountName : ''}
                  </Button>
                  <Button
                    aria-label={pick(['上移', 'Move up'])}
                    icon={<ArrowUpOutlined />}
                    size="small"
                    disabled={locked || i === 0}
                    onClick={() => move(a.id, -1)}
                  />
                  <Button
                    aria-label={pick(['下移', 'Move down'])}
                    icon={<ArrowDownOutlined />}
                    size="small"
                    disabled={locked || i === draft.length - 1}
                    onClick={() => move(a.id, 1)}
                  />
                </li>
              ))}
            </ol>
            {error && <Alert showIcon type="error" message={error} />}
            {conflict && (
              <Popconfirm
                title={pick([
                  '放弃本次改动并加载最新设置？',
                  'Discard this draft and load the latest settings?',
                ])}
                onConfirm={async () => {
                  if (locked) return;
                  setSaving(true);
                  try {
                    const fresh = await read();
                    cache.setQueryData(['desk', 'settings', 'site.social'], fresh);
                    begin(fresh.value as Item[], fresh.version, fresh.imageUrls);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <Button disabled={locked}>{pick(['加载最新设置', 'Load latest settings'])}</Button>
              </Popconfirm>
            )}
            {row && (
              <UploadActivity.Provider
                value={(busy) => setUploads((n) => Math.max(0, n + (busy ? 1 : -1)))}
              >
                <Form
                  component="div"
                  layout="vertical"
                  disabled={locked}
                  className="desk-social-form"
                  key={`${row.id}:${version}:${locale}`}
                >
                  <div className="desk-social-summary desk-social-preview">{summary(row)}</div>
                  <div className="desk-social-fields">
                    <Form.Item label={pick(['平台', 'Platform'])}>
                      <Select
                        aria-label={pick(['平台', 'Platform'])}
                        value={row.platform}
                        onChange={(platform) => update({ platform })}
                        options={Object.keys(platforms).map((v) => ({
                          value: v,
                          label: platformLabel(v, locale),
                        }))}
                      />
                    </Form.Item>
                    <Form.Item label={pick(['平台显示名称', 'Platform display label'])}>
                      <Input
                        maxLength={60}
                        value={row.label ?? ''}
                        placeholder={platformLabel(row.platform, locale)}
                        onChange={(e) => update({ label: e.target.value })}
                      />
                    </Form.Item>
                  </div>
                  <Form.Item
                    label={pick(['账号名', 'Account name'])}
                    extra={pick([
                      '请填写可在平台内搜索的原名，不要翻译。',
                      'Use the exact searchable account name.',
                    ])}
                  >
                    <Input
                      maxLength={100}
                      value={row.accountName ?? ''}
                      onChange={(e) => update({ accountName: e.target.value })}
                    />
                  </Form.Item>
                  <Form.Item
                    label={pick(['账号主页链接', 'Profile URL'])}
                    extra={pick([
                      '没有确认过的主页链接可以留空。',
                      'Leave blank if no profile URL has been confirmed.',
                    ])}
                  >
                    <Input
                      type="url"
                      maxLength={2048}
                      value={row.url ?? ''}
                      onChange={(e) => update({ url: e.target.value })}
                    />
                  </Form.Item>
                  <div className="desk-social-fields">
                    <Form.Item
                      label={pick(['自定义 Logo', 'Custom logo'])}
                      extra={pick(['留空使用平台标识。', 'Defaults to the platform mark.'])}
                    >
                      <FileInput
                        name="iconFileId"
                        scope="site.social"
                        value={row.icon}
                        onChange={(v) => update({ icon: (v as ImageValue | null) ?? undefined })}
                      />
                    </Form.Item>
                    <Form.Item
                      label={pick(['平台二维码', 'Platform QR code'])}
                      extra={pick([
                        '使用平台提供的二维码并保留四周留白。',
                        'Use the QR code supplied by the platform, including its margins.',
                      ])}
                    >
                      <FileInput
                        name="qrFileId"
                        scope="site.social"
                        value={row.qr}
                        onChange={(v) => update({ qr: (v as ImageValue | null) ?? undefined })}
                      />
                    </Form.Item>
                  </div>
                  <Form.Item label={pick(['展示位置', 'Display locations'])}>
                    <Checkbox.Group
                      value={row.placements}
                      options={placements.map((value) => ({ value, label: pick(names[value]) }))}
                      onChange={(v) => update({ placements: v as Placement[] })}
                    />
                  </Form.Item>
                  <div className="desk-social-tools">
                    <Space>
                      <Switch
                        checked={row.enabled}
                        aria-label={pick(['对外展示', 'Show publicly'])}
                        onChange={(enabled) => update({ enabled })}
                      />
                      {pick(['对外展示', 'Show publicly'])}
                    </Space>
                    <Popconfirm
                      title={pick([
                        '从本次设置中移除此账号？',
                        'Remove this account from the draft?',
                      ])}
                      onConfirm={() => {
                        const rest = draft.filter((e) => e.id !== active);
                        setDraft(rest);
                        activate(rest[0]?.id);
                      }}
                    >
                      <Button danger disabled={locked}>
                        {pick(['移除账号', 'Remove account'])}
                      </Button>
                    </Popconfirm>
                  </div>
                </Form>
              </UploadActivity.Provider>
            )}
          </>
        )}
      </Drawer>
    </Card>
  );
}
