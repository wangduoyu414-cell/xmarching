import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiXlsxResponse, sendWorkbook } from '../../common/exports';
import { Settings } from '../../domain/site/settings';
import { AdminUsers } from '../../domain/auth/admin-users';
import {
  AdminUsersQueryDto,
  AdminUserStatusDto,
  AdminUserContactDto,
  AdminUserItemDto,
  AdminUserDetailDto,
  UserStatsQueryDto,
  UserStatsDto,
} from '../../domain/auth/admin-users.dto';
@ApiTags('Registered users')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/users')
export class AdminUsersController {
  constructor(
    private readonly service: AdminUsers,
    private readonly settings: Settings,
  ) {}
  @Get()
  @RequirePermissions('user:read')
  @ApiDataResponse(AdminUserItemDto, { page: true })
  list(@Query() q: AdminUsersQueryDto) {
    return this.service.list(q);
  }
  @Get('export')
  @RequirePermissions('user:export')
  @ApiXlsxResponse()
  async export(@Query() q: AdminUsersQueryDto, @Req() req: HttpRequest, @Res() res: Response) {
    sendWorkbook(res, 'users', await this.service.export(q, req.principal!, auditActor(req)));
  }
  @Get(':id')
  @RequirePermissions('user:read')
  @ApiDataResponse(AdminUserDetailDto)
  async detail(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.service.detail(
      id,
      await this.settings.language(req),
      req.principal!,
      auditActor(req),
    );
  }
  @Patch(':id/status')
  @RequirePermissions('user:manage')
  @ApiDataResponse(AdminUserDetailDto)
  async status(
    @Param('id') id: string,
    @Body() input: AdminUserStatusDto,
    @Req() req: HttpRequest,
  ) {
    await this.service.status(id, input, auditActor(req));
    return this.detail(id, req);
  }
  @Put(':id/contact')
  @RequirePermissions('user:manage')
  @ApiDataResponse(AdminUserDetailDto)
  async contact(
    @Param('id') id: string,
    @Body() input: AdminUserContactDto,
    @Req() req: HttpRequest,
  ) {
    await this.service.contact(id, input, auditActor(req));
    return this.detail(id, req);
  }
  @Post(':id/sessions/revoke')
  @HttpCode(204)
  @RequirePermissions('user:manage')
  @ApiEmptyResponse()
  revoke(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.service.revoke(id, auditActor(req));
  }
}
@ApiTags('Registered users')
@AdminAudience()
@Controller('api/admin/v1/stats/users')
export class UserStatsController {
  constructor(private readonly service: AdminUsers) {}
  @Get()
  @RequirePermissions('user:read')
  @ApiDataResponse(UserStatsDto)
  stats(@Query() q: UserStatsQueryDto) {
    return this.service.stats(q);
  }
}
