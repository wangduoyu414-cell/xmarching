import { DeleteOutlined, UploadOutlined } from '@ant-design/icons';
import { App, Button, Input, List, Popconfirm, Select, Space, Typography } from 'antd';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useAuth } from '../auth';
import { uploadFile } from '../content/content';
import { useI18n, type Bilingual } from '../i18n';
import { display, isRow, label, request, rowsOf, type Row } from './model';

/**
 * 文件清单：赛季的章程与规划（公开 PDF），以及报名的赛后资料（证书、评委录音，私有）。
 * 选择文件后先上传到对象存储，再挂到对应记录上。
 */
export function DocumentList({
  route,
  keys,
  permission,
  purpose,
  accept,
  kinds,
  hint,
}: {
  /** e.g. 'seasons/{seasonId}/documents' */
  route: string;
  keys: Record<string, string>;
  permission: string;
  purpose: 'DOCUMENT' | 'REGISTRATION_DOCUMENT';
  accept: string;
  /** When set, documents carry a kind (certificate / judge recording) and a plain title. */
  kinds?: { value: string; label: Bilingual }[];
  hint: Bilingual;
}) {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp(),
    cache = useQueryClient();
  const [title, setTitle] = useState(''),
    [kind, setKind] = useState(kinds?.[0]?.value),
    [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ['desk', route, keys, locale],
    queryFn: () => request<Row[]>('get', route, { keys }),
  });
  const rows = rowsOf(query.data);
  async function add(file: File) {
    if (!title.trim()) {
      message.warning(pick(['请先填写文件标题', 'Enter a title first']));
      return;
    }
    setBusy(true);
    try {
      const uploaded = await uploadFile(file, purpose);
      await request('post', route, {
        keys,
        body: kinds
          ? { kind, fileId: uploaded.id, title: title.trim() }
          : { fileId: uploaded.id, title: { [locale === 'en' ? 'en' : 'zh-CN']: title.trim() } },
      });
      setTitle('');
      await cache.invalidateQueries({ queryKey: ['desk', route] });
      message.success(pick(['已添加', 'Added']));
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Typography.Text type="secondary">{pick(hint)}</Typography.Text>
      <List
        size="small"
        bordered
        loading={query.isLoading}
        dataSource={rows}
        locale={{ emptyText: pick(['还没有文件', 'No files yet']) }}
        renderItem={(r) => (
          <List.Item
            actions={
              can(permission)
                ? [
                    <Popconfirm
                      key="delete"
                      title={pick(['移除这个文件？', 'Remove this file?'])}
                      onConfirm={async () => {
                        await request('delete', route + '/{id}', {
                          keys: { ...keys, id: String(r.id) },
                        });
                        await cache.invalidateQueries({ queryKey: ['desk', route] });
                      }}
                    >
                      <Button
                        size="small"
                        icon={<DeleteOutlined />}
                        aria-label={pick(['移除', 'Remove'])}
                      />
                    </Popconfirm>,
                  ]
                : []
            }
          >
            <Space wrap>
              {r.kind ? <span>{label(String(r.kind), locale)}</span> : null}
              <strong>{display(r.title, locale)}</strong>
              <Typography.Text type="secondary">
                {String(r.name ?? (isRow(r.fileId) ? (r.fileId.name ?? '') : ''))}
              </Typography.Text>
            </Space>
          </List.Item>
        )}
      />
      {can(permission) && (
        <Space wrap>
          {kinds && (
            <Select
              style={{ minWidth: 140 }}
              value={kind}
              onChange={setKind}
              options={kinds.map((k) => ({ value: k.value, label: pick(k.label) }))}
            />
          )}
          <Input
            style={{ minWidth: 220 }}
            placeholder={pick(['文件标题，例如“2027 赛季章程”', 'Title, e.g. “2027 season rules”'])}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <label>
            <Button
              icon={<UploadOutlined />}
              loading={busy}
              onClick={(e) =>
                (e.currentTarget.nextElementSibling as HTMLInputElement | null)?.click()
              }
            >
              {pick(['选择文件并上传', 'Choose and upload'])}
            </Button>
            <input
              type="file"
              accept={accept}
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void add(file);
              }}
            />
          </label>
        </Space>
      )}
    </Space>
  );
}
