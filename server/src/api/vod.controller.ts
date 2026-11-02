import { Body, Controller, HttpCode, Post, RawBodyRequest, Req } from '@nestjs/common';
import { ApiBody, ApiTags } from '@nestjs/swagger';
import { Public, ProviderCallback } from '../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../common/openapi';
import { HttpRequest } from '../common/http';
import { Videos } from '../domain/review/videos';
import { VideoCallbackDto, VodCallbackAckDto } from '../domain/review/review.dto';
@ApiTags('Provider callbacks')
@Controller('api/internal/vod')
export class VodCallbackController {
  constructor(private readonly videos: Videos) {}
  @Post('callback')
  @Public()
  @ProviderCallback()
  @HttpCode(204)
  @ApiEmptyResponse()
  callback(@Body() input: VideoCallbackDto, @Req() req: RawBodyRequest<HttpRequest>) {
    return this.videos.callback(
      { 'x-signature': req.get('x-signature') ?? '' },
      req.rawBody?.toString('utf8') ?? '',
      input,
    );
  }
  @Post('aliyun/callback')
  @Public()
  @ProviderCallback()
  @HttpCode(200)
  @ApiBody({
    schema: {
      type: 'object',
      required: ['VideoId'],
      properties: {
        VideoId: { type: 'string', pattern: '^[a-fA-F0-9]{32}$' },
      },
      additionalProperties: true,
    },
    description: 'Native Alibaba event payload; state is re-read from VOD.',
  })
  @ApiDataResponse(VodCallbackAckDto)
  aliyun(@Req() req: RawBodyRequest<HttpRequest>) {
    return this.videos.aliyunCallback(
      {
        'x-vod-signature': req.get('x-vod-signature') ?? '',
        'x-vod-timestamp': req.get('x-vod-timestamp') ?? '',
      },
      req.rawBody?.toString('utf8') ?? '',
      req.body,
    );
  }
}
