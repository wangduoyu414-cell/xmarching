import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createInterface } from 'node:readline';

const origin = new URL(process.argv[2]);
if (
  origin.origin !== process.argv[2] ||
  (origin.protocol !== 'https:' &&
    !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname)))
) {
  throw new Error('需要已核准的后台 HTTPS 来源或本机测试地址');
}
const resource = origin.origin + '/api/admin/v1/news-agent/mcp';
const client_id = 'xmarching-news-desktop';
const protocol = '2025-11-25';
const write = (value) => process.stdout.write(JSON.stringify(value) + '\n');
const text = (value, isError = false) => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
  isError,
});
const random = () => randomBytes(32).toString('base64url');
let connection, pending, error;
function updated() {
  write({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' });
}
async function request(url, options = {}) {
  const target = new URL(url);
  if (target.origin !== origin.origin) throw new Error('意外的授权服务来源');
  return fetch(target, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) });
}
async function rpc(method, params = {}, credential = connection?.access) {
  if (!credential) throw new Error('请先连接');
  const response = await request(resource, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: 'Bearer ' + credential,
      'MCP-Protocol-Version': protocol,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (response.status === 401) {
    connection = undefined;
    updated();
    throw new Error('授权已失效，请重新连接');
  }
  if (!response.ok) throw new Error('请求失败，请核对回执');
  const body = await response.json();
  if (body.error) throw new Error('工具参数或方法不符合约定');
  return body.result;
}
async function connect() {
  if (pending) return text(pending.info);
  if (connection && connection.expires > Date.now()) return text({ connected: true });
  const challenge = await request(resource, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const metadata = challenge.headers
    .get('www-authenticate')
    ?.match(/resource_metadata="([^"]+)"/)?.[1];
  if (challenge.status !== 401 || !metadata) throw new Error('此站点未启用新闻助手');
  const description = await (await request(metadata)).json();
  if (
    description.resource !== resource ||
    !description.authorization_servers.includes(origin.origin)
  )
    throw new Error('资源服务不匹配');
  const provider = await (
    await request(origin.origin + '/.well-known/oauth-authorization-server')
  ).json();
  const url = new URL(provider.authorization_endpoint);
  if (
    provider.issuer !== origin.origin ||
    url.origin !== origin.origin ||
    !provider.code_challenge_methods_supported.includes('S256')
  )
    throw new Error('不支持此授权服务');
  const state = random(),
    verifier = random(),
    code_challenge = createHash('sha256').update(verifier).digest('base64url');
  let used = false;
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const address = new URL(redirect_uri);
    const callback = URL.parse(req.url, redirect_uri);
    if (
      !callback ||
      used ||
      req.method !== 'GET' ||
      req.headers.host !== address.host ||
      callback.origin !== address.origin ||
      callback.pathname !== address.pathname ||
      callback.searchParams.get('state') !== state ||
      !callback.searchParams.get('code')
    ) {
      res.writeHead(400);
      res.end('请从原授权页面继续。');
      return;
    }
    used = true;
    clearTimeout(timeout);
    try {
      const response = await request(provider.token_endpoint, {
        method: 'POST',
        body: new URLSearchParams({
          client_id,
          redirect_uri,
          resource,
          grant_type: 'authorization_code',
          code: callback.searchParams.get('code'),
          code_verifier: verifier,
        }),
      });
      if (!response.ok) throw new Error();
      const grant = await response.json();
      if (grant.token_type !== 'Bearer' || grant.scope !== 'news.revise' || !grant.access_token)
        throw new Error();
      const ready = await rpc(
        'initialize',
        {
          protocolVersion: protocol,
          capabilities: {},
          clientInfo: { name: client_id, version: '1.0.0' },
        },
        grant.access_token,
      );
      if (ready.protocolVersion !== protocol) throw new Error();
      const initialized = await request(resource, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: 'Bearer ' + grant.access_token,
          'MCP-Protocol-Version': protocol,
        },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      });
      if (!initialized.ok) throw new Error();
      connection = { access: grant.access_token, expires: Date.now() + grant.expires_in * 1000 };
      res.end('新闻助手已连接。可关闭此页，在后台「助手授权」中随时撤销。');
    } catch {
      error = '本次连接未完成。请重新发起授权。';
      res.writeHead(400);
      res.end(error);
    } finally {
      clearTimeout(timeout);
      pending = undefined;
      server.close();
      updated();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const redirect_uri = 'http://127.0.0.1:' + server.address().port + '/xmarching';
  for (const [key, value] of Object.entries({
    client_id,
    redirect_uri,
    resource,
    state,
    code_challenge,
    code_challenge_method: 'S256',
    response_type: 'code',
    scope: 'news.revise',
  }))
    url.searchParams.set(key, value);
  const timeout = setTimeout(() => {
    server.close();
    pending = undefined;
    error = '请重新发起授权。';
  }, 300000);
  pending = {
    server,
    timeout,
    info: { url: url.href, pairingCode: code_challenge.slice(-8), expiresIn: 300 },
  };
  error = undefined;
  return text(pending.info);
}
const setup = [
  ['news_connect', '获取网站确认链接与识别码，须由本人在浏览器选择稿件并确认。'],
  ['news_status', '检查连接状态。'],
].map(([name, description]) => ({
  name,
  description,
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
}));
async function handle(method, params) {
  if (method === 'initialize')
    return {
      protocolVersion: protocol,
      capabilities: { tools: { listChanged: true } },
      serverInfo: { name: client_id, version: '1.0.0' },
    };
  if (method === 'ping') return {};
  if (connection && connection.expires <= Date.now()) connection = undefined;
  if (method === 'tools/list') {
    const remote = connection ? await rpc('tools/list') : { tools: [] };
    return { tools: [...setup, ...remote.tools] };
  }
  if (method !== 'tools/call') return;
  if (params.name === 'news_connect') return connect();
  if (params.name === 'news_status')
    return text({ connected: !!connection, waiting: !!pending, error });
  if (!['news_list', 'news_preview', 'news_save', 'news_receipts'].includes(params.name)) return;
  return rpc(method, params);
}
for await (const line of createInterface({ input: process.stdin })) {
  let id = null;
  try {
    const msg = JSON.parse(line);
    id = msg.id;
    if (id === undefined) continue;
    const result = await handle(msg.method, msg.params ?? {});
    write(
      result
        ? { jsonrpc: '2.0', id, result }
        : { jsonrpc: '2.0', id, error: { code: -32601, message: '未知工具或方法' } },
    );
  } catch {
    write({
      jsonrpc: '2.0',
      id,
      result: text({ error: '请核对连接状态和处理回执，勿直接重复修改。' }, true),
    });
  }
}
if (pending) {
  clearTimeout(pending.timeout);
  pending.server.close();
}
