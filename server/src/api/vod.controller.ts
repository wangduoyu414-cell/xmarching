import { Body, Controller, HttpCode, Post, RawBodyRequest, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, ProviderCallback } from '../common/security';
import { ApiEmptyResponse } from '../common/openapi';
import { HttpRequest } from '../common/http';
import { Videos } from '../domain/review/videos';
import { VideoCallbackDto } from '../domain/review/review.dto';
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
}
