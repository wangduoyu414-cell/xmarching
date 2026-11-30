import { Controller, HttpCode, Post, Req, type RawBodyRequest } from '@nestjs/common';
import { ApiBody, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Public, ProviderCallback } from '../common/security';
import { ApiDataResponse } from '../common/openapi';
import type { HttpRequest } from '../common/http';
import { Live } from '../domain/ecosystem/live';
class TrtcCallbackAckDto {
  @ApiProperty({ type: 'integer', enum: [0] }) code!: number;
}
@ApiTags('Provider callbacks')
@Controller('api/internal/trtc')
export class TrtcCallbackController {
  constructor(private readonly live: Live) {}
  @Post('callback')
  @Public()
  @ProviderCallback()
  @HttpCode(200)
  @ApiBody({
    schema: { type: 'object', additionalProperties: true },
    description:
      'Native TRTC event; Sign authenticates the raw body, SdkAppId identifies the configured app.',
  })
  @ApiDataResponse(TrtcCallbackAckDto)
  callback(@Req() req: RawBodyRequest<HttpRequest>) {
    return this.live.trtcCallback(
      req.rawBody?.toString('utf8') ?? '',
      req.get('Sign') ?? '',
      req.get('SdkAppId') ?? '',
    );
  }
}
