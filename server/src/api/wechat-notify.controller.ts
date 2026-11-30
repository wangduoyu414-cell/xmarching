import { Controller, Get, Post, HttpCode, Req, Res } from '@nestjs/common';
import { ApiTags, ApiConsumes, ApiBody, ApiOkResponse, ApiQuery } from '@nestjs/swagger';
import type { Response } from 'express';
import { HttpRequest } from '../common/http';
import { Public, ProviderCallback } from '../common/security';
import { BizException } from '../common/errors/biz.exception';
import { WechatNotifications } from '../domain/notifications/wechat-notifications';
@ApiTags('Provider callbacks')
@Controller('/api/internal/wechat/callback')
export class WechatNotifyController {
  constructor(private readonly events: WechatNotifications) {}
  @Get()
  @Public()
  @ProviderCallback()
  @ApiQuery({ name: 'echostr', type: String })
  @ApiQuery({ name: 'timestamp', type: String })
  @ApiQuery({ name: 'nonce', type: String })
  @ApiQuery({ name: 'signature', type: String })
  @ApiOkResponse({ content: { 'text/plain': { schema: { type: 'string' } } } })
  verify(@Req() req: HttpRequest, @Res() res: Response) {
    res.type('text/plain').send(this.events.verify(req.query));
  }
  @Post()
  @Public()
  @ProviderCallback()
  @HttpCode(200)
  @ApiConsumes('application/xml', 'text/xml')
  @ApiQuery({ name: 'timestamp', type: String })
  @ApiQuery({ name: 'nonce', type: String })
  @ApiQuery({ name: 'msg_signature', type: String })
  @ApiBody({ schema: { type: 'string' } })
  @ApiOkResponse({ content: { 'text/plain': { schema: { type: 'string', enum: ['success'] } } } })
  async callback(@Req() req: HttpRequest, @Res() res: Response) {
    if (!/^\s*(?:application|text)\/xml(?:;|$)/i.test(req.get('content-type') ?? ''))
      throw new BizException('VALIDATION_FAILED');
    const parts: Buffer[] = [];
    let length = 0;
    for await (const chunk of req) {
      const bytes = Buffer.from(chunk);
      length += bytes.length;
      if (length > 65536) throw new BizException('VALIDATION_FAILED');
      parts.push(bytes);
    }
    await this.events.callback(req.query, Buffer.concat(parts).toString('utf8'));
    res.type('text/plain').send('success');
  }
}
