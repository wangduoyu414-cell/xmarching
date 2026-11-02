import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { OAuth } from '../../domain/auth/oauth';
import {
  IdentityDto,
  NeedBindDto,
  OAuthBindDto,
  OAuthLoginDto,
  OAuthQueryDto,
  OAuthUrlDto,
  WechatConfigDto,
  WechatConfigQueryDto,
} from '../../domain/auth/oauth.dto';
import { NeedRegisterDto, UserLoginResultDto } from '../../domain/auth/user-response.dto';
@ApiTags('OAuth (local MOCK)')
@Controller('api/v1')
export class OAuthController {
  constructor(
    private readonly oauth: OAuth,
    private readonly settings: Settings,
  ) {}
  @Public()
  @Get('auth/oauth/:provider/authorize-url')
  @Header('Cache-Control', 'private, no-store')
  @ApiDataResponse(OAuthUrlDto)
  authorize(
    @Param('provider') provider: string,
    @Query() q: OAuthQueryDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.oauth.authorize(provider, q, req, res);
  }
  @Public()
  @Post('auth/oauth/:provider/login')
  @HttpCode(200)
  @ApiDataResponse([UserLoginResultDto, NeedBindDto])
  async login(
    @Param('provider') provider: string,
    @Body() input: OAuthLoginDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.oauth.login(provider, input, req, res, await this.settings.language(req));
  }
  @Public()
  @Post('auth/oauth/bind')
  @HttpCode(200)
  @ApiDataResponse([UserLoginResultDto, NeedRegisterDto])
  async bind(
    @Body() input: OAuthBindDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.oauth.bind(input, req, res, await this.settings.language(req));
  }
  @Get('me/identities')
  @ApiDataResponse(IdentityDto, { array: true })
  identities(@Req() req: HttpRequest) {
    return this.oauth.identities(req.principal!.id);
  }
  @Delete('me/identities/:provider')
  @HttpCode(204)
  @ApiEmptyResponse()
  unlink(@Param('provider') provider: string, @Req() req: HttpRequest) {
    return this.oauth.unlink(provider, req);
  }
  @Public()
  @Get('wechat/jssdk-config')
  @Header('Cache-Control', 'private, no-store')
  @ApiDataResponse(WechatConfigDto)
  jssdk(@Query() q: WechatConfigQueryDto) {
    return this.oauth.jssdk(q.url);
  }
}
