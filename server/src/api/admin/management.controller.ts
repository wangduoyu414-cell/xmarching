import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import {
  AdminDetailDto,
  AdminListItemDto,
  RoleDto,
  AuditLogDto,
  TemporaryPasswordDto,
} from '../../domain/auth/response.dto';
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
import { ApiTags } from '@nestjs/swagger';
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
@RequirePermissions('admin:manage')
@TransactionalAudit()
@AdminAudience()
@Controller('api/admin/v1/admins')
export class AdminController {
  constructor(private readonly service: AdminManagement) {}
  @ApiDataResponse(AdminListItemDto, { page: true })
  @Get()
  list(@Query() q: AdminQueryDto) {
    return this.service.list(q);
  }
  @ApiDataResponse(AdminDetailDto)
  @Get(':id')
  get(@Param('id') id: string) {
    return this.service.get(id);
  }
  @ApiDataResponse(AdminDetailDto, { status: 201 })
  @Post()
  create(@Body() input: AdminCreateDto, @Req() req: HttpRequest) {
    return this.service.create(input, auditActor(req));
  }
  @ApiDataResponse(AdminDetailDto)
  @Patch(':id')
  async update(@Param('id') id: string, @Body() input: AdminUpdateDto, @Req() req: HttpRequest) {
    req.auditBefore = await this.service.get(id);
    const result = await this.service.update(id, input, auditActor(req));
    req.auditAfter = result;
    return result;
  }
  @Delete(':id') @ApiEmptyResponse() @HttpCode(204) async remove(
    @Param('id') id: string,
    @Req() req: HttpRequest,
  ) {
    req.auditBefore = await this.service.get(id);
    await this.service.update(id, {}, auditActor(req), true);
  }
  @ApiDataResponse(AdminDetailDto)
  @Post(':id/restore')
  @HttpCode(200)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.service.restore(id, auditActor(req));
  }
  @ApiDataResponse(TemporaryPasswordDto)
  @Post(':id/reset-password')
  @HttpCode(200)
  resetPassword(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.service.resetPassword(id, auditActor(req));
  }
  @Post(':id/reset-2fa') @ApiEmptyResponse() @HttpCode(204) reset2fa(
    @Param('id') id: string,
    @Req() req: HttpRequest,
  ) {
    return this.service.reset2fa(id, auditActor(req));
  }
}
@ApiTags('Roles')
@RequirePermissions('admin:manage')
@TransactionalAudit()
@AdminAudience()
@Controller('api/admin/v1/roles')
export class RolesController {
  constructor(private readonly service: AdminManagement) {}
  @ApiDataResponse(RoleDto, { page: true })
  @Get()
  list(@Query() q: PaginationDto) {
    return this.service.roles(q);
  }
  @ApiDataResponse(RoleDto)
  @Get(':id')
  get(@Param('id') id: string) {
    return this.service.role(id);
  }
  @ApiDataResponse(RoleDto, { status: 201 })
  @Post()
  create(@Body() input: RoleCreateDto, @Req() req: HttpRequest) {
    return this.service.createRole(input, auditActor(req));
  }
  @ApiDataResponse(RoleDto)
  @Patch(':id')
  async update(@Param('id') id: string, @Body() input: RoleUpdateDto, @Req() req: HttpRequest) {
    req.auditBefore = await this.service.role(id);
    const data = await this.service.updateRole(id, input, auditActor(req));
    req.auditAfter = data;
    return data;
  }
  @Delete(':id') @ApiEmptyResponse() @HttpCode(204) async remove(
    @Param('id') id: string,
    @Req() req: HttpRequest,
  ) {
    req.auditBefore = await this.service.role(id);
    await this.service.deleteRole(id, auditActor(req));
  }
}
@ApiTags('Audit')
@RequirePermissions('audit:read')
@TransactionalAudit()
@AdminAudience()
@Controller('api/admin/v1/audit-logs')
export class AuditController {
  constructor(private readonly service: AdminManagement) {}
  @ApiDataResponse(AuditLogDto, { page: true })
  @Get()
  list(@Query() q: AuditQueryDto) {
    return this.service.auditLogs(q);
  }
}
