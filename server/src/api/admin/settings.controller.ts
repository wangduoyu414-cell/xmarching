import { assertSettingScope, EDITOR_SETTING_KEYS } from '../../domain/content/editor-policy';
import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequireAnyPermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { SettingsManagement } from '../../domain/site/settings-management';
import { AdminSettingDto, SettingWriteDto } from '../../domain/site/settings.dto';
@ApiTags('Settings')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/settings')
export class AdminSettingsController {
  constructor(private readonly service: SettingsManagement) {}
  @Get()
  @RequireAnyPermissions('setting:read', 'setting:content')
  @ApiDataResponse(AdminSettingDto, { array: true })
  async list(@Req() req: HttpRequest) {
    const rows = await this.service.list();
    return req.principal!.permissions.includes('setting:read')
      ? rows
      : rows.filter((row) => (EDITOR_SETTING_KEYS as readonly string[]).includes(row.key));
  }
  @Get(':key')
  @RequireAnyPermissions('setting:read', 'setting:content')
  @ApiDataResponse(AdminSettingDto)
  detail(@Param('key') key: string, @Req() req: HttpRequest) {
    assertSettingScope(req.principal!, key, 'read');
    return this.service.detail(key);
  }
  @Put(':key')
  @RequireAnyPermissions('setting:write', 'setting:content')
  @ApiDataResponse(AdminSettingDto)
  save(@Param('key') key: string, @Body() input: SettingWriteDto, @Req() req: HttpRequest) {
    assertSettingScope(req.principal!, key, 'write');
    return this.service.save(key, input, auditActor(req), req.principal!);
  }
}
