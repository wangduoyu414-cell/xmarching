import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { OkDto } from '../../common/response.dto';
import { Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../../common/security';
import { HttpRequest } from '../../common/http';
import { Sessions } from '../../domain/auth/sessions';
@ApiTags('User session foundation')
@Controller('api/v1/auth')
export class UserSessionController {
  constructor(private readonly sessions: Sessions) {}
  @ApiDataResponse(OkDto)
  @ApiOperation({ security: [{ xm_rt: [] }] })
  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Req() req: HttpRequest, @Res({ passthrough: true }) res: Response) {
    return this.sessions.rotate(
      'user',
      req.cookies?.xm_rt as string | undefined,
      res,
      req.ip ?? '',
      req.get('user-agent') ?? '',
    );
  }
  @Post('logout') @ApiEmptyResponse() @HttpCode(204) logout(
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.sessions.logout(req.principal!, res);
  }
}
