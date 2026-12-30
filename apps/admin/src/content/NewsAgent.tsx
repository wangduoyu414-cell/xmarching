import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Modal, Space } from 'antd';
import { useSearchParams } from 'react-router';
import { useI18n } from '../i18n';
import { useApiErrorHandler } from '../errors';
import { request } from '../management/model';

const path = 'news-agent/grants';
interface Grant {
  id: string;
  articleIds: string[];
  expiresAt: string;
}
export function NewsAgent({
  ids,
  owner,
  titles,
}: {
  ids: string[];
  owner: string;
  titles: string[];
}) {
  const { pick } = useI18n(),
    errors = useApiErrorHandler();
  const [query, setQuery] = useSearchParams();
  const [dialog, setDialog] = useState<'approve' | 'manage'>();
  const [busy, setBusy] = useState(false);
  const grants = useQuery({
    queryKey: ['news-grants', owner],
    queryFn: () => request<{ enabled: boolean; items: Grant[] }>('get', path),
    retry: false,
    gcTime: 0,
  });
  const params = Object.fromEntries(
    [
      'client_id',
      'redirect_uri',
      'code_challenge',
      'code_challenge_method',
      'response_type',
      'scope',
      'resource',
      'state',
    ].map((k) => [k, query.get(k)]),
  );
  const connecting = params.client_id !== null;
  const valid =
    connecting &&
    params.client_id === 'xmarching-news-desktop' &&
    params.response_type === 'code' &&
    params.scope === 'news.revise' &&
    params.code_challenge_method === 'S256' &&
    /^[a-zA-Z0-9_-]{43}$/.test(params.code_challenge ?? '') &&
    /^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}\/xmarching$/.test(params.redirect_uri ?? '') &&
    params.resource === window.location.origin + '/api/admin/v1/news-agent/mcp';
  const cancel = () => {
    setQuery({ tab: 'article' }, { replace: true });
    setDialog(undefined);
  };
  const approve = async () => {
    if (!valid || !ids.length || !params.redirect_uri) return;
    setBusy(true);
    try {
      const grant = await request<{ code: string; state: string }>('post', path, {
        body: { ...params, ids },
      });
      if (grant.state !== params.state) throw new Error('Invalid authorization state');
      const destination = new URL(params.redirect_uri);
      destination.searchParams.set('state', grant.state);
      destination.searchParams.set('code', grant.code);
      window.location.replace(destination.href);
    } catch (e) {
      errors(e);
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (id: string) => {
    setBusy(true);
    try {
      await request('post', path + '/{id}/revoke', { keys: { id }, body: {} });
      await grants.refetch();
    } catch (e) {
      errors(e);
    } finally {
      setBusy(false);
    }
  };
  if (!grants.data || (!grants.data.enabled && !grants.data.items.length))
    return connecting && (grants.isError || grants.data?.enabled === false) ? (
      <Alert
        type="warning"
        message={pick(['当前站点未开放助手授权', 'Assistant access unavailable'])}
      />
    ) : null;
  return (
    <>
      {connecting ? (
        <Space wrap>
          {valid && grants.data.enabled ? (
            <Button type="primary" disabled={!ids.length} onClick={() => setDialog('approve')}>
              {pick(['授权桌面助手', 'Authorize assistant'])} · {ids.length}{' '}
              {pick(['篇', 'articles'])}
            </Button>
          ) : (
            <Alert type="error" message={pick(['连接请求无效', 'Invalid connection request'])} />
          )}
          <Button onClick={cancel}>{pick(['取消连接', 'Cancel connection'])}</Button>
        </Space>
      ) : null}
      <Button
        type={grants.data.items.length ? 'default' : 'text'}
        onClick={() => {
          void grants.refetch();
          setDialog('manage');
        }}
      >
        {pick(['助手授权', 'Assistant access'])}
        {!!grants.data.items.length &&
          pick([` · ${grants.data.items.length} 个连接`, ` · ${grants.data.items.length} active`])}
      </Button>
      {dialog === 'manage' && (
        <Modal
          className="news-modal"
          open
          title={pick(['我的新闻助手', 'My news assistant'])}
          onCancel={() => setDialog(undefined)}
          footer={null}
        >
          <p>
            {pick([
              '网页改稿无需授权。使用桌面助手时，先在电脑的 XMarching 新闻助手中发起连接。打开授权链接，勾选新闻，再核对终端与网站上的识别码。',
              'Web revisions do not require a connection. For desktop help, start XMarching News, follow its link, select stories and check the pairing code.',
            ])}
          </p>
          {!grants.data.items.length && (
            <Alert type="info" message={pick(['当前没有有效授权', 'No active connections'])} />
          )}
          {grants.data.items.map((row) => (
            <div key={row.id} className="news-grant">
              <span>
                XMarching · {row.articleIds.length} {pick(['篇，截止', 'stories, until'])}{' '}
                {new Date(row.expiresAt).toLocaleString()}
              </span>
              <Button danger disabled={busy} onClick={() => void revoke(row.id)}>
                {pick(['撤销', 'Revoke'])}
              </Button>
            </div>
          ))}
        </Modal>
      )}
      {dialog === 'approve' && (
        <Modal
          className="news-modal"
          open
          title={pick(['授权 XMarching 新闻助手', 'Authorize XMarching News'])}
          onCancel={() => setDialog(undefined)}
          onOk={approve}
          confirmLoading={busy}
          okButtonProps={{ disabled: !ids.length || !valid }}
          okText={pick(['核对一致，允许 30 分钟', 'Codes match. Allow for 30 minutes'])}
        >
          <Alert
            type="warning"
            showIcon
            message={pick([
              '请与本机助手显示的识别码核对',
              'Match the code in your desktop assistant',
            ])}
            description={<strong>{params.code_challenge?.slice(-8)}</strong>}
          />
          <p>
            {pick([
              '仅允许读取所选资讯、预览文字替换、保存改稿及查看本次回执。正式发布仍需网站审核。未主动发起连接时请取消。',
              'The assistant can read selected news, preview text changes, save drafts and see receipts. Review and publish on the website. Cancel unsolicited requests.',
            ])}
          </p>
          <ol>
            {titles.map((title, i) => (
              <li key={ids[i]}>{title}</li>
            ))}
          </ol>
        </Modal>
      )}
    </>
  );
}
