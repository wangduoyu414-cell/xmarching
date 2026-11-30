import { Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public, ProviderCallback } from '../common/security';
import type { HttpRequest } from '../common/http';
import { BizException } from '../common/errors/biz.exception';
import { Im } from '../domain/ecosystem/im';
@ApiTags('Provider callbacks')
@Controller('api/internal/tencent-im')
export class TencentImCallbackController {
  constructor(private readonly im: Im) {}
  @Post('callback')
  @Public()
  @ProviderCallback()
  @HttpCode(200)
  @ApiBody({ schema: { type: 'object', additionalProperties: true } })
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['ActionStatus', 'ErrorCode', 'ErrorInfo'],
      properties: {
        ActionStatus: { type: 'string', enum: ['OK'] },
        ErrorCode: { type: 'integer', enum: [0, 1] },
        ErrorInfo: { type: 'string' },
      },
    },
  })
  async callback(@Req() req: HttpRequest, @Res() res: Response) {
    if (
      !req.body ||
      typeof req.body !== 'object' ||
      Array.isArray(req.body) ||
      Buffer.byteLength(JSON.stringify(req.body)) > 65536
    )
      throw new BizException('VALIDATION_FAILED');
    res.json(await this.im.nativeCallback(req.query, req.body as Record<string, unknown>));
  }
}
