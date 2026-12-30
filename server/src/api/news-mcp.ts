import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response, NextFunction } from 'express';
import { BizException } from '../common/errors/biz.exception';
import { RateLimit } from '../common/redis-tools';
import { validationPipe } from '../common/http';
import { NewsGrants, newsScope, newsPath } from '../domain/content/news-grants';
import { NewsRevisions } from '../domain/content/news-revisions';
import { NewsPreviewDto, NewsSelectionDto } from '../domain/content/news-revisions.dto';

const ids = {
  type: 'array',
  items: { type: 'string' },
  minItems: 1,
  maxItems: 20,
  uniqueItems: true,
};
function tool(name: string, description: string, properties: Record<string, unknown>) {
  return {
    name,
    description,
    inputSchema: {
      type: 'object',
      properties,
      required: Object.keys(properties),
      additionalProperties: false,
    },
  };
}
const tools = [
  tool('news_list', '列出本次授权内的已发布新闻。', {}),
  tool('news_preview', '预览指定语言的纯文字替换。只处理所选新闻。', {
    ids,
    locale: { type: 'string' },
    field: { type: 'string', enum: ['title', 'summary', 'content'] },
    find: { type: 'string', minLength: 1, maxLength: 120 },
    replacement: { type: 'string', maxLength: 240 },
  }),
  tool('news_save', '人工核对差异后保存勾选项的改稿，不发布。', {
    batchId: { type: 'string' },
    ids,
  }),
  tool('news_receipts', '读取本次授权的改稿回执。', {}),
];
const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const resourceMetadata = '/.well-known/oauth-protected-resource' + newsPath + '/mcp';
const issuerMetadata = '/.well-known/oauth-authorization-server';
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const rpcResult = (data: unknown, isError = false) => ({
  isError,
  content: [{ type: 'text', text: JSON.stringify(data) }],
});
export function mountNewsAgent(app: NestExpressApplication) {
  const grants = app.get(NewsGrants),
    batch = app.get(NewsRevisions),
    rate = app.get(RateLimit),
    validate = validationPipe();
  const rpc = newsPath + '/mcp',
    exchange = newsPath + '/token';
  const issuer = grants.origin;
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (![rpc, exchange, resourceMetadata, issuerMetadata].includes(req.path)) return next();
    res.set('Cache-Control', 'no-store');
    if (!grants.enabled) return res.status(404).end();
    const origin = req.get('origin');
    if (origin && origin !== issuer) return res.status(403).end();
    if (req.path === resourceMetadata && req.method === 'GET')
      return res.json({
        resource: grants.resource,
        authorization_servers: [issuer],
        scopes_supported: [newsScope],
        bearer_methods_supported: ['header'],
      });
    if (req.path === issuerMetadata && req.method === 'GET')
      return res.json({
        issuer,
        authorization_endpoint: issuer + '/content/daily?tab=article',
        token_endpoint: issuer + exchange,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code'],
        token_endpoint_auth_methods_supported: ['none'],
        code_challenge_methods_supported: ['S256'],
        scopes_supported: [newsScope],
      });
    if (req.method !== 'POST' || ![rpc, exchange].includes(req.path))
      return res.status(405).set('Allow', 'POST').end();
    const challenge = () =>
      res
        .status(401)
        .set(
          'WWW-Authenticate',
          'Bearer resource_metadata="' + issuer + resourceMetadata + '", scope="' + newsScope + '"',
        )
        .end();
    try {
      await rate.check('news-mcp:' + req.ip, 90, 60000);
      const body: unknown = req.body;
      if (req.path === exchange) {
        if (!req.is('application/x-www-form-urlencoded') || !record(body))
          return res.status(400).json({ error: 'invalid_request' });
        try {
          return res.json(await grants.exchange(body));
        } catch (e) {
          if (e instanceof BizException) return res.status(400).json({ error: 'invalid_grant' });
          throw e;
        }
      }
      const bearer = req.get('authorization')?.match(/^Bearer ([a-zA-Z0-9_-]{43})$/)?.[1];
      if (!bearer) return challenge();
      if (!req.is('application/json')) return res.status(415).end();
      const version = req.get('mcp-protocol-version');
      if (version && !versions.includes(version)) return res.status(400).end();
      const { auth, ids: permitted } = await grants.connect(bearer);
      const reply = (id: unknown, result: unknown) => res.json({ jsonrpc: '2.0', id, result });
      const failure = (id: unknown, code: number, message: string) =>
        res.json({ jsonrpc: '2.0', id, error: { code, message } });
      if (!record(body) || body.jsonrpc !== '2.0' || typeof body.method !== 'string')
        return failure(null, -32600, 'Invalid request');
      const { id, method } = body,
        params = record(body.params) ? body.params : {};
      if (id === undefined && method.startsWith('notifications/')) return res.status(202).end();
      if (typeof id !== 'number' && typeof id !== 'string')
        return failure(null, -32600, 'Invalid request');
      if (method === 'initialize')
        return reply(id, {
          protocolVersion: versions.includes(String(params.protocolVersion))
            ? params.protocolVersion
            : versions[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'xmarching-news', version: '1.0.0' },
        });
      if (method === 'ping') return reply(id, {});
      if (method === 'tools/list') return reply(id, { tools });
      if (method !== 'tools/call') return failure(id, -32601, 'Method not found');
      const tool = tools.find((t) => t.name === params.name);
      const args = params.arguments ?? {};
      if (
        !tool ||
        !record(args) ||
        Object.keys(args).some((k) => !tool.inputSchema.required.includes(k)) ||
        tool.inputSchema.required.some((k) => !Object.hasOwn(args, k))
      )
        return failure(id, -32602, 'Invalid arguments');
      try {
        if (tool.name === 'news_list')
          return reply(id, rpcResult(await grants.selected(auth, permitted)));
        if (tool.name === 'news_receipts') return reply(id, rpcResult(await batch.receipts(auth)));
        if (tool.name === 'news_preview') {
          const input = (await validate.transform(args, {
            type: 'body',
            metatype: NewsPreviewDto,
          })) as NewsPreviewDto;
          return reply(id, rpcResult(await batch.preview(input, auth)));
        }
        if (typeof args.batchId !== 'string' || !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(args.batchId))
          return failure(id, -32602, 'Invalid batch');
        const selected = (await validate.transform(
          { ids: args.ids },
          { type: 'body', metatype: NewsSelectionDto },
        )) as NewsSelectionDto;
        return reply(
          id,
          rpcResult(
            await batch.save(args.batchId, selected.ids, auth, {
              adminId: auth.adminId,
              ip: req.ip ?? '',
              ua: req.get('user-agent') ?? '',
            }),
          ),
        );
      } catch (e) {
        if (e instanceof BizException) return reply(id, rpcResult({ code: e.code }, true));
        throw e;
      }
    } catch (error) {
      if (error instanceof BizException) {
        if (error.getStatus() === 429) return res.status(429).end();
        return challenge();
      }
      return res.status(503).json({ error: 'temporarily_unavailable' });
    }
  });
}
