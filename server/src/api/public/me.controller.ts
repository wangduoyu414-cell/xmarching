import { Body, Controller, Get, HttpCode, Patch, Post, Put, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { UserAuth } from '../../domain/auth/user-auth';
import { Verification } from '../../domain/auth/verification';
import { Consents } from '../../domain/auth/consents';
import { AccountDeletion } from '../../domain/auth/account-deletion';
import { Sessions } from '../../domain/auth/sessions';
import {
  UpdateMeDto,
  ChangePasswordDto,
  VerifyDto,
  ChangePhoneDto,
  ChangeEmailDto,
  AcceptConsentsDto,
  DeleteAccountDto,
} from '../../domain/auth/user.dto';
import {
  MeDto,
  ConsentReqDto,
  VerifyOldResultDto,
  DeletionStateDto,
  ScheduledDeletionDto,
} from '../../domain/auth/user-response.dto';
@ApiTags('My account')
@Controller('api/v1/me')
export class MeController {
  constructor(
    private readonly users: UserAuth,
    private readonly codes: Verification,
    private readonly consents: Consents,
    private readonly deletions: AccountDeletion,
    private readonly settings: Settings,
    private readonly sessions: Sessions,
  ) {}
  @Get() @ApiDataResponse(MeDto) async me(@Req() req: HttpRequest) {
    return this.users.me(req.principal!.id, await this.settings.language(req));
  }
  @Patch() @ApiDataResponse(MeDto) async update(
    @Body() input: UpdateMeDto,
    @Req() req: HttpRequest,
  ) {
    return this.users.update(req.principal!.id, input, req, await this.settings.language(req));
  }
  @Put('password') @HttpCode(204) @ApiEmptyResponse() changePassword(
    @Body() input: ChangePasswordDto,
    @Req() req: HttpRequest,
  ) {
    return this.users.changePassword(req, input);
  }
  @Post('verify-old') @HttpCode(200) @ApiDataResponse(VerifyOldResultDto) verifyOld(
    @Body() input: VerifyDto,
    @Req() req: HttpRequest,
  ) {
    return this.users.verifyOld(req.principal!.id, input, req.principal!.sessionId);
  }
  @Put('phone') @ApiDataResponse(MeDto) async phone(
    @Body() input: ChangePhoneDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.users.changeContact(
      req.principal!.id,
      await this.codes.target('SMS', input.phone),
      input.code,
      input.ticket,
      await this.settings.language(req),
      req.principal!.sessionId,
    );
    this.sessions.clear('user', res);
    return result;
  }
  @Put('email') @ApiDataResponse(MeDto) async email(
    @Body() input: ChangeEmailDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.users.changeContact(
      req.principal!.id,
      await this.codes.target('EMAIL', undefined, input.email),
      input.code,
      input.ticket,
      await this.settings.language(req),
      req.principal!.sessionId,
    );
    this.sessions.clear('user', res);
    return result;
  }
  @Post('contacts/verify') @HttpCode(200) @ApiDataResponse(MeDto) async verifyContact(
    @Body() input: VerifyDto,
    @Req() req: HttpRequest,
  ) {
    return this.users.verifyContact(
      req.principal!.id,
      input,
      await this.settings.language(req),
      req.principal!.sessionId,
    );
  }
  @Get('consents/pending') @ApiDataResponse(ConsentReqDto, { array: true }) async pending(
    @Req() req: HttpRequest,
  ) {
    return this.consents.pending(req.principal!.id, await this.settings.language(req));
  }
  @Post('consents') @HttpCode(204) @ApiEmptyResponse() async accept(
    @Body() input: AcceptConsentsDto,
    @Req() req: HttpRequest,
  ) {
    await this.consents.accept(
      req.principal!.id,
      input.items,
      await this.settings.language(req),
      req,
    );
  }
  @Get('deletion') @ApiDataResponse(DeletionStateDto) state(@Req() req: HttpRequest) {
    return this.deletions.state(req.principal!.id);
  }
  @Post('deletion') @HttpCode(200) @ApiDataResponse(ScheduledDeletionDto) async delete(
    @Body() input: DeleteAccountDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.deletions.request(req.principal!.id, input, req.principal!.sessionId);
    this.sessions.clear('user', res);
    return result;
  }
  @Post('deletion/cancel') @HttpCode(204) @ApiEmptyResponse() cancel(@Req() req: HttpRequest) {
    return this.deletions.cancel(req.principal!.id, req.principal!.sessionId);
  }
}
