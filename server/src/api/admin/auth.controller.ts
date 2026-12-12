import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { OkDto } from '../../common/response.dto';
import {
  AdminMeDto,
  AdminSessionDto,
  AdminLoginResultDto,
  MfaRequiredDto,
  TotpSetupDto,
} from '../../domain/auth/response.dto';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Body, Controller, Get, Header, HttpCode, Post, Put, Req, Res } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { AdminAuth } from '../../domain/auth/admin-auth';
import { Sessions } from '../../domain/auth/sessions';
import { LoginDto, MfaDto, PasswordDto, CodeDto } from '../../domain/auth/dto';
import { Public, AdminAudience } from '../../common/security';
import { BizException } from '../../common/errors/biz.exception';
import { HttpRequest } from '../../common/http';
import { RateLimit } from '../../common/redis-tools';
@ApiTags('Admin authentication')
@AdminAudience()
@Controller('api/admin/v1/auth')
export class AdminAuthController {
  constructor(
    private readonly auth: AdminAuth,
    private readonly sessions: Sessions,
    private readonly rate: RateLimit,
  ) {}
  @ApiDataResponse([AdminLoginResultDto, MfaRequiredDto])
  @Public()
  @Post('login')
  @HttpCode(200)
  login(
    @Body() input: LoginDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(input, res, req.ip ?? '', req.get('user-agent') ?? '');
  }
  @ApiDataResponse(AdminLoginResultDto)
  @Public()
  @Post('login/mfa')
  @HttpCode(200)
  mfa(@Body() input: MfaDto, @Req() req: HttpRequest, @Res({ passthrough: true }) res: Response) {
    return this.auth.mfa(input, res, req.ip ?? '', req.get('user-agent') ?? '');
  }
  @ApiDataResponse(OkDto)
  @ApiOperation({ security: [{ xm_admin_rt: [] }] })
  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Req() req: HttpRequest, @Res({ passthrough: true }) res: Response) {
    return this.sessions.rotate(
      'admin',
      req.cookies?.xm_admin_rt as string | undefined,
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
  @Public()
  @Get('session')
  @Header('Cache-Control', 'private, no-store')
  @ApiDataResponse(AdminSessionDto)
  async session(@Req() req: HttpRequest) {
    if (req.principal) return { admin: await this.auth.me(req.principal.id) };
    // 仅在存在续期凭据时触发客户端原有的单次刷新流程。
    if (req.cookies?.xm_admin_rt) throw new BizException('UNAUTHENTICATED');
    return { admin: null };
  }
  @ApiDataResponse(AdminMeDto)
  @Get('me')
  me(@Req() req: HttpRequest) {
    return this.auth.me(req.principal!.id);
  }
  @TransactionalAudit()
  @Put('password')
  @ApiEmptyResponse()
  @HttpCode(204)
  password(@Req() req: HttpRequest, @Body() input: PasswordDto) {
    return this.auth.changePassword(req.principal!, input, auditActor(req));
  }
  @ApiDataResponse(TotpSetupDto)
  @Post('2fa/setup')
  @HttpCode(200)
  setup(@Req() req: HttpRequest) {
    return this.auth.setup(req.principal!.id);
  }
  @TransactionalAudit()
  @Post('2fa/enable')
  @ApiEmptyResponse()
  @HttpCode(204)
  async enable(@Req() req: HttpRequest, @Body() input: CodeDto) {
    await this.rate.check('2fa:' + req.principal!.id, 5, 300000);
    await this.auth.toggle(req.principal!.id, input.code, true, auditActor(req));
  }
  @TransactionalAudit()
  @Post('2fa/disable')
  @ApiEmptyResponse()
  @HttpCode(204)
  async disable(@Req() req: HttpRequest, @Body() input: CodeDto) {
    await this.rate.check('2fa:' + req.principal!.id, 5, 300000);
    await this.auth.toggle(req.principal!.id, input.code, false, auditActor(req));
  }
}
