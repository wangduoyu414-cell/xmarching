import { auditActor, TransactionalAudit } from '../../common/audit';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions, AdminAudience } from '../../common/security';
import { HttpRequest } from '../../common/http';
import { PaginationDto } from '../../common/pagination';
import { AdminManagement } from '../../domain/auth/admin-management';
import {
  AdminCreateDto,
  AdminUpdateDto,
  AdminQueryDto,
  RoleCreateDto,
  RoleUpdateDto,
  AuditQueryDto,
} from '../../domain/auth/dto';
@ApiTags('Administrators')
@ApiCookieAuth('xm_admin_at')
@RequirePermissions('admin:manage')
@TransactionalAudit()
@AdminAudience()
@Controller('api/admin/v1/admins')
export class AdminController {
  constructor(private readonly service: AdminManagement) {}
  @Get() list(@Query() q: AdminQueryDto) {
    return this.service.list(q);
  }
  @Get(':id') get(@Param('id') id: string) {
    return this.service.get(id);
  }
  @Post() create(@Body() input: AdminCreateDto, @Req() req: HttpRequest) {
    return this.service.create(input, auditActor(req));
  }
  @Patch(':id') async update(
    @Param('id') id: string,
    @Body() input: AdminUpdateDto,
    @Req() req: HttpRequest,
  ) {
    req.auditBefore = await this.service.get(id);
    const result = await this.service.update(id, input, auditActor(req));
    req.auditAfter = result;
    return result;
  }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    req.auditBefore = await this.service.get(id);
    await this.service.update(id, {}, auditActor(req), true);
  }
  @Post(':id/restore')
  @HttpCode(200)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.service.restore(id, auditActor(req));
  }
  @Post(':id/reset-password') @HttpCode(200) resetPassword(
    @Param('id') id: string,
    @Req() req: HttpRequest,
  ) {
    return this.service.resetPassword(id, auditActor(req));
  }
  @Post(':id/reset-2fa') @HttpCode(204) reset2fa(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.service.reset2fa(id, auditActor(req));
  }
}
@ApiTags('Roles')
@ApiCookieAuth('xm_admin_at')
@RequirePermissions('admin:manage')
@TransactionalAudit()
@AdminAudience()
@Controller('api/admin/v1/roles')
export class RolesController {
  constructor(private readonly service: AdminManagement) {}
  @Get() list(@Query() q: PaginationDto) {
    return this.service.roles(q);
  }
  @Get(':id') get(@Param('id') id: string) {
    return this.service.role(id);
  }
  @Post() create(@Body() input: RoleCreateDto, @Req() req: HttpRequest) {
    return this.service.createRole(input, auditActor(req));
  }
  @Patch(':id') async update(
    @Param('id') id: string,
    @Body() input: RoleUpdateDto,
    @Req() req: HttpRequest,
  ) {
    req.auditBefore = await this.service.role(id);
    const data = await this.service.updateRole(id, input, auditActor(req));
    req.auditAfter = data;
    return data;
  }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    req.auditBefore = await this.service.role(id);
    await this.service.deleteRole(id, auditActor(req));
  }
}
@ApiTags('Audit')
@ApiCookieAuth('xm_admin_at')
@RequirePermissions('audit:read')
@TransactionalAudit()
@AdminAudience()
@Controller('api/admin/v1/audit-logs')
export class AuditController {
  constructor(private readonly service: AdminManagement) {}
  @Get() list(@Query() q: AuditQueryDto) {
    return this.service.auditLogs(q);
  }
}
