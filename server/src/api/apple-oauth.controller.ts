import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ProviderCallback, Public } from '../common/security';
import { ApiDataResponse } from '../common/openapi';
import { OAuth } from '../domain/auth/oauth';
import { AppleNotificationDto, OAuthCallbackAckDto } from '../domain/auth/oauth.dto';

@ApiTags('Provider callbacks')
@Controller('api/internal/oauth/apple')
export class AppleOAuthController {
  constructor(private readonly oauth: OAuth) {}
  @Post('notifications')
  @Public()
  @ProviderCallback()
  @HttpCode(200)
  @ApiDataResponse(OAuthCallbackAckDto)
  async notification(@Body() body: AppleNotificationDto) {
    await this.oauth.appleNotification(body.payload);
    return { accepted: true };
  }
}
