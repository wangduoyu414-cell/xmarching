import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { OkDto } from '../../common/response.dto';
import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../../common/security';
import { HttpRequest } from '../../common/http';
import { Sessions } from '../../domain/auth/sessions';
import { UserAuth } from '../../domain/auth/user-auth';
import { Verification } from '../../domain/auth/verification';
import { Settings } from '../../domain/site/settings';
import {
  SendCodeDto,
  UserLoginDto,
  RegisterDto,
  StudentRegisterDto,
  ResetPasswordDto,
} from '../../domain/auth/user.dto';
import {
  CodeCooldownDto,
  UserLoginResultDto,
  StudentLoginResultDto,
  NeedRegisterDto,
} from '../../domain/auth/user-response.dto';
@ApiTags('User authentication')
@Controller('api/v1/auth')
export class UserSessionController {
  constructor(
    private readonly sessions: Sessions,
    private readonly users: UserAuth,
    private readonly codes: Verification,
    private readonly settings: Settings,
  ) {}
  @Public()
  @Post('codes')
  @HttpCode(200)
  @ApiDataResponse(CodeCooldownDto)
  async sendCode(@Body() input: SendCodeDto, @Req() req: HttpRequest) {
    return this.codes.send(input, req, await this.settings.language(req));
  }
  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiDataResponse([UserLoginResultDto, NeedRegisterDto])
  async login(
    @Body() input: UserLoginDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.users.login(input, req, res, await this.settings.language(req));
  }
  @Public()
  @Post('register')
  @ApiDataResponse(UserLoginResultDto, { status: 201 })
  async register(
    @Body() input: RegisterDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.users.register(input, req, res, await this.settings.language(req));
  }
  @Public()
  @Post('register-student')
  @ApiOperation({
    summary:
      'Register a student under 18, optionally joining a team in the same transaction. Guardian verification uses a dedicated SMS code and does not claim the phone as the student’s own.',
  })
  @ApiDataResponse(StudentLoginResultDto, { status: 201 })
  async registerStudent(
    @Body() input: StudentRegisterDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.users.registerStudent(input, req, res, await this.settings.language(req));
  }
  @Public()
  @Post('password/reset')
  @HttpCode(204)
  @ApiEmptyResponse()
  reset(@Body() input: ResetPasswordDto) {
    return this.users.reset(input);
  }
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
